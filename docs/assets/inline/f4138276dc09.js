/* Homepage starfield (fixed canvas, behind the header and content) */
(function(){
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.id = 'hnStars'; c.setAttribute('aria-hidden', 'true');
  document.querySelector('.hn-hero').prepend(c);
  const x = c.getContext('2d'); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = []; for (let i = 0; i < 340; i++) stars.push([rnd(), rnd(), 0.15 + rnd() * 0.6, 0.3 + rnd() * 1.1]);
  const draw = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), R = c.getBoundingClientRect(), W = c.width = R.width * dpr, H = c.height = R.height * dpr;
    x.clearRect(0, 0, W, H); x.fillStyle = '#fff';
    for (const [px, py, a, r] of stars) { x.globalAlpha = a; x.beginPath(); x.arc(px * W, py * H, r * dpr, 0, 7); x.fill(); }
  };
  draw(); addEventListener('resize', draw);
})();
