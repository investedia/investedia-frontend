"""Write sharded sitemaps with last-modified dates taken from the content's own data.

Rules (sitemaps.org and Google's documentation):
- at most 50,000 URLs and 50 MB (uncompressed) per file; we stop at 45,000 to keep headroom;
- <lastmod> is the W3C date of the page's last significant change. It comes from the data a page
  is built from (article timestamps, release-ledger approval dates, dataset "as of" dates,
  "Last updated" dates on policy pages). A URL without a real timestamp gets no <lastmod>:
  the build time is never used as a substitute;
- the index lists each child sitemap with the newest <lastmod> of its URLs.
"""
from datetime import date, datetime, timedelta, timezone
import re
from xml.etree import ElementTree as ET

from tools import seo

MAX_URLS = 45000
MAX_BYTES = 50 * 1024 * 1024
CHUNK = 10000  # existing child sizes for non-article sections (keeps their file names stable)
MONTH = re.compile(r"\d{4}-\d{2}")
W3C = re.compile(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?")
# A data timestamp may run a few minutes ahead of the build clock; anything later is rejected.
CLOCK_SKEW = timedelta(minutes=15)


def _parse(value):
    """Return (aware datetime, has_time) for a date or ISO timestamp string, else None."""
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)), True
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=timezone.utc), False
    if not isinstance(value, str):
        return None
    text = value.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        try:
            return datetime.fromisoformat(text).replace(tzinfo=timezone.utc), False
        except ValueError:
            return None
    # Accept the repository's timestamp forms: 2026-11-02T06:13Z, 2026-12-05T15:19:49Z, offsets.
    match = re.fullmatch(r"(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})", text)
    if not match:
        return None
    day, minutes, seconds, zone = match.groups()
    try:
        parsed = datetime.fromisoformat(f"{day}T{minutes}{seconds or ':00'}{'+00:00' if zone == 'Z' else zone}")
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc), True


def w3c(value, now=None):
    """Normalise a data timestamp to a W3C Datetime string, or None if invalid or in the future."""
    parsed = _parse(value)
    if not parsed:
        return None
    moment, has_time = parsed
    now = now or datetime.now(timezone.utc)
    if moment > now + CLOCK_SKEW or moment.year < 1990:
        return None
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ") if has_time else moment.strftime("%Y-%m-%d")


def latest(*values, now=None):
    """Newest valid W3C value among the arguments (None if there is none)."""
    best = None
    for value in values:
        text = w3c(value, now)
        if text and (best is None or _parse(text)[0] > _parse(best)[0]):
            best = text
    return best


def shard_names(section, urls, months=None):
    """[(file name, urls)] for one section. Articles are split by publication month."""
    if section == "articles" and months is not None:
        by_month = {}
        for url in urls:
            month = months.get(url)
            if not MONTH.fullmatch(month or ""):
                raise ValueError(f"Article URL without a publication month: {url}")
            by_month.setdefault(month, []).append(url)
        result = []
        for month in sorted(by_month, reverse=True):
            rows = sorted(by_month[month])
            for number, at in enumerate(range(0, len(rows), MAX_URLS), 1):
                suffix = "" if number == 1 else f"-{number}"
                result.append((f"sitemap-articles-{month}{suffix}.xml", rows[at:at + MAX_URLS]))
        return result
    result = []
    for number, at in enumerate(range(0, len(urls), CHUNK), 1):  # an empty section gets no file
        suffix = "" if len(urls) <= CHUNK else f"-{number}"
        result.append((f"sitemap-{section}{suffix}.xml", urls[at:at + CHUNK]))
    return result


def render(rows, *, index=False):
    """XML text for [(absolute URL, lastmod or None)]."""
    base, item = ("sitemapindex", "sitemap") if index else ("urlset", "url")
    root = ET.Element(base, xmlns=seo.NS)
    for url, modified in rows:
        node = ET.SubElement(root, item)
        ET.SubElement(node, "loc").text = url
        if modified:
            ET.SubElement(node, "lastmod").text = modified
    ET.indent(root)
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n"


def write(site, sections, lastmod, months=None):
    """Write every child sitemap and the index. Returns [{file, section, urls, lastmod, dated, bytes}]."""
    seen, shards = set(), []
    for old in site.glob("sitemap-*.xml"):
        old.unlink()  # shard names follow the data (months); never leave a stale child behind
    for section, urls in sections.items():
        for name, chunk in shard_names(section, list(urls), months):
            rows = []
            for path in sorted(chunk):
                if path in seen:
                    raise ValueError(f"URL listed in more than one sitemap: {path}")
                seen.add(path)
                rows.append((seo.canonical(path), lastmod.get(path)))
            if len(rows) > MAX_URLS:
                raise ValueError(f"{name} has {len(rows)} URLs (limit {MAX_URLS})")
            text = render(rows)
            size = len(text.encode("utf-8"))
            if size > MAX_BYTES:
                raise ValueError(f"{name} is {size} bytes (limit {MAX_BYTES})")
            seo.write(site / name, text)
            dated = [modified for _, modified in rows if modified]
            shards.append({"file": name, "section": section, "urls": len(rows), "dated": len(dated),
                           "lastmod": latest(*dated), "bytes": size})
    seo.write(site / "sitemap.xml", render([(seo.canonical("/" + s["file"]), s["lastmod"]) for s in shards], index=True))
    return shards
