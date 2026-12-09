// day / night: tell the globe when the theme changes so it animates with the page
(() => {
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cur = document.documentElement.dataset.theme;
  const tell = instant => hnGlobe.contentWindow?.postMessage({ type: 'inv-theme', theme: document.documentElement.dataset.theme, dur: 800, instant }, location.origin);
  hnGlobe.addEventListener('load', () => tell(true));
  new MutationObserver(() => { const t = document.documentElement.dataset.theme; if (t === cur) return; cur = t; tell(reduce()); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
