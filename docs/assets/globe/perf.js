/* Globe speed readout (owner 8 Dec 2026: "target 60 FPS interactions"). Loaded only when the address has ?perf=1; visitors never see it.
   Shows frames per second, the slowest 5% of frames, long tasks and (Chrome only) memory, measured on the real device while you
   pinch, drag and open articles. InvPerf.report() returns the same numbers; InvPerf.reset() starts a new reading. */
(() => {
  if (window.InvPerf) return;
  let dts = [], long = 0, last = 0, since = performance.now();
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;pointer-events:none;font:600 11px/1.35 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#fff;background:rgba(0,0,0,.72);border:1px solid rgba(255,122,26,.6);border-radius:8px;padding:6px 8px;white-space:pre';
  document.body.appendChild(box);
  try { new PerformanceObserver(l => { long += l.getEntries().length; }).observe({ type: 'longtask', buffered: false }); } catch {}
  function report() {
    const s = [...dts].sort((a, b) => a - b), n = s.length, avg = n ? s.reduce((a, b) => a + b, 0) / n : 0;
    return { fps: n ? +(1000 / avg).toFixed(1) : 0, p95_ms: n ? +s[Math.min(n - 1, Math.floor(n * .95))].toFixed(1) : 0, worst_ms: n ? +s[n - 1].toFixed(1) : 0, frames: n,
      long_tasks: long, heap_mb: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) : null, seconds: +((performance.now() - since) / 1000).toFixed(1) };
  }
  function reset() { dts = []; long = 0; since = performance.now(); }
  function tick(t) { if (last) dts.push(t - last); last = t; if (dts.length > 600) dts.shift(); requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
  setInterval(() => { const r = report(); box.textContent = `${r.fps} FPS  ·  slowest 5%: ${r.p95_ms} ms  ·  worst: ${r.worst_ms} ms\nlong tasks: ${r.long_tasks}${r.heap_mb == null ? '' : '  ·  memory: ' + r.heap_mb + ' MB'}`; }, 500);
  window.InvPerf = { report, reset };
})();
