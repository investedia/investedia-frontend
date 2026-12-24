#!/usr/bin/env python3
"""Download the public history bundle (index and shards) safely, for live checks and audits.

Resilient to interrupted downloads: every file is fetched with bounded retries (exponential backoff), must arrive complete
(Content-Length when sent), must hash to the sha256 prefix in its own file name (the bundle names every file
`<key>-<n>-<sha256[:10]>.json`), must parse as JSON and, for the index's listed files, must hold the row count the index states.
A file is written only after all checks pass (temporary file, then rename). Nothing partial is ever left behind or returned.
Failures are collected and reported; the exit code is 2 if any file failed, so a caller never treats a short list as complete.

usage: fetch_history_shards.py BASE_URL OUT_DIR [--parts articles,seo,search,explorer,find,library] [--retries 4] [--workers 4]
       BASE_URL e.g. https://www.investedia.com (the bundle is read from BASE_URL/assets/history/)"""
import argparse, concurrent.futures as cf, hashlib, json, pathlib, re, sys, time, urllib.error, urllib.request

NAME = re.compile(r"-([0-9a-f]{10})\.json$")
UA = {"User-Agent": "Mozilla/5.0 (investedia history audit)"}


class FetchError(Exception):
    pass


def fetch(url, retries=4, timeout=60, backoff=1.5, sleep=time.sleep, opener=urllib.request.urlopen, check=None):
    """Bytes of `url`, complete (Content-Length honoured) and accepted by `check(body)` if given. Retries network errors, 5xx, 429,
    truncated bodies and bodies `check` rejects (a chunked download cut short has no Content-Length, only a wrong hash); not 4xx."""
    last = None
    for attempt in range(retries + 1):
        try:
            with opener(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                body, want = r.read(), r.headers.get("Content-Length")
            if want is not None and len(body) != int(want):
                raise FetchError(f"short body {len(body)} of {want} bytes")
            if check: check(body)
            return body
        except urllib.error.HTTPError as e:
            last = e
            if e.code < 500 and e.code != 429: raise FetchError(f"HTTP {e.code} for {url}")
        except (urllib.error.URLError, OSError, FetchError, ValueError) as e:  # IncompleteRead is an OSError subclass via http.client
            last = e
        except Exception as e:                                                  # http.client.IncompleteRead and friends
            last = e
        if attempt < retries: sleep(backoff * (2 ** attempt))
    raise FetchError(f"gave up on {url} after {retries + 1} tries: {last}")


def verified(name, body, rows=None):
    """Raise FetchError unless `body` is the file `name` says it is."""
    m = NAME.search(name)
    if m and hashlib.sha256(body).hexdigest()[:10] != m.group(1): raise FetchError(f"{name}: sha256 prefix does not match the file name")
    try: data = json.loads(body)
    except ValueError as e: raise FetchError(f"{name}: not valid JSON ({e})")
    if rows is not None:
        got = len(data["rows"]) if isinstance(data, dict) and "rows" in data else None
        if got != rows: raise FetchError(f"{name}: {got} rows, the index says {rows}")
    return data


def download(base, out, parts=("articles",), retries=4, workers=4, sleep=time.sleep, opener=urllib.request.urlopen):
    base, out = base.rstrip("/") + "/assets/history/", pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    idx_body = fetch(base + "index.json", retries, sleep=sleep, opener=opener, check=lambda b: verified("index.json", b))
    index = json.loads(idx_body)
    (out / "index.json").write_bytes(idx_body)
    jobs = [(e["file"], e.get("rows")) for p in parts for e in index.get(p, []) if isinstance(e, dict) and "file" in e]
    ok, failed = [], {}

    def one(job):
        name, rows = job
        body = fetch(base + name, retries, sleep=sleep, opener=opener, check=lambda b: verified(name, b, rows))
        dest = out / name; dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(".part"); tmp.write_bytes(body); tmp.replace(dest)
        return name

    with cf.ThreadPoolExecutor(workers) as ex:
        futs = {ex.submit(one, j): j[0] for j in jobs}
        for f in cf.as_completed(futs):
            try: ok.append(f.result())
            except Exception as e: failed[futs[f]] = str(e)
    return {"base": base, "expected": len(jobs), "ok": len(ok), "failed": failed}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base"); ap.add_argument("out")
    ap.add_argument("--parts", default="articles"); ap.add_argument("--retries", type=int, default=4); ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    res = download(a.base, a.out, tuple(p for p in a.parts.split(",") if p), a.retries, a.workers)
    print(json.dumps(res, ensure_ascii=False))
    sys.exit(0 if not res["failed"] and res["ok"] == res["expected"] else 2)


if __name__ == "__main__":
    main()
