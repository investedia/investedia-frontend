// WebGL point layers for the Globe (companies, facilities) - integration module for the main Globe session.
// Not referenced by any page yet: the main session wires it into the render loop. It does not change the approved look:
// the land/satellite image, labels and 2D overlays stay as they are; this only replaces per-point 2D drawing once a layer
// has more than a few thousand points (benchmark 3 Dec 2026: Canvas 2D 17 ms/frame at 50k points, WebGL < 1 ms).
//
//   const P = GlobePoints.create(hostElement)           // adds one transparent canvas above the globe canvas
//   P.setLayer('companies', rows, styleFn)              // rows: [{lat, lon, ...}], styleFn(row) -> [r,g,b,a, sizePx]
//   P.visible('companies', true)
//   P.draw({cx, cy, R, lon0, lat0, dpr})                // same projection as the globe: centre px, radius px, view centre deg
//   P.pick(xCss, yCss, {cx, cy, R, lon0, lat0}, 12)      // nearest visible row within 12 css px, or null (CPU, front side only)
//   P.destroy()
// Falls back to null from create() when WebGL is unavailable or the context is lost; the caller keeps its 2D drawing.
(function () {
  const RAD = Math.PI / 180;
  const VS = `attribute vec2 a;attribute vec4 c;attribute float s;uniform vec2 rot;uniform vec3 view;uniform vec2 res;varying vec4 vc;
void main(){float l=a.y-rot.x;float cp=cos(a.x);float z=sin(rot.y)*sin(a.x)+cos(rot.y)*cp*cos(l);
vec2 p=vec2(view.x+cp*sin(l)*view.z,view.y-(cos(rot.y)*sin(a.x)-sin(rot.y)*cp*cos(l))*view.z);
gl_Position=vec4(p.x/res.x*2.0-1.0,1.0-p.y/res.y*2.0,z<0.0?2.0:0.0,1.0);gl_PointSize=s;vc=c;}`;
  const FS = 'precision mediump float;varying vec4 vc;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;gl_FragColor=vec4(vc.rgb,vc.a*smoothstep(.25,.18,r));}';

  function create(host) {
    const cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false });
    if (!gl) return null;
    host.append(cv);
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { cv.remove(); return null; }
    let lost = false;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    const U = n => gl.getUniformLocation(prog, n), A = n => gl.getAttribLocation(prog, n);
    const layers = new Map();
    const mk = d => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
    const api = {
      get lost() { return lost; },
      setLayer(name, rows, style) {
        const old = layers.get(name); if (old) [old.a, old.c, old.s].forEach(b => gl.deleteBuffer(b));
        const n = rows.length, a = new Float32Array(n * 2), c = new Float32Array(n * 4), s = new Float32Array(n);
        const lat = new Float32Array(n), lon = new Float32Array(n);
        rows.forEach((r, i) => { const st = style(r); lat[i] = r.lat * RAD; lon[i] = r.lon * RAD; a[2 * i] = lat[i]; a[2 * i + 1] = lon[i];
          c[4 * i] = st[0]; c[4 * i + 1] = st[1]; c[4 * i + 2] = st[2]; c[4 * i + 3] = st[3]; s[i] = st[4]; });
        layers.set(name, { n, rows, lat, lon, sizes: s, a: mk(a), c: mk(c), s: mk(s), on: old ? old.on : true });
      },
      visible(name, on) { const L = layers.get(name); if (L) L.on = on; },
      draw(v) {
        if (lost) return false;
        const dpr = v.dpr || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(U('rot'), v.lon0 * RAD, v.lat0 * RAD); gl.uniform3f(U('view'), v.cx * dpr, v.cy * dpr, v.R * dpr); gl.uniform2f(U('res'), W, H);
        for (const L of layers.values()) {
          if (!L.on || !L.n) continue;
          for (const [name, buf, k] of [['a', L.a, 2], ['c', L.c, 4], ['s', L.s, 1]]) {
            const loc = A(name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 0, 0);
          }
          gl.drawArrays(gl.POINTS, 0, L.n);
        }
        return true;
      },
      pick(x, y, v, tol = 12) {
        let best = null, bd = tol;
        const p0 = v.lat0 * RAD, l0 = v.lon0 * RAD, sp0 = Math.sin(p0), cp0 = Math.cos(p0);
        for (const L of layers.values()) {
          if (!L.on) continue;
          for (let i = 0; i < L.n; i++) {
            const l = L.lon[i] - l0, cp = Math.cos(L.lat[i]);
            if (sp0 * Math.sin(L.lat[i]) + cp0 * cp * Math.cos(l) < 0) continue;
            const px = v.cx + cp * Math.sin(l) * v.R, py = v.cy - (cp0 * Math.sin(L.lat[i]) - sp0 * cp * Math.cos(l)) * v.R;
            const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = L.rows[i]; }
          }
        }
        return best;
      },
      destroy() { for (const L of layers.values()) [L.a, L.c, L.s].forEach(b => gl.deleteBuffer(b)); layers.clear(); cv.remove(); },
    };
    return api;
  }
  window.GlobePoints = { create };
})();
