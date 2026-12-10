"""Build the static site: wraps each page in src/pages/ with the shared <head> and scripts.
Run:  python3 build.py   (outputs the .html files at the project root)"""
import subprocess, sys
import datetime as dt
import json, pathlib, re, html
from tools import legal_check

ROOT = pathlib.Path(__file__).parent
def _splash():
    """Owner 2 Dec 2026: logo loading screen, inlined so it is on the first frame (assets/loading/splash.css + splash.js)."""
    d = ROOT / "assets" / "loading"
    return "<style>" + (d / "splash.css").read_text(encoding="utf-8").strip() + "</style><script>" + (d / "splash.js").read_text(encoding="utf-8").strip() + "</script>"

SPLASH = _splash()

def _redirect_map():
    """Same-site redirects from _redirects (301/302/307/308, exact paths), each followed to its final address. nav.js points
    links straight there (one request instead of two or three); the speculation rules never prefetch a redirect.
    _redirects stays the single source: change a line there and the next build follows it."""
    rules = {}
    f = ROOT / "_redirects"
    for line in (f.read_text(encoding="utf-8").splitlines() if f.exists() else []):
        parts = line.split("#")[0].split()
        if len(parts) >= 2 and parts[0].startswith("/") and "*" not in parts[0] and ":" not in parts[0] and parts[1].startswith("/"):
            code = parts[2] if len(parts) > 2 else "301"
            if code in ("301", "302", "307", "308"): rules[parts[0]] = parts[1]
    out = {}
    for src in rules:
        dest, seen = rules[src], {src}
        while dest.split("?")[0] in rules and dest.split("?")[0] not in seen and len(seen) < 6:
            seen.add(dest.split("?")[0]); nxt = rules[dest.split("?")[0]]
            q = dest.split("?", 1)[1] if "?" in dest else ""
            dest = nxt + (("&" if "?" in nxt else "?") + q if q else "")
        out[src] = dest
    return out

REDIRECTS = _redirect_map()

def _nav_head():
    """Navigation layer (8 Dec 2026): Chromium's speculation rules prefetch a page's HTML just before it is opened. HTML only: no
    prerendering, no images or data, never the admin/studio/profile pages, never another site.
    Added from a script so it can be limited: only with a mouse (fires after a ~200 ms hover, "moderate") on a connection the browser
    rates as fast (effectiveType 4g), never with Data Saver. Not on touch screens: there it could only start ~100 ms before the tap,
    and on a busy page over a slow connection the low-priority prefetch was starved by the page's own downloads and the tap then
    waited for it (Home -> News on slow 4G: 1.8 s -> 3.9 s in the targeted test). Phones get speed from the header shell, deferred
    scripts and the back/forward cache instead, and spend no data on pages they do not open. Chromium also turns prefetch off in
    Battery Saver and when the "Preload pages" setting is off."""
    rules = {"prefetch": [{"source": "document", "eagerness": "__E__", "where": {"and": [
        {"href_matches": "/*"},
        {"not": {"href_matches": ["/api/*", "/admin*", "/studio*", "/profile*", "/*.json", "/*.js", "/*.css", "/*.png", "/*.jpg", "/*.webp", "/*.svg", "/*.pdf", "/*\\?*logout*"]
                 + sorted({k for k in REDIRECTS} | {k + "?*" for k in REDIRECTS})}},
        {"not": {"selector_matches": "[data-no-prefetch], [download], [target=_blank]"}}]}}]}
    js = ("window.__invRedir=" + json.dumps(REDIRECTS, separators=(",", ":")) + ";"
          "(function(){try{var c=navigator.connection||{};if(c.saveData||(c.effectiveType&&c.effectiveType!=='4g')||!matchMedia('(hover:hover) and (pointer:fine)').matches||!HTMLScriptElement.supports||!HTMLScriptElement.supports('speculationrules'))return;"
          "var s=document.createElement('script');s.type='speculationrules';s.textContent=" + json.dumps(json.dumps(rules, separators=(",", ":"))) + ".replace('__E__','moderate');"
          "document.head.appendChild(s)}catch(e){}})()")
    return "<script>" + js + "</script>"

NAV_HEAD = _nav_head()

def _shell():
    """Persistent header shell (8 Dec 2026): the header's first row as static HTML, painted before the page scripts.
    ui.js prepends the real header (same classes, same place) and assets/nav/nav.css hides this copy in the same frame.
    Not interactive, hidden from assistive technology; the real header carries the links and the state."""
    wl = "".join(f'<span class="wl" style="--k:{k}">{c}</span>' for k, c in enumerate("Invested")) + '<span class="wl wi" style="--k:8">ı</span><span class="wl" style="--k:9">a</span>'
    brand = ('<a class="brand notranslate" translate="no" tabindex="-1"><b class="wm">' + wl + '</b><span class="bdot"><i></i></span>'
             '<svg class="bmk" viewBox="100 280 860 460"><polyline points="138,688 343,540 505,644 735,414" pathLength="1"/></svg></a>')
    items = [("Globe", "a"), ("News", "a"), ("Explore", "b"), ("Learn", "a"), ("Pricing", "a"), ("More", "b")]
    nav = "".join(f'<li><span class="nav-link">{t}</span></li>' for t, _ in items)
    burger = '<span class="icon-btn menu-toggle"><span class="burger"><i></i><i></i><i></i></span></span>'
    return ('<header class="hdr hdr-ssr" aria-hidden="true" inert><div class="wrap">' + brand + '<ul class="nav">' + nav + '</ul>'
            '<div class="hdr-tools">' + burger + '</div></div></header>')

SHELL = _shell()

HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<script>try{{var t=localStorage.getItem('inv-theme');if(t)document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):t}}catch(e){{}}</script><style>html{{background:#0a0a0b}}html[data-theme=light]{{background:#fff}}</style>{splash}{navhead}
<script src="assets/fetch-share.js?v={ver}"></script>
<link rel="stylesheet" href="assets/consent.css?v={ver}">
<script src="assets/consent.js?v={ver}"></script>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta name="theme-color" content="#0A0A0B">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Investedia">
<meta property="og:url" content="https://www.investedia.com/{page}">
<link rel="canonical" href="https://www.investedia.com/{page}">
<meta property="og:image" content="https://www.investedia.com/assets/og-default.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Investedia: invest with clarity, see the world move">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{desc}">
<meta name="twitter:image" content="https://www.investedia.com/assets/og-default.png">
<script type="application/ld+json">{{"@context":"https://schema.org","@graph":[{{"@type":"Organization","@id":"https://www.investedia.com/#org","name":"Investedia","url":"https://www.investedia.com/","logo":"https://www.investedia.com/assets/app/icon-512.png","sameAs":["https://www.linkedin.com/company/investedia/","https://x.com/investedia","https://www.youtube.com/@investedia","https://www.instagram.com/investedia/"]}},{{"@type":"WebSite","@id":"https://www.investedia.com/#site","name":"Investedia","alternateName":"Investedia.com","url":"https://www.investedia.com/","publisher":{{"@id":"https://www.investedia.com/#org"}}}}]}}</script>
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/app.css?v={ver}">
<link rel="stylesheet" href="assets/skin.css?v={ver}">
<link rel="stylesheet" href="assets/header-v2.css?v={ver}">
<link rel="stylesheet" href="assets/loading/loading.css?v={ver}">
<link rel="stylesheet" href="assets/nav/nav.css?v={ver}">
<script src="assets/nav/nav.js?v={ver}" defer></script>
<script src="assets/loading/loading.js?v={ver}" defer></script>
<link rel="apple-touch-icon" href="assets/app/apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Investedia">
<link rel="apple-touch-startup-image" media="screen and (device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1320x2868.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1290x2796.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1206x2622.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1179x2556.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1284x2778.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1170x2532.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1125x2436.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="assets/app/splash-1242x2688.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="assets/app/splash-828x1792.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="assets/app/splash-750x1334.png">
<link rel="apple-touch-startup-image" media="screen and (device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="assets/app/splash-640x1136.png">
</head>
<body data-page="{key}">
<a class="skip-link" href="#main-content">Skip to main content</a>
{shell}
<script src="assets/quotes.js"></script>
<script src="assets/news.js"></script>
<script src="assets/mock.js?v={ver}"></script>
<link rel="stylesheet" href="assets/news-menu.css?v={ver}">
<script src="assets/runtime-config.js?v={ver}"></script>
<script src="assets/live-config.js?v={ver}"></script>
<script src="assets/live-data.js?v={ver}" defer></script>
<script src="assets/news-source.js?v={ver}"></script>
<script src="assets/prefs.js?v={ver}"></script>
<script src="assets/peek.js?v={ver}"></script>
<script src="assets/sectors.js?v={ver}"></script>
<script src="assets/news-menu.js?v={ver}"></script>
<script src="assets/locale.js?v={ver}"></script>
<script src="assets/ui.js?v={ver}"></script>
<script src="assets/push-alerts.js?v={ver}" defer></script>
<script src="assets/news-alerts.js?v={ver}" defer></script>
{extra}<main class="wrap" id="main-content" tabindex="-1">
"""
TAIL = "</main>\n</body>\n</html>\n"

def page_sources(root=None):
    """Find grouped or flat sources, preserving their existing flat public URLs."""
    root = ROOT if root is None else root
    pages = sorted((p for p in (root / "src" / "pages").rglob("*.html")
                    if re.fullmatch(r"[a-z0-9-]+\.html", p.name)), key=lambda p: p.name)
    seen = set()
    for page in pages:
        if page.name in seen:
            raise ValueError(f"Duplicate page output: {page.name}")
        seen.add(page.name)
    return pages

def publish_assets(root=None, *, update=False):
    """Check committed UI copies before writing; updates require an explicit opt-in."""
    import shutil
    root = ROOT if root is None else root
    assets = root / "assets"
    sources = sorted(p for folder, suffix in (("css", "css"), ("js", "js"))
                     for p in (assets / folder).glob(f"*.{suffix}") if p.is_file())
    for source in sources:
        if source.name in {"quotes.js", "news.js", "data.js"}:
            raise ValueError(f"Robot data must stay outside UI source folders: {source.name}")
    mismatches = [source.name for source in sources
                  if (assets / source.name).exists()
                  and (assets / source.name).read_bytes() != source.read_bytes()]
    if mismatches and not update:
        raise ValueError("UI source/output mismatch: " + ", ".join(mismatches)
                         + ". Review both copies, preserve any flat edits in assets/css or assets/js, "
                         "then run python build.py --publish-assets to publish deliberately.")
    for source in sources:
        target = assets / source.name
        if not target.exists() or target.read_bytes() != source.read_bytes():
            shutil.copy2(source, target)

def build(release=False, publish=False, *, incremental=False, mirror=True, as_of=None):
    from scripts.runtime_config import build_config
    build_config()
    if release and legal_check.main():
        raise SystemExit(1)
    values = legal_check.config()
    pages = page_sources()
    publish_assets(update=publish)
    from tools import news_library_index
    from tools.search.build_index import build as build_search
    news_library_index.write(mirror=mirror, incremental=incremental)
    build_search(incremental=incremental)
    ver = code_version(pages)
    for p in pages:
        first, body = p.read_text().split("\n", 1)
        meta = json.loads(first)
        body = legal_check.render(body, values)
        mailbox_key = 'privacy_email' if p.stem in {'privacy','cookies'} else 'contact_email'
        if values.get(mailbox_key):
            mailbox = legal_check.html.escape(str(values[mailbox_key]), quote=True)
            body = body.replace('mailto:info@investedia.com', 'mailto:'+mailbox).replace('>info@investedia.com<','>'+mailbox+'<')
        if values.get('last_review_date'):
            date = legal_check.html.escape(str(values['last_review_date']), quote=True)
            body = re.sub(r'<time datetime="2026-10-22">22 October 2026</time>', '<time datetime="'+date+'">'+date+'</time>', body)
        extra = "".join(f'<script src="{s}?v={ver}"></script>\n' for s in meta.get("scripts", []))
        html = HEAD.format(splash=SPLASH, navhead=NAV_HEAD, shell=SHELL, title=meta["title"], desc=meta["desc"], key=meta["key"], extra=extra, ver=ver, page=("" if p.name == "index.html" else p.name[:-5])) + body.rstrip() + "\n" + TAIL
        if meta.get("noindex"):  # owner 29 Nov 2026: demo / frozen pages stay reachable but are not indexed
            html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
        if meta.get("redirect"):
            target = meta["redirect"]
            if not (re.fullmatch(r"[a-z0-9-]+\.html", target) or re.fullmatch(r"/globe(\?mode=[a-z]+)?", target)) or target == p.name:
                raise ValueError(f"Invalid redirect: {p.name} -> {target}")
            html = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
                    '<meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<meta name="robots" content="noindex"><title>Page moved — Investedia</title>'
                    f'<link rel="canonical" href="https://www.investedia.com/{target[:-5] if target.endswith(".html") else target.lstrip("/")}">'
                    f'<meta http-equiv="refresh" content="0;url={target}"></head><body><main>'
                    f'<p>This page has moved. <a href="{target}">Continue to { {"index.html": "Home", "companies.html": "Companies", "markets.html": "Markets", "calculator.html": "Calculators", "news.html": "News"}.get(target, "the Globe") }</a>.</p>'
                    f'<script>location.replace({json.dumps(target)})</script></main></body></html>')
        # pages whose own scripts redraw visible content would jump if they painted first; they keep blocking scripts
        # pages that keep their blocking scripts: show the header shell at once but hold the main area until those scripts
        # have filled it (nav.js clears the hold), so it appears complete as before instead of being drawn half-built
        (ROOT / p.name).write_text(asset_versions(html.replace('<body data-page=', '<body data-nav-hold data-page=', 1) if p.name in NO_DEFER_PAGES else defer_body_scripts(html)))
    # Owner details are no longer shipped to every page as a script (they appear only on the legal pages that need them).
    security = legal_check.render((ROOT/'src/security.txt').read_text(), values, styled=False)
    if values.get('security_email'): security = security.replace('mailto:info@investedia.com', 'mailto:'+str(values['security_email']))
    (ROOT / '.well-known/security.txt').write_text(security)
    write_companies()
    clean_inline()
    asset_news = [sys.executable, str(ROOT / 'tools' / 'build-asset-news.py')]
    if as_of is not None:
        asset_news.extend(['--as-of', as_of.isoformat()])
    try: subprocess.run(asset_news, check=False)
    except Exception: pass
    write_sw(pages)
    print(f"Built {len(pages)} pages: " + ", ".join(p.name for p in pages))
    if mirror:
        mirror_docs()
        from scripts.runtime_config import write_build_config
        write_build_config(ROOT)

def write_companies():
    """Clean company addresses on a static host: /companies and /companies/<slug> are copies of companies.html and company.html
    with <base href="/"> so their relative links resolve from the site root. Data: data/companies.json (tools/gen-companies.py)."""
    src = ROOT / "data" / "companies.json"
    if not src.exists() or not (ROOT / "company.html").exists(): return
    out = ROOT / "companies"; out.mkdir(exist_ok=True)
    base = lambda h, url: h.replace("<head>", '<head>\n<base href="/">', 1).replace('<meta property="og:url" content="https://www.investedia.com/company">', f'<meta property="og:url" content="https://www.investedia.com/{url}">').replace('<link rel="canonical" href="https://www.investedia.com/company">', f'<link rel="canonical" href="https://www.investedia.com/{url}">').replace('<link rel="canonical" href="https://www.investedia.com/companies">', f'<link rel="canonical" href="https://www.investedia.com/{url}">')
    (out / "index.html").write_text(base((ROOT / "companies.html").read_text(), "companies"))
    page, keep = (ROOT / "company.html").read_text(), {"index.html"}
    for c in json.loads(src.read_text())["companies"]:
        name = c["slug"] + ".html"; keep.add(name)
        (out / name).write_text(base(page, "companies/" + c["slug"]).replace("<title>Company · Investedia</title>", f"<title>{html.escape(c['name'])}: company profile · Investedia</title>", 1))
    for f in out.glob("*.html"):
        if f.name not in keep: f.unlink()

# ---- Step 2 of the navigation work (owner go, 8 Dec 2026): page scripts no longer block the first paint ----
_INLINE_DIR = ROOT / "assets" / "inline"
# Measured 8 Dec 2026 (layout shift before vs after, desktop + phone): these pages redraw content with their scripts, so
# painting before the scripts made the content jump. They keep the old loading until their scripts render in place.
NO_DEFER_PAGES = {"education.html", "analysis.html", "stocks.html", "dashboard.html", "studio.html", "analysis-article.html", "calculator.html", "watchlist.html", "profile.html"}
_INLINE_KEEP = set()
_SCRIPT_RE = re.compile(r'<script\b([^>]*)>([\s\S]*?)</script>', re.I)
def defer_body_scripts(html):
    """Every classic script in <body> runs after the page is parsed, in the same order as before ("defer"), so the browser
    paints the HTML (header shell, page text, skeletons) first. Scripts with a src get the defer attribute; inline scripts
    move into a content-named file assets/inline/<hash>.js loaded with defer, which keeps them in their exact place in the
    order. Untouched: <head> (theme, consent, splash run first), modules and data blocks, async/defer scripts, anything
    marked data-no-defer, and code that depends on running mid-parse (document.write, document.currentScript)."""
    import hashlib
    i = html.find("<body")
    if i < 0 or 'http-equiv="refresh"' in html: return html   # "page moved" stubs redirect at once, inline
    head, body = html[:i], html[i:]
    def fix(m):
        attrs, code = m.group(1), m.group(2)
        t = re.search(r'\btype\s*=\s*["\']?([^"\'\s>]+)', attrs, re.I)
        if t and t.group(1).lower() not in ("text/javascript", "application/javascript"): return m.group(0)
        if re.search(r'\b(async|defer|data-no-defer)\b', attrs, re.I): return m.group(0)
        if re.search(r'\bsrc\s*=', attrs, re.I):
            return "<script" + attrs.rstrip() + " defer>" + code + "</script>"
        if not code.strip() or "document.write" in code or "document.currentScript" in code: return m.group(0)
        h = hashlib.sha1(code.encode("utf-8")).hexdigest()[:12]
        _INLINE_DIR.mkdir(parents=True, exist_ok=True)
        f = _INLINE_DIR / (h + ".js")
        if h not in _INLINE_KEEP and not f.exists(): f.write_text(code.strip() + "\n", encoding="utf-8")
        _INLINE_KEEP.add(h)
        return f'<script src="assets/inline/{h}.js" defer></script>'
    return head + _SCRIPT_RE.sub(fix, body)

def clean_inline():
    """Remove inline-script files no page uses any more (only after a full build)."""
    if _INLINE_DIR.is_dir() and _INLINE_KEEP:
        for f in _INLINE_DIR.glob("*.js"):
            if f.stem not in _INLINE_KEEP: f.unlink()

_ASSET_V = {}
def asset_versions(html):
    """Per-file cache versions (owner 2 Dec 2026): each assets/... reference gets the short hash of THAT file, so a page's
    HTML changes only when a script or stylesheet it loads changes. Before, one global hash of all code was stamped on every
    page, and any code change rewrote ~1,870 generated files. Returning visitors are unaffected: changed files still get a new
    ?v=, and the deploy gives sw.js a new VERSION on every release."""
    import hashlib
    def ver(m):
        rel = m.group(2).split('assets/', 1)[1]
        f = ROOT / 'assets' / rel
        if rel not in _ASSET_V:
            _ASSET_V[rel] = hashlib.sha1(f.read_bytes()).hexdigest()[:10] if f.is_file() else None
        v = _ASSET_V[rel]
        return m.group(0) if v is None else f"{m.group(1)}{m.group(2)}?v={v}"
    return re.sub(r'(["\'(=])((?:\.\./)*(?:/)?assets/[^"\'?)\s]+)\?v=[0-9a-f]{10}', ver, html)

def code_version(pages):
    """Short hash of the site's code and pages (not the price/news data), used to bust phone caches."""
    import hashlib
    h = hashlib.sha1()
    data = {"quotes.js", "news.js", "intraday.json", "data.js"}
    for f in sorted([f for f in (ROOT / "assets").glob("*.*") if f.name not in data and " " not in f.name and f.name != "legal-owner.js"] + list(pages) + [ROOT / "src" / "sw.js", ROOT/"legal-config.json", ROOT/"tools/legal-fields.json", ROOT/"build.py"]):
        h.update(f.read_bytes())
    return h.hexdigest()[:10]

def write_sw(pages):
    """Offline support for the home-screen app. The version changes whenever the site's code changes."""
    tpl = (ROOT / "src" / "sw.js").read_text()
    (ROOT / "sw.js").write_text(tpl.replace("__VERSION__", code_version(pages)))

def mirror_docs():
    """GitHub Pages may publish from /docs: keep an identical copy of the site there."""
    import shutil
    docs = ROOT / "docs"
    docs.mkdir(exist_ok=True)
    pages = page_sources()
    for f in [ROOT/p.name for p in pages] + [ROOT / n for n in ("CNAME", ".nojekyll", "sitemap.xml", "robots.txt", "manifest.webmanifest", "sw.js", "_redirects", "_headers")]:
        if f.exists(): shutil.copy2(f, docs / f.name)
    def ignore_copies(directory, names):
        source_only = {"css", "js", "ASSET-OUTPUT.md"} if pathlib.Path(directory).resolve() == (ROOT / "assets").resolve() else set()
        # unpublished historical drafts and unlicensed studies stay out of the publish copy (owner rule: never in docs/)
        if pathlib.Path(directory).resolve() == (ROOT / "assets" / "research").resolve(): source_only = source_only | {"private"}
        return [name for name in names if name in source_only or re.search(r' \d+(?:\.|$)',name)]
    shutil.copytree(ROOT / "assets", docs / "assets", dirs_exist_ok=True, ignore=ignore_copies)
    shutil.copytree(ROOT / "data", docs / "data", dirs_exist_ok=True, ignore=ignore_copies)
    shutil.copytree(ROOT / ".well-known", docs / ".well-known", dirs_exist_ok=True, ignore=ignore_copies)
    if (ROOT / "companies").exists(): shutil.copytree(ROOT / "companies", docs / "companies", dirs_exist_ok=True, ignore=ignore_copies)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", action="store_true", help="Fail if owner facts remain unresolved")
    parser.add_argument("--publish-assets", action="store_true", help="Publish reviewed UI source edits to flat compatibility copies")
    parser.add_argument('--incremental', action='store_true', help='Reuse verified article and search datasets')
    parser.add_argument('--no-docs', action='store_true', help='Build only the root tree used by Cloudflare collection')
    parser.add_argument('--as-of', type=dt.date.fromisoformat,
                        help='Use this UTC date (YYYY-MM-DD) for time-dependent datasets')
    args = parser.parse_args()
    as_of = args.as_of or dt.datetime.now(dt.timezone.utc).date()
    build(release=args.release, publish=args.publish_assets, incremental=args.incremental,
          mirror=not args.no_docs, as_of=as_of)
    from tools import country_briefs, site_stats
    site_stats.write(mirror=not args.no_docs)
    country_briefs.write(today=as_of, mirror=not args.no_docs)
