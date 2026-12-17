"""Local-only static server with whitelisted PUBLIC runtime configuration. Never reads cloud secrets."""
import argparse,base64,json,os,sys
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qsl
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
ROOT=Path(__file__).resolve().parents[1]

def load_config(path=None):
    path=Path(path) if path else ROOT/'config.local.json'
    cfg=json.loads((ROOT/'config/site.example.json').read_text(encoding='utf-8-sig'))
    if path.exists():
        supplied=json.loads(path.read_text(encoding='utf-8-sig'))
        if set(supplied)-set(cfg): raise ValueError('Unknown configuration fields; never put secrets in frontend configuration')
        cfg.update(supplied)
    return validate_config(cfg)

def validate_config(cfg):
    """Validate an explicit public mapping without reading any local files."""
    allowed={'apiBaseUrl','dataMode','analyticsEnabled','supabase'}
    if set(cfg)-allowed:raise ValueError('Unknown public configuration fields')
    cfg=dict(cfg)
    if not isinstance(cfg.get('apiBaseUrl'),str):raise ValueError('API URL must be text')
    if type(cfg.get('analyticsEnabled')) is not bool:raise ValueError('analyticsEnabled must be boolean')
    if not isinstance(cfg.get('supabase'),dict):raise ValueError('Supabase configuration must be an object')
    api=urlsplit(cfg['apiBaseUrl'])
    local=api.hostname in {'127.0.0.1','localhost','::1'}
    if (cfg['apiBaseUrl'] or cfg['dataMode']!='static') and (api.scheme not in {'http','https'} or not api.hostname or api.username or api.password or api.query or api.fragment or (api.scheme=='http' and not local)):raise ValueError('API URL must be HTTPS, or a loopback HTTP URL, without credentials or query parameters')
    sb=cfg['supabase']
    if set(sb)-{'url','publishableKey'}:raise ValueError('Only Supabase URL and public/publishable key are allowed in frontend configuration')
    key=sb.get('publishableKey','');url=sb.get('url','')
    if not isinstance(key,str) or not isinstance(url,str):raise ValueError('Supabase public fields must be text')
    if bool(key)!=bool(url):raise ValueError('Supply both Supabase URL and publishable key, or neither')
    if url and (urlsplit(url).scheme!='https' or urlsplit(url).username or urlsplit(url).password):raise ValueError('Supabase must use HTTPS without embedded credentials')
    if key and not key.startswith('sb_publishable_'):
        try:payload=json.loads(base64.urlsafe_b64decode(key.split('.')[1]+'==='))
        except Exception:raise ValueError('Use a Supabase publishable key or legacy anon key, never a secret/service-role key')
        if payload.get('role')!='anon':raise ValueError('Only an anon/publishable key is safe in the browser')
    if cfg['dataMode'] not in {'static','shadow','worker'}:raise ValueError('Unknown data mode')
    cfg['localSnapshot']=local
    cfg['analyticsEnabled']=bool(cfg['analyticsEnabled'])
    cfg['apiBaseUrl']=cfg['apiBaseUrl'].rstrip('/')
    return cfg

def runtime_script(cfg):
    data=json.dumps(cfg,ensure_ascii=True).replace('<','\\u003c')
    return ('window.INV_CONFIG = '+data+';\n').encode()

# Fixed first-party upstream; no cookies, credentials, mutation routes, or redirects.
PROXY_UPSTREAM = 'https://api.investedia.com'
PROXY_PATHS = {'/v1/news', '/v1/connections', '/v1/prices', '/v1/calendar'}
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def proxy_target(path):
    u = urlsplit(path)
    if u.scheme or u.netloc or u.fragment or u.path not in PROXY_PATHS:
        return None
    if u.path == '/v1/connections':
        if u.query not in ('', 'window=48h'): return None
    elif u.path == '/v1/prices':
        if u.query and not all(k == 'group' and v.isascii() and v.replace('-', '').isalnum() for k,v in parse_qsl(u.query, strict_parsing=False)):
            return None
    elif u.query: return None
    return PROXY_UPSTREAM + u.path + ('?' + u.query if u.query else '')

def proxy_config(cfg, port):
    return validate_config({**{k:v for k,v in cfg.items() if k != 'localSnapshot'},
        'apiBaseUrl':f'http://127.0.0.1:{port}', 'dataMode':'worker', 'analyticsEnabled':False})

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path=urlsplit(self.path).path
        if path.startswith('/v1/') and getattr(self.server,'api_proxy',False):
            target=proxy_target(self.path)
            if not target: self.send_error(404,'Not a supported public API route');return
            try:
                request=Request(target,headers={'Accept':'application/json','User-Agent':'Investedia-local-preview'})
                response=build_opener(NoRedirect()).open(request,timeout=35)
            except HTTPError as e:self.send_error(e.code,'Upstream request failed');return
            except (OSError,ValueError,URLError):self.send_error(502,'Upstream unavailable');return
            with response:
                self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.end_headers()
                # Forward headers immediately; the browser's separate body budget can now apply.
                remaining=12*1024*1024
                try:
                    while remaining:
                        chunk=response.read1(min(65536,remaining))
                        if not chunk:break
                        self.wfile.write(chunk);remaining-=len(chunk)
                except OSError:pass
            return
        if path=='/globe':
            self.send_response(302);self.send_header('Location','/assets/globe/app.html'+('?' + urlsplit(self.path).query if urlsplit(self.path).query else ''));self.end_headers();return
        if path=='/assets/runtime-config.js':
            try:
                cfg=load_config()
                if getattr(self.server,'api_proxy',False):cfg=proxy_config(cfg,self.server.server_port)
                body=runtime_script(cfg)
            except (ValueError,KeyError,TypeError):self.send_error(503,'Invalid local public configuration');return
            self.send_response(200);self.send_header('Content-Type','text/javascript; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body);return
        super().do_GET()
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','strict-origin-when-cross-origin')
        super().end_headers()

if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--api-proxy', choices=[PROXY_UPSTREAM],
                        help='Opt in to public first-party API reads through loopback')
    parser.add_argument('--site-dir', type=Path, default=ROOT / 'docs',
                        help='Serve a previously generated site artifact from loopback')
    args = parser.parse_args()
    site = args.site_dir.resolve()
    if ROOT.is_relative_to(site):
        parser.error('Choose a generated site directory, separate from the repository root.')
    load_config()
    if not (site / 'index.html').is_file():
        raise SystemExit('Build the site first: python build.py')
    server = ThreadingHTTPServer(('127.0.0.1', args.port),
                                lambda *a, **kw: Handler(*a, directory=str(site), **kw))
    server.api_proxy=bool(args.api_proxy)
    print(f'Investedia frontend: http://127.0.0.1:{args.port} ({"live API proxy" if server.api_proxy else "saved snapshot/local API mode"}; loopback only)',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:server.server_close()
