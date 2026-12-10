// Satellite Earth (owner 20 Nov 2026): renders the globe surface with WebGL from NASA imagery, then the 2D canvas draws
// borders, markers and connections on top exactly as before.
// - Day: NASA Blue Marble Next Generation (GIBS), toned down to Investedia's dark look.
// - Night: NASA Black Marble 2016 city lights, only on the night side, from the real-time sun position.
// - Sharpness: drawn at the screen's real pixel density (up to 3x), mipmapped textures with anisotropic filtering, 4K (8K only in the Globe app on capable desktops with High quality).
// - Fallback: no WebGL, a texture that fails, or a slow device keeps the previous 2D globe (EarthGL.ready stays false).
(() => {
  const BASE = (document.currentScript && document.currentScript.dataset.tex) || '/assets/globe/earth/';
  const cv = document.createElement('canvas');
  /* perf (3 Dec 2026, owner: smooth globe): the satellite canvas is its own layer on the page, between the still sky/atmosphere layer and
     the 2D overlay (borders, markers, labels). It used to be copied into the 2D canvas every frame (ctx.drawImage), which made the browser
     wait for the graphics card each frame: about two thirds of all main-thread time in a profile. Now the browser composites it directly. */
  cv.className = 'earth-gl'; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:block;opacity:0;transition:opacity .45s ease-out';
  const gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  // draw() exists from the start and returns false (2D globe) until the satellite renderer is set up; an early exit below marks failed (2 Dec 2026: 'EarthGL.draw is not a function' left the globe blank).
  const E = window.EarthGL = { ready: false, failed: false, tier: 0, dpr: 1, ms: 0, draw: () => false };
  E.cv = cv; let shown = false;
  E.attach = main => { if (!cv.isConnected && main) main.before(cv); };   // the page puts the layer right under its 2D canvas
  E.show = on => { if (on === shown) return; shown = on; cv.style.opacity = on ? '1' : '0'; };  // hidden while the 2D globe stands in
  if (!gl) { E.failed = 'no-webgl'; return; }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); E.ready = false; E.lost = true; });  // iPhone can drop the GPU context under memory pressure: fall back to the 2D globe instead of a blank one
  const big = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 16384);
  /* perf (3 Dec 2026): which graphics renderer the browser really uses. With hardware acceleration off (or a blocklisted GPU) Chrome draws
     WebGL in software; then every pixel costs processor time, so the globe draws at 1x instead of 2-3x. Shown in the ?fps=1 meter. */
  try { const ri = gl.getExtension('WEBGL_debug_renderer_info'); E.renderer = String(ri ? gl.getParameter(ri.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { E.renderer = '?'; }
  E.soft = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(E.renderer);
  const fullApp = new URLSearchParams(location.search).get('app') === '1';
  const phone = matchMedia('(max-width: 760px)').matches || /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);  /* 3 Dec 2026: every phone and tablet (iPadOS reports a Mac UA) stays on 4K textures */
  /* Owner 4 Dec 2026: 4K day and night images everywhere (homepage, /globe, phones: fast first load). 8K only in the Globe app (?app=1),
     only on capable desktops (8K textures, hardware graphics, 8 GB+, 4+ cores, no Data Saver), and only with Graphics quality "High". */
  const capable8 = fullApp && !phone && big >= 8192 && !E.soft && (navigator.deviceMemory || 8) >= 8 && (navigator.hardwareConcurrency || 8) >= 4 && !(navigator.connection && navigator.connection.saveData);
  const hi8 = () => { if (!capable8) return false; let m = E.mode; if (!m) try { m = localStorage.getItem('inv-globe-quality'); } catch (e) {} return m === 'high'; };
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const DER = !!gl.getExtension('OES_standard_derivatives');
  const FS = (DER ? '#extension GL_OES_standard_derivatives : enable\n#define DER 1\n' : '') + `precision highp float;
uniform sampler2D dayT,nightT,dDay,dRel,dNight,dImp;uniform vec2 res;uniform vec3 g;uniform vec2 rot;uniform vec3 sun;uniform float dpr;uniform float nf;
uniform vec4 dbb;uniform float dk;uniform float fx;uniform float lt;uniform float zw;uniform vec3 hot[24];   // Phase 1 regional detail: bounding box (lon0,lat0,lon1,lat1 in radians) and fade-in
const float PI=3.14159265;
#ifndef LT0
#define LT0 .44
#define LT1 .30
#define LSEA .66,.68,.71
#endif
void main(){
  vec2 px=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;
  vec2 d=(px-g.xy)/g.z; float r2=dot(d,d); if(r2>1.){gl_FragColor=vec4(0.);return;}
  float X=d.x,Y=-d.y,Zd=sqrt(1.-r2),c0=cos(rot.y),s0=sin(rot.y);
  float sp=c0*Y+s0*Zd, phi=asin(clamp(sp,-1.,1.)), cpcd=-s0*Y+c0*Zd, lam=rot.x+atan(X,cpcd);
  float ua=(lam+PI)/(2.*PI);
  #ifdef DER
  float u1=fract(ua), u2=fract(ua+.5)-.5; ua = fwidth(u1) <= fwidth(u2)+1e-6 ? u1 : u2;  // pick the copy of x with no jump here: no seam at 180° or over the poles
  #endif
  vec2 uv=vec2(ua,(PI*.5-phi)/PI);  // no fract(): textures repeat, and fract's jump at 180° made a visible line (wrong mipmap) down the Pacific
  // Investedia grade (owner 20 Nov 2026): satellite detail, black-and-orange identity. No blue oceans, no green land.
  vec3 day=texture2D(dayT,uv).rgb; float gl0=dot(day,vec3(.299,.587,.114)); float sea=smoothstep(.02,.09,day.b-day.r)*(1.-smoothstep(.28,.45,gl0));  // ocean from the global image: flat, no tile blocks
  // Phase 1 (owner 21 Nov 2026): when zoomed in, a sharper NASA image of just the area on screen replaces the global one, faded at its edges
  float lw=lam; if(lw<dbb.x-PI) lw+=2.*PI; if(lw>dbb.z+PI) lw-=2.*PI;
  vec2 duv=vec2((lw-dbb.x)/(dbb.z-dbb.x),(dbb.w-phi)/(dbb.w-dbb.y));
  float inD=dk*smoothstep(0.,.04,min(duv.x,1.-duv.x))*smoothstep(0.,.04,min(duv.y,1.-duv.y));
  if(inD>0.){ vec4 dd=texture2D(dDay,duv); day=mix(day,dd.rgb,inD*(1.-sea)*dd.a); }  // .a = this tile has arrived (else the global image shows: no black gaps)
  float lum=dot(day,vec3(.299,.587,.114));
  // (sea computed above)  // full-strength ocean mask so zoomed-in and global oceans match  // Blue Marble oceans are dark blue: detect them
  float tone=.06+.17*pow(smoothstep(.04,.8,lum),.85);  /* softer contrast (deserts calmer) */                                // monochrome: charcoal to cool grey, terrain kept as light/dark texture (owner 20 Nov 2026: no sepia)
  vec3 nat=day/max(lum,.04);                                                 // the real colour of this spot, without its brightness
  vec3 base=vec3(tone)*vec3(1.,.995,.985);  // owner 21 Nov 2026: no colour (no green), neutral grey              // owner 20 Nov 2026: dark neutral land with a trace of natural colour and warmth (not sepia, not flat grey)
  vec4 rr4=inD>0.?texture2D(dRel,duv):vec4(.5,.5,.5,0.); float rel=mix(.5,rr4.r,rr4.a);                                  // NASA ASTER elevation relief (light from the north-west)
  // relief (owner 21 Nov 2026): directional light from the north-west; lit slopes a touch warm, shaded slopes cool and deep; flat land stays calm
  float sh=rel-.5, mtn=smoothstep(.03,.2,abs(sh));
  vec3 relk=vec3(1.)+vec3(1.25,1.18,1.08)*max(sh,0.)*1.6*mtn+vec3(1.0,1.04,1.12)*min(sh,0.)*1.75*mtn;
  base*=mix(vec3(1.),max(relk,vec3(.18)),inD*(1.-sea));
  // built-up areas (owner 21 Nov 2026): NASA/Landsat man-made impervious surface, 30 m (light blue = sparse ... dark blue = dense)
  vec4 im=inD>0.?texture2D(dImp,duv):vec4(0.); float dens=im.a*clamp(1.15-im.r*1.35,.22,1.);   // rural 0 · suburban ~.3 · urban core ~1
  base=mix(base,(vec3(.24,.232,.218)+vec3(.30,.285,.25)*dens*dens)*(.85+.3*lum/max(.1,lum+.05)),smoothstep(.0,.1,dens)*inD*(1.-sea));  /* owner 22 Nov 2026 (B): built-up areas read as light concrete grey by day */  // stronger: city cores clearly lighter than suburbs, suburbs than countryside; Landsat texture kept inside  // denser = lighter warm grey; roads and urban fabric appear
  if(false){ vec3 g0=texture2D(dayT,uv).rgb; float l0=dot(g0,vec3(.299,.587,.114));      // global sea mask too: Landsat has no data / grey water offshore
    sea=max(sea,max(smoothstep(.04,.16,g0.b-g0.r)*(1.-smoothstep(.28,.45,l0))*smoothstep(.0,.03,.06-im.a),inD*(1.-smoothstep(.0,.03,lum)))); }
  base=mix(base,vec3(.038,.038,.048),sea);                                   // oceans almost black
  float cp=cos(phi), sdot=sin(phi)*sun.z+cp*cos(lam-sun.x)*sun.y;          // cos(angle to the sun)
  float dayk=smoothstep(-.07,.16,sdot);
  vec3 col=base*mix(nf,1.15,dayk)*mix(.88,1.,Zd);  /* owner 3 Dec 2026 (iPhone): edges were too dark; limb darkening 20% -> 12% */
  col+=vec3(.060,.052,.046)*pow(1.-Zd,2.)*(.35+.65*dayk)*(1.-lt);  // soft rim light (stronger by day); the dark Earth and city lights are unchanged  /* nf: night floor, .22 on the globe, lighter on the homepage (owner 28 Nov 2026) */                        // owner 20 Nov 2026 (B): clear day/night
  col+=vec3(.05,.045,.04)*smoothstep(.12,0.,abs(sdot))*.6;                 // soft dusk edge
  float L0=texture2D(nightT,uv).r; float L=pow(max(0.,(L0-.09)/.91),1.25);
  float core=smoothstep(.15,.85,L);
  /* owner 22 Nov 2026 (zoom pop): as you zoom in, the global lights move gradually to the same calm curve the sharp tiles use,
     so the tiles only add sharpness when they arrive, not a jump in brightness */
  { float xg=max(0.,(L0-.3)/.7), xg3=pow(xg,1.6); L=mix(L,.4*xg3/(xg3+.3),zw); core=mix(core,smoothstep(.5,1.,xg),zw); }
  vec4 nd4=texture2D(dNight,duv); if(inD>0.&&nd4.a>0.){ float x=max(0.,(nd4.r-.4)/.6), x3=pow(x,1.6); float Ld=.4*x3/(x3+.3);  /* owner 21 Nov 2026: calmer zoomed-in lights, only real built-up cores */   // compressed highs: no white hotspots, detail kept
    L=mix(L,Ld,inD*nd4.a); core=mix(core,smoothstep(.5,1.,x),inD*nd4.a); }                                        // only the densest cores turn warm white  // NASA VIIRS 500 m metro lights (calmer curve: this layer is brighter)         // city lights only (drops Black Marble's faint ground)
  col+=mix(vec3(1.,.6,.26),vec3(1.,.9,.76),core)*L*1.55*(1.-dayk);  // real night lights: amber/soft orange in the fainter areas, warm white in the brightest cores                                 // tiny ivory points, very little amber; orange stays for data
  // No active regional detail: the footprint has zero weight, so skip its 25 texture samples.
  /* owner 22 Nov 2026 (B, city footprint): thin orange outline where the built-up area ends (main urban areas only); faint at night */
  #ifdef DER
  if(dk>0.&&fx>0.){ vec2 o=vec2(.006,.006*(dbb.z-dbb.x)/max(1e-4,dbb.w-dbb.y)); float sd=0.; for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++){ vec4 q=texture2D(dImp,duv+vec2(float(i),float(j))*o); sd+=q.a*clamp(1.15-q.r*1.35,.22,1.); } sd/=25.;  /* smoothed: only large built-up areas get an edge, not every village */
    float dc=smoothstep(.36,.46,sd); float w=fwidth(dc); float edge=1.-smoothstep(0.,max(w*1.6,1e-4),abs(dc-.5)); col=mix(col,vec3(1.,.48,.1),edge*inD*(1.-sea)*mix(.22,.55,dayk)); }
  #endif
  /* owner 22 Nov 2026: news places light up as the city itself when zoomed in (instead of a big orange dot) */
  if(inD>0.){ float hk=0.; vec3 P=vec3(cos(phi)*cos(lam),cos(phi)*sin(lam),sin(phi));
    for(int i=0;i<24;i++){ vec3 h=hot[i]; if(h.z<=0.) continue; vec3 Q=vec3(cos(h.y)*cos(h.x),cos(h.y)*sin(h.x),sin(h.y)); float ang=acos(clamp(dot(P,Q),-1.,1.)); hk=max(hk,h.z*(1.-smoothstep(.002,.0075,ang))); }
    float urb=smoothstep(.04,.3,dens); col=mix(col,col*.7,hk*urb*inD*(1.-sea)); col+=vec3(1.,.38,.05)*hk*.6*urb*inD*(1.-sea); }  /* built-up areas only (owner 22 Nov: close in, countryside turned orange too) */  /* orange city glow on top of the lights (same hue as the lights, so it is added, not blended) */
  if(lt>.5){  // light theme (owner 21 Nov 2026): soft grey-blue oceans, light warm-grey land with the same terrain, gentle night side, faint lights
    float t2=LT0+LT1*smoothstep(.03,.75,lum); vec3 land=vec3(t2)*vec3(1.,.995,.985);
    vec3 lc=mix(land,vec3(LSEA),sea); lc*=mix(1.,.58+.84*rel,inD*(1.-sea)); lc=mix(lc,vec3(.50,.49,.47)+vec3(.1)*(1.-dens),smoothstep(.32,.75,dens)*inD*.85*(1.-sea));  /* light mode: built-up areas as concrete grey, denser = darker (owner 21 Nov 2026) */
    col=lc*mix(.72,1.,dayk)*mix(.9,1.,Zd)+mix(vec3(1.,.6,.26),vec3(1.,.85,.6),core)*L*.5*(1.-dayk); }
  float edge=smoothstep(1.,1.-2.2/(g.z*dpr),sqrt(r2));                     // 1-2 device pixel antialiased rim
  gl_FragColor=vec4(col*edge,edge);
}`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
  let pr; try { pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); } catch (e) { E.failed = 'shader'; return; }
  gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const ap = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n), u = { res: U('res'), g: U('g'), rot: U('rot'), sun: U('sun'), dpr: U('dpr'), nf: U('nf'), dbb: U('dbb'), dk: U('dk'), fx: U('fx'), lt: U('lt'), zw: U('zw'), hot: U('hot') };
  gl.uniform1i(U('dayT'), 0); gl.uniform1i(U('nightT'), 1); gl.uniform1i(U('dDay'), 2); gl.uniform1i(U('dRel'), 3); gl.uniform1i(U('dNight'), 4); gl.uniform1i(U('dImp'), 5);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const ANISO = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 0;  // perf (1 Dec 2026): asked once, not on every upload
  const tex = [gl.createTexture(), gl.createTexture()], have = [0, 0];
  const texParams = wrapS => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (ANISO) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, ANISO); };
  const done = (i, img, tier) => { (E.gimg = E.gimg || [])[i] = img; have[i] = tier; E.tier = Math.min(have[0], have[1]); E.ready = have[0] > 0 && have[1] > 0; if (E.ready && E.hiTex && !load.hi) setTimeout(E.hiTex, 400); };  // 4 Dec 2026: the 8K upgrade used to check readiness before the 4K upload had finished, so it never started
  // First image of each kind: uploaded at once (the globe has to appear). Sharper upgrades (8K, 16K) used to be uploaded and mipmapped
  // in one go too, which froze the page for a few hundred ms right after load (seconds on slow phones). Perf (1 Dec 2026): upgrades are
  // decoded off the main thread, every mip level is resized off the main thread, and the levels are copied to the GPU in strips of
  // about 1 MP per frame, only while the globe is not moving. The old texture stays on screen until the new one is complete: same final look.
  // 2 Dec 2026 (desktop freeze): createImageBitmap(<img>) decodes and resizes on the MAIN thread in Chrome (a 4-5 s freeze for the
  // big night/day images). A Blob of the same, already cached file is decoded and resized off the main thread. Same pixels, same look.
  const srcBlob = img => img._blob || (img._blob = fetch(img.currentSrc || img.src, { cache: 'force-cache' }).then(r => r.ok ? r.blob() : Promise.reject(r.status)).catch(() => null));
  const bitmap = async (img, opts) => { const b = await srcBlob(img); return b ? createImageBitmap(b, opts || {}) : createImageBitmap(img, opts || {}); };
  const upload = (i, img, tier) => {
    if (have[i] && window.createImageBitmap) { stream(i, img, tier); return; }
    /* perf (2 Dec 2026): the first image is decoded off the main thread (createImageBitmap) instead of inside the GPU upload */
    if (window.createImageBitmap && !img._bmp && !img._bmpTried) { img._bmpTried = 1; bitmap(img).then(b => { img._bmp = b; }, () => {}).then(() => { if (have[i] < tier) upload(i, img, tier); }); return; }
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, i ? gl.LUMINANCE : gl.RGB, i ? gl.LUMINANCE : gl.RGB, gl.UNSIGNED_BYTE, img._bmp || img);
    if (img._bmp) { img._bmp.close && img._bmp.close(); img._bmp = null; }
    gl.generateMipmap(gl.TEXTURE_2D); texParams(gl.REPEAT); done(i, img, tier);
  };
  const jobs = [];  // pending streamed uploads: { i, tier, img, t, levels: [{ w, h, bmp, y }], li }
  E.jobs = jobs;
  const stream = async (i, img, tier) => {
    if (jobs.some(j => j.i === i && j.tier >= tier)) return;
    const W0 = img.naturalWidth, H0 = img.naturalHeight, levels = [];
    for (let w = W0, h = H0; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) { levels.push({ w, h, y: 0, bmp: null }); if (w === 1 && h === 1) break; }
    try { await Promise.all(levels.map(async (L, k) => { L.bmp = await bitmap(img, k ? { resizeWidth: L.w, resizeHeight: L.h, resizeQuality: 'high' } : {}); })); }
    catch (e) { levels.forEach(L => L.bmp && L.bmp.close && L.bmp.close()); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, i ? gl.LUMINANCE : gl.RGB, i ? gl.LUMINANCE : gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); texParams(gl.REPEAT); done(i, img, tier); return; }
    if (have[i] >= tier) { levels.forEach(L => L.bmp.close && L.bmp.close()); return; }
    const t = gl.createTexture(), f = i ? gl.LUMINANCE : gl.RGB; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
    levels.forEach((L, k) => gl.texImage2D(gl.TEXTURE_2D, k, f, L.w, L.h, 0, f, gl.UNSIGNED_BYTE, null)); texParams(gl.REPEAT);
    jobs.push({ i, tier, img, t, f, levels, li: levels.length - 1 });  // small levels first, the full-size level last
  };
  const pump = (moving, budget) => {  // called every frame from draw(): a little upload work, never while dragging/zooming
    if (!jobs.length || moving) return; const t0 = performance.now(), j = jobs[0];
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, j.t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    while (j.li >= 0 && performance.now() - t0 < budget) {
      const L = j.levels[j.li], rows = Math.max(1, Math.min(L.h - L.y, Math.floor(1048576 / L.w)));
      if (L.y === 0 && rows >= L.h) gl.texSubImage2D(gl.TEXTURE_2D, j.li, 0, 0, j.f, gl.UNSIGNED_BYTE, L.bmp);
      else { if (!L.strips) L.strips = {}; const key = L.y; const sb = L.strips[key]; if (!sb) { if (!L.wait) { L.wait = 1; createImageBitmap(L.bmp, 0, L.y, L.w, rows).then(b => { L.strips[key] = b; L.wait = 0; }).catch(() => { L.wait = 0; }); } break; }
        gl.texSubImage2D(gl.TEXTURE_2D, j.li, 0, L.y, j.f, gl.UNSIGNED_BYTE, sb); sb.close && sb.close(); delete L.strips[key]; }
      L.y += rows; if (L.y >= L.h) { L.bmp.close && L.bmp.close(); j.li--; }
    }
    if (j.li < 0) { jobs.shift(); gl.deleteTexture(tex[j.i]); tex[j.i] = j.t; done(j.i, j.img, j.tier); }
  };
  const load = (tier, kinds = ['day', 'night']) => kinds.forEach(k => { const i = k === 'night' ? 1 : 0, img = new Image(); img.decoding = 'async'; img.crossOrigin = 'anonymous';
    img.onload = () => { if (have[i] < tier) upload(i, img, tier); };
    img.src = `${BASE}earth-${k}-${tier}k.jpg`; });
  load(4);
  /* Night lights (owner 8 Dec 2026): everyone gets the optimized 4K night image (made from the 8K in linear light: 454 KB instead of 527 KB, closer
     to the 8K, correct brightness). In the whole-globe view it looks the same as the 8K, so the 8K (1.9 MB, ~45 MB of graphics memory) is fetched
     only in the Globe app, on capable desktops with High quality, and only once the globe is zoomed in far enough for its extra detail to show
     (globe radius over 1000 device pixels). Phones never get it (3 Dec 2026: it crashed iPhone Safari). The 8K day image stays as before. */
  const NIGHT8_R = 1000;
  E.night8 = (R, dpr) => { if (load.n8 || !E.ready || R * dpr < NIGHT8_R || !hi8()) return; load.n8 = 1; load(8, ['night']); };
  E.hiTex = () => { if (!hi8()) return; if (!load.hi && E.ready) { load.hi = 1; load(8, ['day']); } };  // High chosen (now or later): the 8K day image
  // Phase 1 regional detail (owner 21 Nov 2026). Regional and metro level only: the request never asks for finer than 500 m per pixel
  // (the night-light source resolution), so close zoom stays soft and honest instead of blocky. Source: NASA GIBS (public domain).
  // Fast loading (owner 21 Nov 2026): NASA's pre-made WMTS tiles (served from NASA's CDN, ~0.3 s each, all in parallel) instead of
  // WMS images rendered on request (1-3 s). Tiles are fetched while zooming (throttled, not only after the camera stops), painted into
  // one canvas per layer as they arrive, and the sharp view swaps in as soon as most of it is ready. The busiest news cities are preloaded.
  const NASA = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/';
  /* Owner 21 Nov 2026: tiles come through our own Cloudflare cache (investedia.com/gibs/...), NASA directly as fallback */
  const WMTS = /(^|\.)investedia\.com$/.test(location.hostname) ? '/gibs/' : NASA;
  const LAY = [  // [name, time, matrix set, ext, max level]
    ['Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual', '2000-12-01', '31.25m', 'jpg', 10],
    ['ASTER_GDEM_Greyscale_Shaded_Relief', 'default', '31.25m', 'jpg', 10],
    ['VIIRS_Black_Marble', '2012-01-01', '500m', 'png', 7],  // 3 Dec 2026: 500 m set goes to level 7 (was capped at 6, ~1 km): sharper city lights when zoomed in
    ['Landsat_Global_Man-made_Impervious_Surface', '2000-12-01', '31.25m', 'png', 10]];
  const BM = ['BlueMarble_NextGeneration', 'default', '500m', 'jpeg', 6];  // day layer when the view is wider than Landsat makes sense
  const tdeg = z => 288 / 2 ** z;  // degrees covered by one 512 px tile at level z (GIBS EPSG:4326 grid)
  const turl = (L, z, row, col) => `${WMTS}${L[0]}/default/${L[1]}/${L[2]}/${z}/${row}/${col}.${L[3]}`;
  const dtex = [gl.createTexture(), gl.createTexture(), gl.createTexture(), gl.createTexture()];
  const D = E.detail = { bb: null, deg: 999, fade: 0, want: 0, timer: 0, key: '', last: 0, set: null, z: 0 };
  const setTex = (i, src, t = dtex[i]) => { gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const f = gl.RGBA; gl.texImage2D(gl.TEXTURE_2D, 0, f, f, gl.UNSIGNED_BYTE, src);
    /* owner 22 Nov 2026: detail canvases are power-of-two sized, so they get mipmaps: no shimmer when zooming back out.
       perf (1 Dec 2026): the mip chain is built by tick() once the camera rests (plain linear filtering until then), not in the swap frame. */
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (ANISO) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, ANISO);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  /* owner 22 Nov 2026 (no zoom hitches): a tile that arrives after the swap is uploaded on its own (a small patch), not the whole canvas */
  const scratch = document.createElement('canvas'), sg = scratch.getContext('2d');
  /* perf (1 Dec 2026): a late tile goes to the GPU straight from a bitmap made off the main thread (cropped to the canvas and resized
     to its exact patch). The old path copied the patch into a scratch canvas and read it back with getImageData (seconds on phones). */
  const subTex = (i, lay, r) => { const w = r[2] - r[0], h = r[3] - r[1]; if (w <= 0 || h <= 0) return true;
    const put = src => { gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, dtex[i]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, r[0], r[1], gl.RGBA, gl.UNSIGNED_BYTE, src); };
    if (r.bmp) { put(r.bmp); r.bmp.close && r.bmp.close(); r.bmp = null; return true; }
    if (r.im && window.createImageBitmap && !r.wait) {
      const [x, y, sw, sh] = r.src, iw = r.im.naturalWidth, ih = r.im.naturalHeight;
      const sx = (r[0] - x) / sw * iw, sy = (r[1] - y) / sh * ih, cw = w / sw * iw, ch = h / sh * ih;
      r.wait = 1; createImageBitmap(r.im, sx, sy, cw, ch, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }).then(b => { r.bmp = b; r.wait = 0; }).catch(() => { r.im = null; r.wait = 0; });
      return false;
    }
    if (r.wait) return false;
    if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(scratch.width, w); scratch.height = Math.max(scratch.height, h); }
    sg.clearRect(0, 0, w, h); sg.drawImage(lay.cv, r[0], r[1], w, h, 0, 0, w, h); put(sg.getImageData(0, 0, w, h)); return true; };  // fallback: no createImageBitmap
  const pot = n => 2 ** Math.round(Math.log2(Math.max(1, n)));  // nearest power of two
  /* owner 22 Nov 2026: phones 2048 (stutter fixed by per-tile uploads); big, high-density desktop screens (≥3000 device px, ≥8 GB) 8192, others 4096 */
  const scrPx = Math.max(screen.width, screen.height) * (devicePixelRatio || 1);
  const MAXC = phone ? 2048 : Math.min(big, capable8 && scrPx >= 3000 ? 8192 : 4096);  // 8192 zoom canvas only in the Globe app on capable desktops (owner 4 Dec 2026)
  const request = (bb, zDay) => {
    const key = bb.join() + '|' + zDay; if (key === D.key) return; D.key = key; D.last = performance.now();
    const wide = bb[2] - bb[0] > 25, layers = LAY.map((L, i) => i === 0 && wide ? BM : L);
    const set = { bb, zDay, layers: [], loaded: 0, total: 0, swapped: false, t0: performance.now() };
    layers.forEach((L, i) => {
      const z = Math.min(L[4], L === BM ? Math.min(6, zDay) : i === 2 ? Math.min(7, zDay) : zDay), d = tdeg(z);
      const c0 = Math.floor((bb[0] + 180) / d), c1 = Math.floor((bb[2] + 180 - 1e-9) / d), r0 = Math.floor((90 - bb[3]) / d), r1 = Math.floor((90 - bb[1] - 1e-9) / d);
      const ppd = Math.min(512 / d, MAXC / (bb[2] - bb[0]), MAXC / (bb[3] - bb[1]));  // canvas pixels per degree (capped)
      const cv2 = document.createElement('canvas'); cv2.width = Math.min(MAXC, pot((bb[2] - bb[0]) * ppd)); cv2.height = Math.min(MAXC, pot((bb[3] - bb[1]) * ppd));
      const px = cv2.width / (bb[2] - bb[0]), py = cv2.height / (bb[3] - bb[1]);  // power-of-two canvas: x and y scale separately (the shader maps the box to 0..1)
      const g = cv2.getContext('2d', { willReadFrequently: true }), lay = { cv: cv2, dirty: false, rects: [] };
      set.layers[i] = lay;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (r < 0 || c < 0 || c >= 360 / d || r >= Math.ceil(180 / d)) continue;
        set.total++; const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
        im.onload = () => { if (D.set !== set) return; const lon = c * d - 180, lat = 90 - r * d;
          const x = (lon - bb[0]) * px, y = (bb[3] - lat) * py; g.drawImage(im, x, y, d * px, d * py);
          const rc = [Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y)), Math.min(cv2.width, Math.ceil(x + d * px)), Math.min(cv2.height, Math.ceil(y + d * py))];
          rc.im = im; rc.src = [x, y, d * px, d * py]; lay.rects.push(rc); lay.dirty = true; set.loaded++; };
        im.onerror = () => { if (im.src.indexOf(NASA) < 0 && WMTS !== NASA) im.src = NASA + im.src.split('/gibs/')[1]; };  // Only successful images may trigger a regional texture swap.
        im.src = turl(L, z, r, c);
      }
    });
    if (D.set && D.set.stage && !D.set.swapped) D.set.stage.tex.forEach(t => t && gl.deleteTexture(t));  // perf (2 Dec 2026): no orphaned textures
    D.set = set;
  };
  const tick = () => {  // called every frame: swap in the new view when most tiles are in, then keep updating it as the rest arrive
    const s = D.set; if (!s) return;
    if (!s.swapped && s.loaded > 0 && performance.now() - (D.moved || 0) > 80  /* owner 21 Nov 2026: show tiles as soon as they arrive; missing ones show the global image underneath (alpha) */) {
      /* perf (2 Dec 2026): the four detail layers (up to 4096 px each) were uploaded in one frame (a visible hitch at every zoom swap).
         Now one layer per frame on phones, two on desktops, into fresh textures; the four are swapped in together once all are up,
         so the view never shows a mix of old and new layers. The old textures are freed straight after. */
      const st = s.stage || (s.stage = { k: 0, tex: [] }); let n = phone ? 1 : 2;
      while (st.k < s.layers.length && n-- > 0) { const i = st.k, l = s.layers[i], t = gl.createTexture(); setTex(i, l.cv, t); st.tex[i] = t; l.dirty = false; l.rects.length = 0; l.mip = 1; l.mipT = 0; st.k++; }
      if (st.k >= s.layers.length && !D.swapNow) {
        /* transitions (2 Dec 2026): the swap itself runs at the start of the next frame, before the buffer is cleared, so the current
           image can be kept and faded out over the new, sharper one (no pop). */
        D.swapNow = () => { s.swapped = true; D.tSharp = performance.now(); const had = !!D.bb;
          st.tex.forEach((t, i) => { gl.deleteTexture(dtex[i]); dtex[i] = t; }); s.stage = null;
          D.bb = s.bb; D.deg = s.bb[2] - s.bb[0]; D.z = s.zDay; if (!had) D.fade = 0; return had; };
      }
    } else if (s.swapped) {  /* owner 22 Nov 2026: late tiles go up as small patches, a few per frame, even mid-zoom (was: whole canvases, only at rest) */
      /* perf (1 Dec 2026): the mipmaps of the whole 2048-4096 px layer were rebuilt every frame a patch arrived. Now: patches go up as soon
         as their bitmap is ready; the mip chain is rebuilt once the camera has rested 150 ms (or at most every 600 ms), so zooming back out
         still never shimmers, and the layer is never resampled mid-gesture. */
      let n = phone ? 2 : 4; const now = performance.now();
      s.layers.forEach((l, i) => { if (l.dirty && n > 0) { for (let k = 0; k < l.rects.length && n > 0; ) { if (subTex(i, l, l.rects[k])) { l.rects.splice(k, 1); n--; l.mip = 1; } else k++; } if (!l.rects.length) l.dirty = false; }
        if (l.mip && now - (D.moved || 0) > 150 && now - (l.mipT || 0) > 600) { l.mip = 0; l.mipT = now; gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, dtex[i]); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); } });
    }
  };
  /* Owner 21 Nov 2026 (load ahead): once a view has loaded, quietly fetch the next, sharper level for the middle of the screen
     (day + city lights) so zooming in further is instant from the browser cache. At most 24 tiles, only when the tab is visible. */
  const ahead = (bb, zDay) => {
    if (document.hidden || zDay >= (phone ? 9 : 10)) return;
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2, hx = (bb[2] - bb[0]) / 4, hy = (bb[3] - bb[1]) / 4, wide = bb[2] - bb[0] > 25;
    let n = 0;
    [[wide ? BM : LAY[0], Math.min(wide ? 6 : 10, zDay + 1)], [LAY[2], Math.min(7, zDay + 1)]].forEach(([L, z]) => {
      const d = tdeg(z), c0 = Math.floor((cx - hx + 180) / d), c1 = Math.floor((cx + hx + 180) / d), r0 = Math.floor((90 - cy - hy) / d), r1 = Math.floor((90 - cy + hy) / d);
      for (let r = Math.max(0, r0); r <= r1; r++) for (let c = Math.max(0, c0); c <= c1; c++) { if (n++ >= 24) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.src = turl(L, z, r, c); }
    });
  };
  const plan = (W, H, R, lon0, lat0, moving) => {
    const cam = R.toFixed(1) + ',' + lon0.toFixed(3) + ',' + lat0.toFixed(3); if (cam !== D.cam) { D.cam = cam; D.moved = performance.now(); }
    const rad = Math.asin(Math.min(1, Math.max(W, H) * .5 / R)) * 180 / Math.PI;  // angular radius of what is on screen
    D.want = Math.max(0, Math.min(1, (58 - rad) / 20));                               // fades in from ~58° to ~38° on screen (country-level zoom); full Earth unchanged
    // Full app zooms reach much larger atlases; schedule them only after the gesture settles.
    if (fullApp && moving) { clearTimeout(D.timer); clearTimeout(D.pre); return; }
    if (D.want <= 0) return;
    const half = Math.min(60, rad * 1.15), la0 = Math.max(-84, lat0 - half), la1 = Math.min(84, lat0 + half), cl = Math.max(.2, Math.cos(lat0 * Math.PI / 180));
    const hw = Math.min(170, half / cl), bb = [lon0 - hw, la0, lon0 + hw, la1];
    if (bb[0] < -180 || bb[2] > 180) { const s = bb[0] < -180 ? -180 - bb[0] : 180 - bb[2]; bb[0] += s; bb[2] += s; }  // keep inside the map
    // level so one tile pixel is about one screen pixel (never finer than Landsat level 10, ~30-60 m)
    const degPerPx = (bb[3] - bb[1]) / (H * Math.min(3, devicePixelRatio || 1) /* owner 22 Nov 2026: same density cap as the renderer, so 3x phones get full-sharpness tiles */), zDay = Math.max(2, Math.min(phone ? 9 : 10, Math.ceil(Math.log2(288 / 512 / degPerPx))));
    const cur = D.set ? D.set.bb : null, inside = cur && bb[0] >= cur[0] && bb[2] <= cur[2] && bb[1] >= cur[1] && bb[3] <= cur[3] && (bb[2] - bb[0]) > (cur[2] - cur[0]) * .45 && D.set.zDay >= zDay;
    if (inside) return;
    const snap = tdeg(zDay), sb = [Math.floor(bb[0] / snap) * snap, Math.floor(bb[1] / snap) * snap, Math.ceil(bb[2] / snap) * snap, Math.ceil(bb[3] / snap) * snap].map(v => +v.toFixed(5));
    const go = () => { request(sb, zDay); clearTimeout(D.pre); D.pre = setTimeout(() => ahead(sb, zDay), 450); };
    /* Owner 21 Nov 2026 (smoother zoom): wait until the camera rests for 0.14 s before swapping in new detail, so tiles do not
       change mid-gesture; a long zoom still refreshes at least every 0.7 s */
    clearTimeout(D.timer); if (performance.now() - D.last > 700 || (fullApp && !moving)) go(); else D.timer = setTimeout(go, 140);  // 3 Dec: Globe app loads sharper detail the moment a zoom ends
  };
  // preload the busiest news places at the level a full zoom would use, so zooming there is instant (from the browser cache)
  const preload = () => {
    const st = window.stories || (typeof stories !== 'undefined' ? stories : null); if (!Array.isArray(st) || !st.length) return setTimeout(preload, 3000);
    const n = {}; for (const s of st) { const l = s.location; if (l && isFinite(l.lat) && isFinite(l.lon)) { const k = Math.round(l.lat) + ',' + Math.round(l.lon); (n[k] = n[k] || { lat: l.lat, lon: l.lon, c: 0 }).c++; } }
    const top = Object.values(n).sort((a, b) => b.c - a.c).slice(0, phone ? 5 : 10), z = phone ? 8 : 9, d = tdeg(z), zn = 6, dn = tdeg(zn);
    let i = 0; const next = () => { const p = top[i++]; if (!p) return;
      const r = Math.floor((90 - p.lat) / d), c = Math.floor((p.lon + 180) / d);
      [0, 1, 3].forEach(k => { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = turl(LAY[k], z, r, c); });
      const im = new Image(); im.crossOrigin = 'anonymous'; im.src = turl(LAY[2], zn, Math.floor((90 - p.lat) / dn), Math.floor((p.lon + 180) / dn));
      setTimeout(next, 400); };
    next();
  };
  /* Globe session 4 Dec 2026 (first load under 5 MB): the hot-spot tiles (about 4.5 MB on desktop) are fetched once the person first touches,
     drags, scrolls or zooms the globe, not 6 s after every visit; zooming in still finds them in the cache. Skipped with Data Saver on. */
  const wake = () => { ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(t => removeEventListener(t, wake, true)); if (!(navigator.connection && navigator.connection.saveData)) setTimeout(preload, 300); };
  ['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach(t => addEventListener(t, wake, { capture: true, passive: true }));
  // city names when zoomed in (Natural Earth, public domain): small, grey, below the orange markers; more cities the closer you get
  let CITIES = null; fetch(`${BASE}cities.json`).then(r => r.ok ? r.json() : null).then(d => { CITIES = d; }).catch(() => {});
  const labels = (ctx, W, H, cx, cy, R, lon0, lat0) => {
    const D3 = E.detail, a = D3.want * (D3.bb ? D3.fade : 0); if (!CITIES || a < .05) return;
    const rad = Math.asin(Math.min(1, Math.max(W, H) * .5 / R)) * 180 / Math.PI, minPop = rad > 30 ? 5e6 : rad > 15 ? 2e6 : rad > 8 ? 8e5 : 4e5;  /* owner 21 Nov 2026: fewer names */
    const r = Math.PI / 180, c0 = Math.cos(lat0 * r), s0 = Math.sin(lat0 * r), placed = [];
    const now = performance.now(), seen = E.labSeen || (E.labSeen = new Map()), live = new Set();  /* owner 22 Nov 2026: city names fade in instead of popping */
    ctx.save(); ctx.font = '500 12px Inter,system-ui,sans-serif'; ctx.textBaseline = 'middle';
    for (const [n, la, lo, pop] of CITIES) {
      if (pop < minPop) continue; const ph = la * r, d = lo * r - lon0 * r, cp = Math.cos(ph), z = s0 * Math.sin(ph) + c0 * cp * Math.cos(d); if (z < .2) continue;
      const x = cx + R * cp * Math.sin(d), y = cy - R * (c0 * Math.sin(ph) - s0 * cp * Math.cos(d)); if (x < 0 || y < 0 || x > W || y > H) continue;
      if ((window.__markPts || []).some(m => (m[0] - x) ** 2 + (m[1] - y) ** 2 < 34 * 34)) continue;  // an orange marker is here: its own label wins
      const w = ctx.measureText(n).width, box = [x - 34, y - 30, x + 40 + w, y + 30]; if (placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue; placed.push(box);
      live.add(n); if (!seen.has(n)) seen.set(n, now); const fa = Math.min(1, (now - seen.get(n)) / 300);
      ctx.globalAlpha = a * fa * (pop >= 1e6 ? .95 : .75); ctx.fillStyle = 'rgba(232,230,226,.9)'; ctx.beginPath(); ctx.arc(x, y, pop >= 1e6 ? 2.4 : 1.8, 0, 7); ctx.fill();
      const big = pop >= 1e6; ctx.font = (big ? '600 13px' : '500 12px') + ' Inter,system-ui,sans-serif'; const tw = ctx.measureText(n).width; ctx.fillStyle = 'rgba(10,10,12,.72)'; ctx.beginPath(); ctx.roundRect(x + 3, y - 9, tw + 10, 18, 5); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = big ? '#fff' : 'rgba(226,224,220,.95)'; ctx.fillText(n, x + 8, y + .5);  /* readable label (owner 21 Nov 2026) */
      if (placed.length > 14) break;
    }
    for (const k of [...seen.keys()]) if (!live.has(k)) seen.delete(k);
    ctx.restore();
  };
  // city glow (owner 21 Nov 2026, option C): a soft warm glow at every city over 300,000 people on the night side (Natural Earth population),
  // so regions where the satellite sees only faint light (Central Africa, Siberia, Canada, inland China) still show their real cities.
  const GLOW = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,214,160,1)'); gr.addColorStop(.35, 'rgba(255,160,70,.45)'); gr.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; })();
  const cityGlow = (ctx, cx, cy, R, lon0, lat0, sp) => {
    if (!CITIES) return; const r = Math.PI / 180, c0 = Math.cos(lat0 * r), s0 = Math.sin(lat0 * r), sx = Math.cos(sp.la) * Math.cos(sp.lo), sy = Math.cos(sp.la) * Math.sin(sp.lo), sz = Math.sin(sp.la), b = Math.max(.8, Math.min(2.2, R / 260));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [, la, lo, pop] of CITIES) {
      if (pop < ((la > 47 && lo < -50) || (la > 48 && lo > 30) || (la < -10 && lo > 110) || (la < 16 && la > -36 && lo > -20 && lo < 52) ? 1e5 : 3e5)) continue;  /* sparse regions (Canada, Russia, Australia, Africa): towns over 100k too */ const ph = la * r, l2 = lo * r, cp = Math.cos(ph), nf = -(cp * Math.cos(l2) * sx + cp * Math.sin(l2) * sy + Math.sin(ph) * sz); if (nf < .02) continue;
      const d = l2 - lon0 * r, z = s0 * Math.sin(ph) + c0 * cp * Math.cos(d); if (z < .05) continue;
      const x = cx + R * cp * Math.sin(d), y = cy - R * (c0 * Math.sin(ph) - s0 * cp * Math.cos(d)), rr = b * (1.2 + Math.log10(pop / 3e5) * 1.3) * 2.4;
      ctx.globalAlpha = (E.gk ?? 1) * Math.min(1, nf * 4) * Math.min(1, z * 3) * .3 * (1 - E.detail.want * .85 * (E.detail.gk || 0)); ctx.drawImage(GLOW, x - rr, y - rr, rr * 2, rr * 2);
    }
    ctx.restore();
  };
  /* perf (3 Dec 2026, owner: still laggy on a laptop): the city glow is drawn by the graphics card in ONE draw call (points), right after
     the Earth, instead of one 2D drawImage per city (~785 per frame on the homepage). Same cities, sizes, colours and fades as cityGlow
     above; added onto the Earth like the original 'lighter' glow. cityGlow stays as the fallback if this program cannot be built. */
  const G2 = (() => { try {
    const vs = `attribute vec3 c;uniform vec2 view;uniform vec3 g;uniform vec2 rot;uniform vec3 sv;uniform float b;uniform float dpr;uniform float k;varying float va;
void main(){float ph=c.x,l2=c.y,cp=cos(ph);float nf=-(cp*cos(l2)*sv.x+cp*sin(l2)*sv.y+sin(ph)*sv.z);float d=l2-rot.x;float z=sin(rot.y)*sin(ph)+cos(rot.y)*cp*cos(d);
va=k*min(1.,nf*4.)*min(1.,z*3.);if(nf<.02||z<.05||va<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
float x=g.x+g.z*cp*sin(d),y=g.y-g.z*(cos(rot.y)*sin(ph)-sin(rot.y)*cp*cos(d));gl_Position=vec4(x/view.x*2.-1.,1.-y/view.y*2.,0.,1.);gl_PointSize=2.*b*c.z*dpr;}`;
    const fs = `precision mediump float;varying float va;
void main(){float t=length(gl_PointCoord-.5)*2.;if(t>1.)discard;vec4 c0=vec4(1.,.839,.627,1.),c1=vec4(1.,.627,.275,.45),c2=vec4(1.,.549,.157,0.);
vec4 c=t<.35?mix(c0,c1,t/.35):mix(c1,c2,(t-.35)/.65);float a=c.a*va;gl_FragColor=vec4(c.rgb*a,a);}`;
    const p2 = gl.createProgram(); gl.attachShader(p2, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p2, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p2);
    if (!gl.getProgramParameter(p2, gl.LINK_STATUS)) return null;
    const L = n => gl.getUniformLocation(p2, n);
    return { p: p2, a: gl.getAttribLocation(p2, 'c'), buf: gl.createBuffer(), n: 0, src: null, maxPt: gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64,
      u: { view: L('view'), g: L('g'), rot: L('rot'), sv: L('sv'), b: L('b'), dpr: L('dpr'), k: L('k') } };
  } catch (e) { return null; } })();
  const glowGL = (W, H, cx, cy, R, lon0, lat0, sp, k, dpr) => {
    if (!G2 || !CITIES) return false; const r = Math.PI / 180;
    if (G2.src !== CITIES) { G2.src = CITIES; const a = [];
      for (const [, la, lo, pop] of CITIES) { if (pop < ((la > 47 && lo < -50) || (la > 48 && lo > 30) || (la < -10 && lo > 110) || (la < 16 && la > -36 && lo > -20 && lo < 52) ? 1e5 : 3e5)) continue;
        a.push(la * r, lo * r, (1.2 + Math.log10(pop / 3e5) * 1.3) * 2.4); }
      gl.bindBuffer(gl.ARRAY_BUFFER, G2.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); G2.n = a.length / 3; }
    const b = Math.max(.8, Math.min(2.2, R / 260)); if (2 * b * 8.6 * dpr > G2.maxPt) return false;  // the biggest glow must fit this GPU's point size, else use the 2D path
    gl.useProgram(G2.p); gl.bindBuffer(gl.ARRAY_BUFFER, G2.buf); gl.enableVertexAttribArray(G2.a); gl.vertexAttribPointer(G2.a, 3, gl.FLOAT, false, 0, 0);
    gl.uniform2f(G2.u.view, W, H); gl.uniform3f(G2.u.g, cx, cy, R); gl.uniform2f(G2.u.rot, lon0 * r, lat0 * r);
    gl.uniform3f(G2.u.sv, Math.cos(sp.la) * Math.cos(sp.lo), Math.cos(sp.la) * Math.sin(sp.lo), Math.sin(sp.la)); gl.uniform1f(G2.u.b, b); gl.uniform1f(G2.u.dpr, dpr); gl.uniform1f(G2.u.k, k);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, G2.n); gl.disable(gl.BLEND);
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);  // back to the Earth program
    return true;
  };
  /* Release 2b facilities layer (off by default; ?layer=facilities or E.facilities(true)). WebGL points, one draw call;
     precomputed clusters from assets/facilities (8 / 2 / 0.5 degree grids by zoom), loaded only when switched on. */
  const G3 = (() => { try {
    const vs = `attribute vec4 c;uniform vec2 view;uniform vec3 g;uniform vec2 rot;uniform float dpr;uniform float ps;varying float vk;varying float va;
void main(){float ph=c.x,l2=c.y,cp=cos(ph);float d=l2-rot.x;float z=sin(rot.y)*sin(ph)+cos(rot.y)*cp*cos(d);
if(z<.05){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}va=min(1.,z*4.);vk=c.w;
float x=g.x+g.z*cp*sin(d),y=g.y-g.z*(cos(rot.y)*sin(ph)-sin(rot.y)*cp*cos(d));gl_Position=vec4(x/view.x*2.-1.,1.-y/view.y*2.,0.,1.);gl_PointSize=c.z*dpr*ps;}`;
    const fs = `precision mediump float;varying float vk;varying float va;
void main(){vec2 d=gl_PointCoord-.5;float w=vk,rt=step(63.5,w);w-=64.*rt;float vf=step(31.5,w);w-=32.*vf;float pl=step(15.5,w);w-=16.*pl;float ap=step(7.5,w),k=w-8.*ap;
float t=pl>.5?max(abs(d.x),abs(d.y))*2.:length(d)*2.;if(t>1.)discard;vec3 col=k<.5?vec3(1.,.48,.1):k<1.5?vec3(.35,.75,1.):k<2.5?vec3(.85,.85,.9):k<3.5?vec3(.95,.75,.3):vec3(.6,.9,.6);
float a=va*(t>.72?(1.-t)/.28:.85);if(pl>.5)a=va*.95*smoothstep(.5,.6,t)*(1.-smoothstep(.9,1.,t));if(ap>.5)a=va*(pl>.5?.55:.6)*smoothstep(.45,.62,t)*(1.-smoothstep(.86,1.,t))*(pl>.5?step(.5,fract((d.x+d.y)*4.)):1.);
if(vf>.5&&t>.8){col=vec3(1.);a=max(a,va*.95*(1.-smoothstep(.95,1.,t)));}if(rt>.5){col=mix(col,vec3(.55),.6);a*=.45;}gl_FragColor=vec4(col*a,a);}`;
    const p3 = gl.createProgram(); gl.attachShader(p3, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p3, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p3);
    if (!gl.getProgramParameter(p3, gl.LINK_STATUS)) return null;
    const L = n => gl.getUniformLocation(p3, n);
    return { p: p3, a: gl.getAttribLocation(p3, 'c'), buf: gl.createBuffer(), n: 0, z: -1, lv: {}, idx: null, maxPt: gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1] || 64,
      u: { view: L('view'), g: L('g'), rot: L('rot'), dpr: L('dpr'), ps: L('ps') } };
  } catch (e) { return null; } })();
  const FAC_BASE = location.pathname.includes('/assets/globe/') ? '../facilities/' : 'assets/facilities/';
  E.facilities = on => { E.fac = !!on; if (on && G3 && !G3.idx) G3.idx = fetch(FAC_BASE + 'index.json').then(r => r.ok ? r.json() : null).catch(() => null);
    let cr = document.getElementById('fac-credit'); if (!on) { if (cr) cr.remove(); return; }
    let inApp = false; try { inApp = parent !== window && !!parent.document.getElementById('facBtn'); } catch (e) {}
    if (inApp) return;  // Globe app: the app shows the source line itself, clear of its panels and phone sheet (4 Dec 2026)
    if (G3 && G3.idx) G3.idx.then(i => { if (!i || !i.sources || !i.sources.length || !E.fac || document.getElementById('fac-credit')) return; cr = document.createElement('div'); cr.id = 'fac-credit';
      cr.style.cssText = 'position:fixed;left:12px;bottom:8px;z-index:30;max-width:min(330px,calc(100vw - 24px));padding:5px 9px;border-radius:9px;background:rgba(10,10,12,.72);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);font:10.5px/1.4 Inter,system-ui,sans-serif;color:rgba(232,232,234,.78);pointer-events:none';
      cr.textContent = 'Facilities (' + i.points.toLocaleString('en-US') + '): ' + i.sources.map(x => x.attribution).join(' · ') + '. Locations as reported by each source.'; document.body.append(cr); }); };
  try { const q = new URLSearchParams(location.search).get('layer') ?? (parent !== window ? new URLSearchParams(parent.location.search).get('layer') : null); if (q && q.split(',').includes('facilities')) E.facilities(true); } catch (e) {}
  // Layers menu switch (Release 2b): shown only when published facilities exist; same look as the other switches
  const facSwitch = () => { const sw = document.getElementById('sw-fac'); if (!sw || sw.dataset.ready) return; sw.dataset.ready = '1';
    fetch(FAC_BASE + 'index.json').then(r => r.ok ? r.json() : null).then(i => { if (!i || !i.points) return; sw.hidden = false; sw.setAttribute('aria-checked', String(!!E.fac));
      const sub = document.getElementById('fac-sub'); if (sub) sub.textContent = i.points.toLocaleString('en-US') + ' power plants, factories, airports and mines'; }).catch(() => {});
    sw.addEventListener('click', () => { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(on)); E.facilities(on); }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', facSwitch); else facSwitch();
  /* Globe session 3 Dec 2026: close in, real facility positions from the position tiles (30 degrees; lat, lon, kind only) (only tiles in view, at most 6 fetches
     at a time, kept for the tab) instead of the 0.5-degree cluster grid, which looked like a dot matrix. Clusters stay for the world view. */
  const FAC_PTS_R = 2.2, facTiles = {}, facPend = { n: 0 }, FAC_ST = { o: 0, c: 1, a: 2, x: 3 };
  /* Release 2c (Globe session 4 Dec 2026): each point keeps status (operating / under construction / planned / retired) and flags (approximate, owner verified);
     the style code sent to the shader is kind + 8 approximate + 16 planned or under construction + 32 owner verified + 64 retired.
     Filters (E.facFilter) need every position tile; country, ownership class and capacity also need the s/ sidecar, fetched only when such a filter is set. */
  E.facF = null; E.facFv = 0;
  const facNeedSide = F => !!(F && (F.own || F.cc || F.mw));
  const facPass = (T, j, F) => { if (F.kinds && !F.kinds.includes(T.k[j])) return false; if (F.st && !F.st.includes(T.s[j])) return false; if (F.approx === false && (T.f[j] & 1)) return false;
    if (!facNeedSide(F)) return true; const S = T.side; if (!S) return false;
    if (F.own && S.ow[j] < F.own) return false; if (F.cc && S.ctry[S.cc[j]] !== F.cc) return false; if (F.mw && !(S.mw[j] >= F.mw)) return false; return true; };
  const facEnc = T => { const F = E.facF, r = Math.PI / 180, a = new Float32Array(T.n * 4); let j = 0, m = 0;
    for (let q = 0; q < T.n; q++) { if (F && !facPass(T, q, F)) continue; const f = T.f[q], st = T.s[q], pl = st === 1 || st === 2;
      a[j++] = T.la[q] * r; a[j++] = T.lo[q] * r; a[j++] = (f & 1 ? 5 : 4) + (pl ? .5 : 0); a[j++] = T.k[q] + (f & 1 ? 8 : 0) + (pl ? 16 : 0) + (f & 2 ? 32 : 0) + (st === 3 ? 64 : 0); m++; }
    T.a = a.subarray(0, j); T.fv = E.facFv; T.shown = m; return T.a; };
  const facTile = (i, key) => { const T = facTiles[key] = { st: 'loading', a: null, n: 0 }; facPend.n++;
    Promise.all((i.pos ? [].concat(i.pos[key] || []) : i.tiles[key] || []).map(f => fetch(FAC_BASE + f).then(r => r.ok ? r.json() : { rows: [] }))).then(parts => {
      const rows = []; for (const d of parts) { const cols = d.cols || ['lat', 'lon', 'kind'], st = cols.length, sc = d.scale || 1, iS = cols.indexOf('status'), iF = cols.indexOf('flags');
        for (const x of d.rows || []) rows.push([x.la, x.lo, x.k, 0, 0]);
        if (d.enc === 'd4') { for (const g of d.groups || []) { let la = 0, lo = 0; const A = g.la, B = g.lo, M = g.m;  // compact positions (8 Dec 2026): 1/10,000-degree differences, m = kind + 5 status + 20 flags
            for (let q = 0; q < M.length; q++) { la += A[q]; lo += B[q]; const m = M[q]; rows.push([la / 1e4, lo / 1e4, m % 5, ((m / 5) | 0) % 4, (m / 20) | 0]); } } continue; }
        for (const g of d.groups || []) { if (g.xy) for (let q = 0; q < g.xy.length; q += st) rows.push([g.xy[q] / sc, g.xy[q + 1] / sc, g.xy[q + 2], iS >= 0 ? FAC_ST[g.xy[q + iS]] ?? 0 : 0, iF >= 0 ? g.xy[q + iF] : st > 4 ? g.xy[q + 4] : 0]);
          else for (const x of g.rows) rows.push([x[3], x[4], x[2], 0, x[8] || 0]); } }
      const n = T.n = rows.length; T.la = new Float32Array(n); T.lo = new Float32Array(n); T.k = new Uint8Array(n); T.s = new Uint8Array(n); T.f = new Uint8Array(n);
      rows.forEach((x, q) => { T.la[q] = x[0]; T.lo[q] = x[1]; T.k[q] = x[2]; T.s[q] = x[3]; T.f[q] = x[4]; }); facEnc(T); T.st = 'ok'; G3.sig = ''; })
      .catch(() => { T.st = 'err'; }).finally(() => { facPend.n--; facWake(); }); };
  /* Sidecar: one combined file s/all-*.json for all tiles (owner 8 Dec 2026: was 56 files, 9-22 s on a slow line), fetched once; co = country * 4 + ownership.
     Older bundles with one s/<tile> file per tile still work. */
  const facSideAll = i => G3.sideAll || (performance.now() - (G3.sideFail || -1e9) < 5000 ? Promise.reject('wait') : G3.sideAll = Promise.all([].concat(i.side_all).map(f => fetch(FAC_BASE + f).then(r => { if (!r.ok) throw r.status; return r.json(); })))
    .then(parts => { const tiles = {}; for (const d of parts) Object.assign(tiles, d.tiles); return { countries: parts[0] ? parts[0].countries : [], tiles }; })
    .catch(e => { G3.sideAll = null; G3.sideFail = performance.now(); throw e; }));  // a failed fetch is retried after 5 s
  const facSideSet = (T, ctry, cc, ow, mw) => { if (cc.length === T.n) { T.side = { ctry: ctry || [], cc, ow, mw }; T.sst = 'ok'; if (!E.facCountryList) E.facCountryList = ctry; } else T.sst = 'err';  // misaligned: such filters show nothing here rather than wrong points
    T.fv = -1; G3.sig = ''; };
  const facSide = (i, key) => { const T = facTiles[key]; if (!T || T.sst) return;
    if (i.side_all) { T.sst = 'loading'; facPend.n++;
      facSideAll(i).then(A => { const cc = [], ow = [], mw = []; for (const g of A.tiles[key] || []) { for (const v of g.co) { cc.push(v >> 2); ow.push(v & 3); } mw.push(...g.mw); } facSideSet(T, A.countries, cc, ow, mw); })
        .catch(() => { T.sst = null; }).finally(() => { facPend.n--; facWake(); }); return; }
    if (!i.side || !i.side[key]) { T.sst = 'none'; return; } T.sst = 'loading'; facPend.n++;
    Promise.all([].concat(i.side[key]).map(f => fetch(FAC_BASE + f).then(r => r.json()))).then(parts => { const cc = [], ow = [], mw = []; let ctry = null;
      for (const d of parts) { ctry = ctry || d.countries; for (const g of d.groups || []) { cc.push(...g.cc); ow.push(...g.ow); mw.push(...g.mw); } }
      facSideSet(T, ctry, cc, ow, mw); }).catch(() => { T.sst = 'err'; T.fv = -1; G3.sig = ''; }).finally(() => { facPend.n--; facWake(); }); };
  const facWake = () => { try { if (window.__globeWake) window.__globeWake(); } catch (e) {} };  // 8 Dec 2026: an idle globe stops drawing; filter changes and arriving tiles must wake it
  E.facFilter = F => { E.facF = F || null; E.facFv++; if (G3) G3.sig = ''; facWake(); };
  E.facStats = () => { let shown = 0, loaded = 0, keys = 0; const i = G3 && G3.info; if (!i) return { shown: 0, loading: true };
    const src = i.pos || i.tiles; for (const k in src) { keys++; const T = facTiles[k]; if (T && T.st === 'ok') { loaded++; shown += T.shown || 0; } }
    return { shown, total: i.points, loading: loaded < keys || Object.values(facTiles).some(T => T.st === 'ok' && (T.fv !== E.facFv || (facNeedSide(E.facF) && (!T.sst || T.sst === 'loading')))) }; };
  const facPoints = (i, W, H, R, lon0, lat0) => {  // which tiles the view covers (all of them while a filter is on); returns the merged buffer once they are in
    const ang = Math.asin(Math.min(1, Math.hypot(W, H) / 2 / R)) / Math.PI * 180 + 2, dl = ang / Math.max(.15, Math.cos(Math.min(75, Math.abs(lat0) + ang * .4) * Math.PI / 180));
    const D = i.pos ? i.pos_deg || 30 : 15, src = i.pos || i.tiles, r0 = Math.max(0, Math.floor((lat0 - ang + 90) / D)), r1 = Math.min(180 / D - 1, Math.floor((lat0 + ang + 90) / D)), keys = [];
    if (E.facF) {  // filtered: every tile, nearest to the centre of the view first (8 Dec 2026), so the visible side of the globe fills in before the far side
      const r = Math.PI / 180, c = k => { const [a, b] = k.split('_').map(Number), la = (a * D - 90 + D / 2) * r, lo = (b * D - 180 + D / 2) * r;
        return Math.sin(la) * Math.sin(lat0 * r) + Math.cos(la) * Math.cos(lat0 * r) * Math.cos(lo - lon0 * r); };
      keys.push(...Object.keys(src).sort((x, y) => c(y) - c(x))); } else
    for (let rr = r0; rr <= r1; rr++) for (let lo = lon0 - Math.min(180, dl); lo <= lon0 + Math.min(180, dl) + D - .01; lo += D) {
      const cc = ((Math.floor((lo + 180) / D) % (360 / D)) + 360 / D) % (360 / D), k = rr + '_' + cc; if (src[k] && !keys.includes(k)) keys.push(k); }
    for (const k of keys) if (!facTiles[k] && facPend.n < 6) facTile(i, k);
    if (facNeedSide(E.facF)) for (const k of keys) if (facTiles[k] && facTiles[k].st === 'ok' && !facTiles[k].sst && facPend.n < 6) facSide(i, k);
    const ready = keys.filter(k => facTiles[k] && facTiles[k].st === 'ok');
    for (const k of ready) if (facTiles[k].fv !== E.facFv) { facEnc(facTiles[k]); G3.sig = ''; }
    const sig = ready.sort().join(',') + '|' + E.facFv;
    if (sig !== G3.sig || G3.z !== 'p') { G3.sig = sig; G3.z = 'p'; let n = 0; for (const k of ready) n += facTiles[k].a.length; const a = new Float32Array(n); n = 0;
      for (const k of ready) { a.set(facTiles[k].a, n); n += facTiles[k].a.length; } gl.bindBuffer(gl.ARRAY_BUFFER, G3.buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); G3.n = n / 4; }
    return !!E.facF || (ready.length > 0 && ready.length >= keys.length * .5);  // until half the view is in, the clusters keep showing (no empty globe); filtered: never the unfiltered clusters
  };
  /* Globe session 3 Dec 2026: click a facility (zoomed in, real positions) -> small card with name, type, details and source,
     read from the detail tile that holds it */
  const FAC_KIND = ['Power plant', 'Factory', 'Airport', 'Mine', 'Site'];
  E.facTap = (x, y) => {
    if (!E.fac || !G3 || G3.z !== 'p' || !G3.view || !G3.info) return false; const [W, H, cx, cy, R, lon0, lat0] = G3.view, r = Math.PI / 180, ry = lat0 * r, rx = lon0 * r;
    let best = null, bd = 14 * 14;
    for (const k in facTiles) { const a = facTiles[k].a; if (!a) continue;
      for (let i = 0; i < a.length; i += 4) { const ph = a[i], d = a[i + 1] - rx, cp = Math.cos(ph), z = Math.sin(ry) * Math.sin(ph) + Math.cos(ry) * cp * Math.cos(d); if (z < .05) continue;
        const px = cx + R * cp * Math.sin(d), py = cy - R * (Math.cos(ry) * Math.sin(ph) - Math.sin(ry) * cp * Math.cos(d)), q = (px - x) ** 2 + (py - y) ** 2;
        if (q < bd) { bd = q; best = { la: ph / r, lo: a[i + 1] / r, k: a[i + 3] % 8, ap: Math.floor(a[i + 3] / 8) % 2 === 1, px, py }; } } }
    if (!best) return false;
    const TD = G3.info.pos_deg || 15, key = Math.floor((best.la + 90) / TD) + '_' + Math.floor((best.lo + 180) / TD), files = G3.info.tiles[key] || [];
    let card = document.getElementById('fac-card'); if (!card) { card = document.createElement('div'); card.id = 'fac-card'; card.setAttribute('role', 'dialog'); document.body.append(card);
      card.style.cssText = 'position:fixed;z-index:40;max-width:260px;padding:10px 12px;border-radius:12px;background:rgba(14,14,16,.92);border:1px solid rgba(255,255,255,.1);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);font:12px/1.45 Inter,system-ui,sans-serif;color:#e8e8ea;box-shadow:0 8px 28px rgba(0,0,0,.45)';
      addEventListener('pointerdown', e => { if (!card.contains(e.target)) card.hidden = true; }, true);
      new MutationObserver(() => { try { if (card.hidden && card._tl) { const P = parent.document; if (card._tl.cls) P.body.classList.add('tl'); for (const el of card._tl.els) el.style.visibility = ''; card._tl = null; } } catch (e) {} }).observe(card, { attributes: true, attributeFilter: ['hidden'] }); }
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const floor = (x0, x1) => { let y = innerHeight; try { const P = parent.document, fr = frameElement.getBoundingClientRect(), H = parent.innerHeight;  // 8 Dec 2026: stop above whatever the Globe app pins to the bottom over this frame (timeline, its button, the bottom sheet)
        for (const el of P.body.children) { if (el.tagName === 'IFRAME' || !/fixed|absolute/.test(parent.getComputedStyle(el).position)) continue; for (const e of [el, ...el.children]) { const r = e.getBoundingClientRect();
          if (!r.height || r.top < H * .4 || r.right - fr.left < x0 || r.left - fr.left > x1 || parent.getComputedStyle(e).visibility === 'hidden' || parent.getComputedStyle(e).display === 'none') continue; y = Math.min(y, r.top - fr.top - 6); } } } catch (e) {} return Math.max(120, y); };
    const ceil = (x0, x1) => { let y = 8; try { const P = parent.document, fr = frameElement.getBoundingClientRect(), H = parent.innerHeight;  // 8 Dec 2026: and below the search bar, chips and buttons pinned to the top
        for (const el of P.body.children) { if (el.tagName === 'IFRAME' || !/fixed|absolute/.test(parent.getComputedStyle(el).position)) continue; for (const e of [el, ...el.children]) { const r = e.getBoundingClientRect();
          if (!r.height || r.top > H * .3 || r.bottom > H * .45 || r.right - fr.left < x0 || r.left - fr.left > x1 || parent.getComputedStyle(e).visibility === 'hidden') continue; y = Math.max(y, r.bottom - fr.top + 6); } } } catch (e) {} return y; };
    const place = () => { try { const P = parent.document, B = P.body; if (parent.innerWidth <= 820 && !card._tl) { const els = ['txA', 'tlBtn'].map(id => P.getElementById(id)).filter(el => el && el.style.visibility !== 'hidden');  // 8 Dec 2026: on phones the timeline steps aside while a site card is open (as it does for news cards) and returns after
        card._tl = { cls: B.classList.contains('tl'), els }; B.classList.remove('tl'); for (const el of els) el.style.visibility = 'hidden'; } } catch (e) {}
      card.hidden = false; card.style.maxHeight = 'none'; const w = card.offsetWidth, x = Math.max(8, Math.min(innerWidth - w - 8, best.px + 14)), fl = floor(x, x + w), cl = Math.min(ceil(x, x + w), fl - 140);
      card.style.maxHeight = (fl - cl - 8) + 'px'; card.style.overflowY = 'auto'; const h = card.offsetHeight; card.style.left = x + 'px'; card.style.top = Math.max(cl, Math.min(fl - h - 8, best.py - h / 2)) + 'px'; };
    card.innerHTML = `<b style="font-weight:600">${FAC_KIND[best.k] || 'Site'}</b><div style="color:rgba(232,232,234,.6)">Loading…</div>`; place();
    Promise.all(files.map(f => fetch(FAC_BASE + f).then(q => q.ok ? q.json() : {}).catch(() => ({})))).then(parts => { let hit = null, hd = 1e-6;
      for (const d of parts) { const C = d.cols || [], ix = n => C.indexOf(n), I = { n: ix('name'), k: ix('kind'), la: ix('lat'), lo: ix('lon'), c: ix('country'), i: ix('info'), s: ix('source'), st: ix('status'), f: ix('flags'),
          ov: ix('owners_verified'), op: ix('operators_reported'), ou: ix('ownership_unconfirmed'), sr: ix('status_reported'), u: ix('url'), pv: ix('parents_verified') }, g_ = (x, k) => I[k] >= 0 ? x[I[k]] : undefined;
        if (I.la < 0) { I.la = 3; I.lo = 4; I.n = 1; I.k = 2; I.c = 5; I.i = 6; I.s = 7; I.f = 8; }  // older tiles without column names
        for (const g of d.groups || []) for (const x of g.rows) { const q = (x[I.la] - best.la) ** 2 + (x[I.lo] - best.lo) ** 2; if (q < hd || (!hit && q < 1e-6)) { hd = q;
          hit = { n: g_(x, 'n'), k: g_(x, 'k'), c: g_(x, 'c'), i: g_(x, 'i'), s: g_(x, 's'), st: g_(x, 'st'), f: g_(x, 'f') || 0, ov: g_(x, 'ov') || [], op: g_(x, 'op') || [], ou: g_(x, 'ou') || [], pv: g_(x, 'pv') || [], sr: g_(x, 'sr'), u: g_(x, 'u') }; } }
        for (const x of d.rows || []) { const q = (x.la - best.la) ** 2 + (x.lo - best.lo) ** 2; if (q < hd || (!hit && q < 1e-6)) { hd = q; hit = { n: x.n, k: x.k, c: x.c, i: x.i, s: x.s, f: 0, ov: [], op: [], ou: [], pv: [] }; } } }
      if (card.hidden) return; const src = hit && G3.info.sources && G3.info.sources[hit.s], dim = 'color:rgba(232,232,234,.7)';
      const row = (dot, color, text) => `<div style="margin-top:5px;display:flex;align-items:center;gap:6px;color:${color}"><span aria-hidden="true" style="flex:none;width:9px;height:9px;${dot}"></span>${text}</div>`;
      const ST = { o: ['Operating', 'border-radius:50%;background:currentColor', 'rgba(232,232,234,.75)'], c: ['Under construction', 'border:1.5px solid currentColor', '#8fd3ff'], a: ['Planned (announced)', 'border:1.5px solid currentColor', '#8fd3ff'], x: ['Retired or closed', 'border-radius:50%;background:currentColor;opacity:.5', 'rgba(232,232,234,.5)'] };
      const st = hit && ST[hit.st], owners = (a, pre) => [...new Map(a.map(o => Array.isArray(o) ? [o[0], (o[1] && o[1] !== o[0] ? o[1] : String(o[0]).replace(/^lei:/i, 'LEI ').replace(/^wd:/i, 'Wikidata ')) + (typeof o[2] === 'number' ? ' (' + pre + +o[2].toFixed(1) + '%)' : '')] : [o, o])).values()],  // shares as reported by GEM (8 Dec 2026)
        list = (label, a, c) => a.length ? `<div style="margin-top:4px;${c}"><span style="color:rgba(232,232,234,.55)">${label}:</span> ${a.map(esc).join(', ')}</div>` : '';
      card.innerHTML = hit ? `<b style="font-weight:600">${esc(hit.n || FAC_KIND[hit.k])}</b><div style="${dim}">${esc(FAC_KIND[hit.k] || 'Site')}${hit.c ? ' · ' + esc(hit.c) : ''}</div>${hit.i ? `<div>${esc(hit.i)}</div>` : ''}`
        + (st ? row(st[1], st[2], st[0]) + (hit.sr ? `<div style="font-size:10.5px;color:rgba(232,232,234,.5)">${esc(hit.sr)}</div>` : '') : '')
        + ((hit.f & 1) || best.ap ? row('border-radius:50%;border:1.5px dashed currentColor', '#f5b25c', 'Approximate location') : hit.f & 4 ? row('border-radius:50%;background:currentColor', 'rgba(232,232,234,.7)', 'Exact location') : '')
        + (hit.ov.length ? row('border-radius:50%;border:2px solid #fff', '#fff', 'Owner verified') + list('Verified owner' + (hit.ov.length > 1 ? 's' : ''), owners(hit.ov, ''), 'color:#fff') : hit.f & 2 ? row('border-radius:50%;border:2px solid #fff', '#fff', 'Owner verified') : '')
        + list('Parent compan' + (hit.pv.length > 1 ? 'ies' : 'y') + ' (indirect, not direct owner' + (hit.pv.length > 1 ? 's' : '') + ')', owners(hit.pv, 'effective '), dim)  // 8 Dec 2026: parents through the ownership chain, kept apart from owners of record
        + list('Operator (as reported)', hit.op, dim) + list('Ownership not confirmed', hit.ou, 'color:rgba(232,232,234,.6)')
        + `<div style="margin-top:6px;font-size:10.5px;color:rgba(232,232,234,.55)">${esc(src ? src.attribution : '')}${src && src.reported ? ' (' + esc(src.reported) + ')' : ''}. Location as reported by the source.</div>`
        : `<b style="font-weight:600">${FAC_KIND[best.k] || 'Site'}</b><div style="color:rgba(232,232,234,.6)">Details unavailable</div>`; place(); });
    return true;
  };
  const facGL = (W, H, cx, cy, R, lon0, lat0, dpr) => {
    if (!G3 || !G3.idx) return; G3.view = [W, H, cx, cy, R, lon0, lat0]; let z = R < 700 ? 0 : 1;
    if ((R >= FAC_PTS_R * Math.min(W, H) || E.facF) && G3.info && G3.info.tiles && facPoints(G3.info, W, H, R, lon0, lat0)) z = 'p';
    if (!G3.info) G3.idx.then(i => { G3.info = i; });
    if (z !== 'p') {
      if (!G3.lv[z]) { G3.lv[z] = 'loading'; G3.idx.then(i => i && i.clusters && i.clusters[z] ? fetch(FAC_BASE + i.clusters[z]).then(r => r.json()) : null).then(d => {
        if (!d) return; const r = Math.PI / 180, a = new Float32Array(d.rows.length * 4); let j = 0, mx = 1; for (const x of d.rows) mx = Math.max(mx, x[2]);
        for (const [la, lo, n, k] of d.rows) { a[j++] = la * r; a[j++] = lo * r; a[j++] = Math.min(G3.maxPt / 3, 3 + 9 * Math.sqrt(n / mx) + (n > 1 ? 1.5 : 0)); a[j++] = k; }
        G3.lv[z] = a; }).catch(() => { G3.lv[z] = null; }); }
      const a = G3.lv[z]; if (!(a instanceof Float32Array)) return;
      if (G3.z !== z) { G3.z = z; gl.bindBuffer(gl.ARRAY_BUFFER, G3.buf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); G3.n = a.length / 4; }
    }
    gl.useProgram(G3.p); gl.bindBuffer(gl.ARRAY_BUFFER, G3.buf); gl.enableVertexAttribArray(G3.a); gl.vertexAttribPointer(G3.a, 4, gl.FLOAT, false, 0, 0);
    gl.uniform2f(G3.u.view, W, H); gl.uniform3f(G3.u.g, cx, cy, R); gl.uniform2f(G3.u.rot, lon0 * Math.PI / 180, lat0 * Math.PI / 180); gl.uniform1f(G3.u.dpr, dpr);
    // dense views (GEM scale): dots shrink a little so neighbours stay apart; clusters keep their size
    gl.uniform1f(G3.u.ps, G3.z === 'p' ? Math.max(innerWidth < 820 ? .5 : .6, Math.min(1, 1 - (G3.n - 20000) / 150000)) : 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, G3.n); gl.disable(gl.BLEND);
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
  };
  const HOT = new Float32Array(72);
  /* Quality decision for one frame (pure apart from E's own state; E.quality is also used by tests). Returns the satellite render density. */
  E.setMode = m => { if (!['high', 'balanced', 'performance'].includes(m)) return; E.mode = m; E.lvl = 0; E.q = .75; E.ok = 0; E.giv = []; try { localStorage.setItem('inv-globe-quality', m); } catch (e) {} if (E.hiTex) E.hiTex(); };
  E.quality = (moving, iv, devPx) => {
    if (!E.mode) { let m = null; try { const q = new URLSearchParams(location.search).get('gq') ?? (parent !== window ? new URLSearchParams(parent.location.search).get('gq') : null); if (q) localStorage.setItem('inv-globe-quality', q); m = localStorage.getItem('inv-globe-quality'); } catch (e) {}
      E.mode = ['high', 'balanced', 'performance'].includes(m) ? m : 'balanced'; E.lvl = 0; E.q = .75; E.ok = 0; E.giv = []; }
    const full = E.soft ? 1 : Math.min(3, devPx || devicePixelRatio || 1);  // software rendering: 1x
    if (moving && !E.wasMoving) E.giv = [];                                   // a gesture starts: its level is fixed until it ends
    if (moving && iv > 0 && iv < 250) E.giv.push(iv);
    if (!moving && E.wasMoving && E.giv.length >= 20) {                       // a gesture ended: decide the level for the next one
      const g = E.giv.slice().sort((x, y) => x - y), med = g[g.length >> 1];
      if (E.mode === 'balanced') { if (med > 22) E.lvl = Math.min(2, E.lvl + 1); else if (med < 17.5) E.lvl = Math.max(0, E.lvl - 1); } }
    if (E.mode === 'performance' && moving && iv > 0 && iv < 250) { if (iv > 21) { E.q = Math.max(.55, E.q - .05); E.ok = 0; } else if (iv < 17.8 && ++E.ok > 40) { E.q = Math.min(1, E.q + .05); E.ok = 0; } }
    const perf = E.mode === 'performance', base = Math.min(fullApp ? 1 : 1.5, full * .75), pq = E.q >= .75 ? base + (full - base) * (E.q - .75) / .25 : base * E.q / .75;
    const scale = E.mode === 'high' ? 1 : perf ? 0 : [1, .9, .8][E.lvl];  // owner 2 Dec: Balanced only trims resolution (floor 80 %), never city lights or detail
    const dpr = E.dpr = !moving ? full : perf ? Math.max(.5, Math.min(full, Math.round(pq * 4) / 4)) : Math.max(1, Math.ceil(full * scale * 8 - 1e-6) / 8);  // 1/8 steps, rounded up: never below the 80 % floor
    E.extras = !moving || E.mode !== 'performance';   // detail effect + city glow while moving
    return dpr;
  };
  // perf (1 Dec 2026): one array reused every frame
  E.draw = (ctx, W, H, cx, cy, R, lon0, lat0, sp, moving = false) => {
    if (!E.ready || !(W > 0) || !(H > 0) || !(R > 0)) return false;  // page not measured yet: use the 2D globe this frame
    // Keep overlay text/markers sharp; only the satellite buffer is lighter during interaction.
    /* Quality modes (2 Dec 2026, owner: no blur while touching the globe). ?gq=high | balanced | performance, remembered on this device.
       high:        full resolution, detail effect and city glow at all times.
       balanced:    (default) the same, unless the previous gesture averaged under 45 fps; then, one step per gesture, first the detail
                    effect and city glow are paused while moving, then resolution goes to 90 %, then 80 % (the floor). Never changes mid-gesture;
                    a fast gesture earns a step back. Full quality returns with a short crossfade, so there is no visible sharpening.
       performance: the earlier behaviour: 75 % while moving (max 1.5x, 1x in the Globe app), adapting down to 55 %, extras paused. */
    const t0 = performance.now(), iv = t0 - (E.lt || t0); E.lt = t0; const full = E.soft ? 1 : Math.min(3, devicePixelRatio || 1), dpr = E.quality(moving, iv); E.night8(R, full);  // only starts a download; the upload itself waits for quiet frames
    // back to full after a reduced gesture: keep the last reduced frame and fade it out (no visible sharpening)
    if (!moving && E.wasMoving && E.prevDpr && E.prevDpr < dpr - .01 && cv.width > 0) { const sc = E.snapCv || (E.snapCv = document.createElement('canvas')); if (sc.width !== cv.width || sc.height !== cv.height) { sc.width = cv.width; sc.height = cv.height; }
      const g2 = sc.getContext('2d'); g2.clearRect(0, 0, sc.width, sc.height); g2.drawImage(cv, 0, 0); E.snapT = t0; E.snapCam = E.detail.cam; }
    E.wasMoving = moving; E.prevDpr = dpr; E.extrasPrev = E.extras;
    const w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (E.detail.swapNow) { const sw = E.detail.swapNow; E.detail.swapNow = null;
      if (cv.width > 0 && cv.height > 0) { const sc = E.snapCv || (E.snapCv = document.createElement('canvas')); if (sc.width !== cv.width || sc.height !== cv.height) { sc.width = cv.width; sc.height = cv.height; }
        const g = sc.getContext('2d'); g.clearRect(0, 0, sc.width, sc.height); g.drawImage(cv, 0, 0); if (sw()) { E.snapT = performance.now(); E.snapCam = E.detail.cam; } } else sw(); }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.res, w, h); gl.uniform3f(u.g, cx, cy, R); gl.uniform2f(u.rot, lon0 * Math.PI / 180, lat0 * Math.PI / 180); gl.uniform1f(u.dpr, dpr); gl.uniform1f(u.nf, window.__homeGlobe ? .5 : .22);
    gl.uniform3f(u.sun, sp.lo, Math.cos(sp.la), Math.sin(sp.la));
    pump(moving, phone ? 3 : 5); plan(W, H, R, lon0, lat0, moving); if (!fullApp || !moving) tick(); const D2 = E.detail; const now = performance.now(); if (D2.bb) D2.fade = Math.min(1, D2.fade + Math.min(.5, (now - (D2.tf || now)) / 300)); D2.tf = now;  /* glow hand-over: one smooth fade, never reset by new tiles during a zoom (owner 21 Nov 2026: zoom flickered) */ D2.gk = (D2.gk || 0) + (((D2.bb && D2.fade >= 1) ? 1 : 0) - (D2.gk || 0)) * Math.min(1, (now - (D2.tg || now)) / 600); D2.tg = now;  // ~0.3 s fade-in, whatever the frame rate
    const k = D2.bb ? D2.want * D2.fade : 0, r = Math.PI / 180, b = D2.bb || [0, 0, 1, 1];
    gl.uniform1f(u.fx, E.extras ? 1 : 0); gl.uniform1f(u.dk, k); gl.uniform1f(u.zw, D2.want || 0); { const H = HOT.fill(0), src = window.__hotPts || []; for (let i = 0; i < Math.min(24, src.length); i++) { H[i * 3] = src[i][0] * Math.PI / 180; H[i * 3 + 1] = src[i][1] * Math.PI / 180; H[i * 3 + 2] = src[i][2]; } gl.uniform3fv(u.hot, H); } gl.uniform1f(u.lt, document.documentElement.dataset.theme === 'light' ? 1 : 0); gl.uniform4f(u.dbb, b[0] * r, b[1] * r, b[2] * r, b[3] * r);
    for (let i = 0; i < 4; i++) { gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, dtex[i]); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[0]); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[1]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    try { E.show(true);  // no copy: the layer itself is on screen
      if (E.snapT) { const k = (performance.now() - E.snapT) / 260; if (k < 1 && E.detail.cam === E.snapCam) { ctx.save(); ctx.globalAlpha = 1 - k * k * (3 - 2 * k); ctx.drawImage(E.snapCv, 0, 0, W, H); ctx.restore(); } else E.snapT = 0; }
    } catch (e) { return false; } { const nw = performance.now(), st = Math.min(1, (nw - (E.gkT || nw)) / 220); E.gkT = nw; E.gk = E.gk ?? 1; E.gk += Math.max(-st, Math.min(st, (E.extras ? 1 : 0) - E.gk));  // city glow never pops: it fades out and back in (Performance mode only)
      if (E.gk > .01) { const k = E.gk * .3 * (1 - E.detail.want * .85 * (E.detail.gk || 0)); if (!glowGL(W, H, cx, cy, R, lon0, lat0, sp, k, dpr)) cityGlow(ctx, cx, cy, R, lon0, lat0, sp); } } if (E.fac) facGL(W, H, cx, cy, R, lon0, lat0, dpr); labels(ctx, W, H, cx, cy, R, lon0, lat0); E.ms = E.ms * .9 + (performance.now() - t0) * .1; return true;
  };
})();

/* Perf diagnostics (1 Dec 2026): optional FPS and frame-time overlay. Turn on with ?fps=1 (remembered for the tab), off with ?fps=0.
   Shows frames per second, frame time p50/p95/max over the last 2 s, time spent in the globe's own frame code, satellite-layer time,
   render density, texture tier and pending texture uploads. Costs nothing when off. */
(() => {
  let on = false; try { const q = new URLSearchParams(location.search).get('fps') ?? (parent !== window ? new URLSearchParams(parent.location.search).get('fps') : null);  // the Globe app embeds this page: ?fps=1 on the app URL works too
    if (q !== null) sessionStorage.setItem('inv-fps', q === '1' ? '1' : ''); on = sessionStorage.getItem('inv-fps') === '1'; } catch (e) {}
  if (!on) return;
  const box = document.createElement('div'); box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;font:500 11px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8e8ea;background:rgba(10,10,12,.82);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:6px 8px;pointer-events:none;white-space:pre;font-variant-numeric:tabular-nums';
  document.body.append(box);
  const ft = [], js = []; let prev = 0, shown = 0;
  const inner = frame;
  frame = t => { const s = performance.now(); if (prev) { ft.push(t - prev); if (ft.length > 120) ft.shift(); } prev = t; inner(t); js.push(performance.now() - s); if (js.length > 120) js.shift();
    if (t - shown > 250) { shown = t; const q = (a, k) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(k * b.length))]; };
      const fps = ft.length ? 1000 / (ft.reduce((x, y) => x + y, 0) / ft.length) : 0, E = window.EarthGL || {};
      box.textContent = `${fps.toFixed(0).padStart(3)} fps   frame ${q(ft, .5).toFixed(1)} / ${q(ft, .95).toFixed(1)} / ${Math.max(0, ...ft).toFixed(0)} ms\n` +
        `globe js ${q(js, .5).toFixed(1)} / ${q(js, .95).toFixed(1)} ms   satellite ${(E.ms || 0).toFixed(1)} ms\n` +
        `${E.mode || ""} · density ${(E.dpr || 0).toFixed(2)}x   tex ${E.tier || 0}K   uploads ${(E.jobs || []).length}   zoom ${Z.toFixed(2)}x\n` +
        `GPU ${E.soft ? 'SOFTWARE (hardware acceleration off) · ' : ''}${String(E.renderer || '?').slice(0, 70)}`;
      box.style.color = q(ft, .95) > 20 ? '#ffb27a' : '#e8e8ea'; } };
})();


/* Benchmark tour (2 Dec 2026): ?bench=1 (on the Globe app URL or this page). Runs the same scripted tour on any device and shows
   frame times per phase, so before/after numbers are comparable on real phones and computers: whole globe spinning (news markers),
   the United States with its companies layer (Globe app), panning zoomed in (city labels, detail tiles), a zoom into Paris (detail
   swap, high-resolution textures) and back out. Nothing runs unless ?bench=1 is in the address. */
(() => {
  let q = null; try { q = new URLSearchParams(location.search).get('bench') ?? (parent !== window ? new URLSearchParams(parent.location.search).get('bench') : null); } catch (e) {}
  if (q !== '1') return;
  const app = (() => { try { return parent !== window && parent.InvGlobeApp ? parent : null; } catch (e) { return null; } })();
  const box = document.createElement('div'); box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:12px;z-index:2147483647;font:500 11.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8e8ea;background:rgba(10,10,12,.9);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:8px 10px;white-space:pre;font-variant-numeric:tabular-nums;max-width:calc(100vw - 16px);overflow:auto';
  (app ? app.document.body : document.body).append(box);  // in the Globe app: on top of the app's panels
  const ft = []; let prev = 0, rec = false; const inner = frame;
  frame = t => { if (rec && prev) ft.push(t - prev); prev = t; inner(t); };
  const wait = ms => new Promise(r => setTimeout(r, ms)), keep = () => { lastInput = performance.now(); };
  const st = a => { const b = a.slice().sort((x, y) => x - y), k = p => b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; return { n: b.length, p50: k(.5), p95: k(.95), max: b.length ? b[b.length - 1] : 0, jank: b.filter(x => x > 33.4).length }; };
  const rows = [], fmt = (n, r) => `${n.padEnd(22)}${String(r.n).padStart(5)}${r.p50.toFixed(1).padStart(8)}${r.p95.toFixed(1).padStart(8)}${r.max.toFixed(0).padStart(7)}${String(r.jank).padStart(6)}`;
  const head = `${'phase'.padEnd(22)}${'frames'.padStart(5)}${'p50'.padStart(8)}${'p95'.padStart(8)}${'max'.padStart(7)}${'jank'.padStart(6)}`;
  const show = (msg) => { const E = window.EarthGL || {}; box.textContent = `Globe benchmark ${msg || ''}\n${head}\n${rows.join('\n')}\n` + `screen ${innerWidth}×${innerHeight} @${devicePixelRatio}x · tex ${E.tier || 0}K · ${(navigator.userAgent.match(/(iPhone|iPad|Android[^;)]*|Mac OS X|Windows NT[^;)]*|Linux)/) || [''])[0]}`; };
  const phase = async (name, ms, step) => { ft.length = 0; prev = 0; rec = true; const t0 = performance.now(); while (performance.now() - t0 < ms) { keep(); if (step) step((performance.now() - t0) / ms); await wait(50); } rec = false; rows.push(fmt(name, st(ft))); show('running…'); };
  (async () => {
    show('loading…'); for (let i = 0; i < 200 && !(window.EarthGL && EarthGL.ready); i++) await wait(100); await wait(2500);
    flyTo(10, 25, 1, 600); await wait(900);
    await phase('spin, whole globe', 5000, () => { spin = { vx: .03, vy: 0 }; });
    spin = null; flyTo(-96, 38, 3.2, 1600); await phase('fly to United States', 1800);
    if (app) { try { app.InvGlobeApp.country('United States of America'); await wait(2500); const b = app.document.querySelector('[data-colshow]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); } catch (e) {} await wait(1500); }
    await phase('pan US zoomed' + (app ? ' + cos' : ''), 6000, k => { spin = { vx: -.006, vy: .0015 * Math.cos(k * 6.28) }; }); spin = null;
    flyTo(2.35, 48.85, 5, 2200); await phase('zoom into Paris', 2400);
    await phase('Paris detail loading', 4000);
    flyTo(10, 25, 1, 2200); await phase('zoom out', 2400);
    try { const x = app && app.document.querySelector('#pbar[data-co] button'); if (x) x.click(); } catch (e) {}  // companies layer off again
    show('done (ms; jank = frames over 33 ms)');
  })();
})();

