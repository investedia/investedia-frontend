"""Refresh the globe's saved news files from Investedia's own API (owner 21 Nov 2026).

The globe loads /v1/news live; if that request fails it falls back to assets/globe/news-live.json and news-48h.json.
Those files were last written on 8 Nov, so a failed API call showed 12-day-old news. This keeps them fresh.
Safety: keeps the previous files if the API answers with fewer than 50 stories or invalid data. No secrets needed.
"""
import json, sys, math, urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIRS = [ROOT / 'assets' / 'globe', ROOT / 'docs' / 'assets' / 'globe']
API = 'https://api.investedia.com/v1/news'
CONNECTIONS_API = 'https://api.investedia.com/v1/connections?window=48h'
TYPES = {'direct','acquisition','supply-chain','partnership','central-bank','currency','market','commodity','regulatory','named-peer'}

def fetch():
    req = urllib.request.Request(API, headers={'User-Agent': 'investedia-news-fallback'})
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.load(r)
    data = d.get('data'); stories = data if isinstance(data, list) else (data or {}).get('stories', [])
    return stories, d.get('meta') or {}

def timestamp(value):
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return dt if dt.tzinfo else None
    except (AttributeError, TypeError, ValueError):
        return None

def valid_row(c):
    try:
        o, d = c['origin'], c['dest']
        def number(x, low, high):
            return type(x) in (int,float) and math.isfinite(x) and low <= x <= high
        return (isinstance(c['id'], str) and isinstance(c['event'], str) and
                timestamp(c['published_at']) is not None and
                all(number(p['lat'],-90,90) and number(p['lon'],-180,180) for p in (o,d)) and
                isinstance(d['asset'],str) and isinstance(c['evidence']['impact'],str) and
                number(c['confidence'],.25,1) and c['type'] in TYPES)
    except (KeyError, TypeError, ValueError):
        return False

def refresh_connections(dirs=DIRS, fetch_json=None):
    if fetch_json is None:
        def fetch_json():
            request=urllib.request.Request(CONNECTIONS_API,headers={'User-Agent':'investedia-news-fallback'})
            with urllib.request.urlopen(request,timeout=60) as response:
                return json.load(response)
    try:
        data=fetch_json(); stamp=timestamp(data.get('generated_at')); rows=data.get('connections')
        if data.get('schema')!='investedia.connections.v1' or stamp is None or not isinstance(rows,list) or not rows or not all(valid_row(c) for c in rows):
            raise ValueError('Invalid or empty connections response')
        if any(timestamp(c['published_at']) < stamp - timedelta(hours=48) for c in rows):
            raise ValueError('Recent endpoint returned historical rows')
        for d in dirs:
            dest=d/'connections.json'
            if dest.exists():
                old=timestamp(json.loads(dest.read_text(encoding='utf-8')).get('generated_at'))
                if old and stamp<old: raise ValueError('Older connections response')
        text=json.dumps(data,ensure_ascii=False,separators=(',',':'))
        for d in dirs:
            dest=d/'connections.json'; tmp=dest.with_suffix('.json.tmp')
            tmp.write_text(text,encoding='utf-8');tmp.replace(dest)
        print(f'Wrote {len(rows)} connections, generated {data["generated_at"]}')
        return True
    except (OSError,ValueError,TypeError,AttributeError) as error:
        print(f'Keeping previous connections: {error}')
        return False

def main():
    stories, meta = fetch()
    if len(stories) < 50 or not all(isinstance(s, dict) and s.get('id') and s.get('published_at') for s in stories):
        print(f'API returned {len(stories)} usable stories; keeping the previous files'); return 0
    updated = meta.get('fetched_at') or datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    if isinstance(updated, (int, float)): updated = datetime.fromtimestamp(updated / (1000 if updated > 1e12 else 1), timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    for d in DIRS:
        live = d / 'news-live.json'; old = json.loads(live.read_text()) if live.exists() else {}
        out = {'schema': old.get('schema', 'investedia.globe.news/v1'), 'demo': False, 'updated_at': updated, 'tier': old.get('tier', 'broad'), 'notice': old.get('notice', ''), 'stories': stories}
        live.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
        h48 = d / 'news-48h.json'; prev = json.loads(h48.read_text()) if h48.exists() else {}
        cut = datetime.now(timezone.utc) - timedelta(hours=48); keep = {s['id']: s for s in prev.get('stories', [])}
        keep.update({s['id']: s for s in stories})
        recent = [s for s in keep.values() if datetime.fromisoformat(s['published_at'].replace('Z', '+00:00')) >= cut]
        recent.sort(key=lambda s: s['published_at'], reverse=True)
        h48.write_text(json.dumps({'schema': prev.get('schema', 'investedia.globe.news48/v1'), 'updated_at': updated, 'hours': 48, 'stories': recent}, ensure_ascii=False, separators=(',', ':')))
    print(f'Wrote {len(stories)} live stories, {len(recent)} in 48h, updated {updated}')
    return 0

if __name__ == '__main__':
    # Independently preserve the last good connection snapshot if news is unavailable.
    try:
        sys.exit(main())
    finally:
        refresh_connections()
