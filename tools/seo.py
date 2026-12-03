"""Generate discoverability artifacts in a collected public site or local docs build."""
import argparse
import html
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.investedia.com"
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
ARTICLE_ID = re.compile(r"[a-zA-Z0-9_-]{4,80}")
PUBLIC_PAGES = """
index about accessibility affiliate-disclosure ai-disclosure articles briefings calculator calendar companies
contact cookies copyright corrections disclaimer education editorial-policy legal legal-notice markets news
pricing privacy projects sources stocks terms
""".split()
SHELLS = """
404 admin analysis analysis-article article asset briefing call company compare converter dashboard globe
home-v2 implications lesson markets-preview movers profile screener story studio track-record watchlist
""".split()


def read(path):
    return path.read_text(encoding="utf-8-sig")


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")


def esc(value):
    return html.escape(str(value), quote=True)


def plain(value):
    return " ".join(str(value or "").split())


def excerpt(value, limit=155):
    value = plain(value)
    return value if len(value) <= limit else value[:limit - 1].rsplit(" ", 1)[0] + "…"


def absolute_http(value):
    try:
        parts = urlsplit(value or "")
        return parts.scheme in {"http", "https"} and bool(parts.hostname) and not parts.username and not parts.password
    except ValueError:
        return False


def canonical(path):
    return SITE + path


def json_ld(node):
    return json.dumps(node, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def head(page, path=None, *, title=None, description=None, schema=None, index=True):
    """Update the generated head while preserving the page's ordinary scripts and styles."""
    block, rest = page.split("</head>", 1)
    block = re.sub(r'<meta name="robots"[^>]*>\s*', "", block)
    if not index:
        block = block.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
    if path:
        url = esc(canonical(path))
        block = re.sub(r'<link rel="canonical"[^>]*>', "", block)
        block = re.sub(r'<meta property="og:url"[^>]*>', "", block)
        block += f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">\n'
    if title:
        block = re.sub(r"<title>.*?</title>", lambda m: f"<title>{esc(title)}</title>", block, count=1)
    for name, value in {
        "og:title": title, "twitter:title": title, "description": description,
        "og:description": description, "twitter:description": description,
    }.items():
        if value:
            pattern = rf'<meta (name|property)="{name}"[^>]*>'
            block = re.sub(pattern, lambda m: f'<meta {m[1]}="{name}" content="{esc(value)}">', block, count=1)
    if schema and index:
        block += f'<script type="application/ld+json">{json_ld({"@context": "https://schema.org", **schema})}</script>\n'
    return block + "</head>" + rest


def link(path, label):
    return f'<a href="{esc(path)}">{esc(label)}</a>'


def links(rows):
    return "<ul>" + "".join(f"<li>{link(path, label)}</li>" for path, label in rows) + "</ul>"


def add_content(page, content):
    return page.replace("</main>", content + "\n</main>", 1)


def directory(label, rows):
    return f'<details class="sec"><summary>{esc(label)}</summary>{links(rows)}</details>'


def content_page(template, body):
    """Use the shared site frame on content with no interactive page-specific renderer."""
    return template.split('<main class="wrap"', 1)[0] + '<main class="wrap" id="main-content" tabindex="-1">' + body + "\n</main>\n</body>\n</html>\n"


def file_url(name):
    return "/" if name == "index" else "/" + name


def sitemap(path, urls, *, index=False):
    base, item = ("sitemapindex", "sitemap") if index else ("urlset", "url")
    root = ET.Element(base, xmlns=NS)
    for url in sorted(urls):
        ET.SubElement(ET.SubElement(root, item), "loc").text = canonical(url)
    ET.indent(root)
    write(path, '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n")


def base_pages(site):
    # Source metadata and the allowlist constrain eligibility. Account templates are excluded
    # independently of the overlapping account PR, including new pages under that source folder.
    account = {p.stem for p in (ROOT / "src/pages/account").glob("*.html")}
    urls = []
    for path in sorted(site.glob("*.html")):
        name = path.stem
        if not re.fullmatch(r"[a-z0-9-]+", name):
            continue  # Search Console verification file.
        page = read(path)
        if "</head>" not in page or '<meta charset="utf-8">' not in page:
            continue
        eligible = (name in PUBLIC_PAGES and name not in account and name not in SHELLS
                    and 'content="noindex' not in page and 'http-equiv="refresh"' not in page)
        if eligible:
            urls.append(file_url(name))
        write(path, head(page, index=eligible))
    return urls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="Collected public site directory, or docs for local testing")
    args = parser.parse_args()
    generate(args.site.resolve())


if __name__ == "__main__":
    main()
