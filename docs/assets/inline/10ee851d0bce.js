(async () => {
  if (window.UI && UI.newsNav) UI.newsNav('track');
  const U = window.CallsUI, q = new URLSearchParams(location.search), root = document.getElementById('cd');
  const { calls } = await U.load(), c = calls.find(x => x.id === q.get('id') && x.sym === q.get('sym'));
  root.innerHTML = c ? U.detail(c) : '<p class="muted">This call is not in the ledger.</p>';
})();
