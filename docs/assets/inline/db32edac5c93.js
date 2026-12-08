UI.routeHash({}); addEventListener('beforeinstallprompt', () => { const b = document.getElementById('install-now'); b.hidden = false; b.onclick = () => window.installApp(); });
