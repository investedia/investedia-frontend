"""Private local Chromium preview and measurements; no deployment. Requires Python Playwright."""
import functools, gzip, http.server, json, os, pathlib, threading, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / '.local/search-browser'
OUT.mkdir(parents=True, exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_GET(self):
        path = self.translate_path(self.path)
        if '/assets/search/' in path and os.path.isfile(path):
            data = gzip.compress(pathlib.Path(path).read_bytes(), compresslevel=3)
            self.send_response(200); self.send_header('Content-Type','application/json')
            self.send_header('Content-Encoding','gzip'); self.send_header('Content-Length',str(len(data)))
            self.send_header('Cache-Control','public, max-age=3600'); self.end_headers(); self.wfile.write(data)
        else: super().do_GET()
def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/index.html'
    reports=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
        for name,viewport,cpu,lat,down in [('desktop',{'width':1440,'height':900},1,20,20_000_000),('mobile-emulated',{'width':390,'height':844},4,80,1_500_000)]:
            ctx=browser.new_context(viewport=viewport,is_mobile=cpu>1,has_touch=cpu>1,device_scale_factor=1,service_workers='block',record_video_dir=str(OUT),record_video_size=viewport)
            page=ctx.new_page(); video=page.video; session=ctx.new_cdp_session(page)
            session.send('Network.enable'); session.send('Network.emulateNetworkConditions',{'offline':False,'latency':lat,'downloadThroughput':down,'uploadThroughput':down})
            session.send('Emulation.setCPUThrottlingRate',{'rate':cpu})
            errors=[]; requests=[]; page.on('pageerror',lambda e: errors.append(str(e)))
            page.on('response',lambda r: requests.append(r.url) if '/assets/search/' in r.url else None)
            start=time.perf_counter();page.goto(url,wait_until='domcontentloaded',timeout=45000); page.wait_for_function('!!window.InvPeek',timeout=45000)
            init=(time.perf_counter()-start)*1000; initial=len(requests)
            base_heap=session.send('Runtime.getHeapUsage').get('usedSize');page.evaluate('InvPeek.search()'); inp=page.locator('.pk-in input'); inp.wait_for()
            searches=[]
            for i,q in enumerate(['NVDA','nvidai','Nigeria energy projects','nuclear projects','ASML.AS','Kenya','inflation','NVDA']):
                start=time.perf_counter(); inp.fill(q)
                page.wait_for_selector('.pk-r .pk-i',timeout=25000)
                first=(time.perf_counter()-start)*1000
                first_top=page.locator('.pk-r .pk-i').first.inner_text()
                page.wait_for_function("!document.querySelector('.pk-r').hasAttribute('aria-busy')", timeout=25000)
                page.wait_for_selector('.pk-r .pk-i',timeout=25000)
                elapsed=(time.perf_counter()-start)*1000
                top=page.locator('.pk-r .pk-i').first.inner_text()
                searches.append({'query':q,'firstVisibleMs':first,'firstTop':first_top,'ms':elapsed,'top':top})
                if i in (0,2,4): page.screenshot(path=str(OUT/f'{name}-{i}.png'))
            search_heap=session.send('Runtime.getHeapUsage').get('usedSize');
            inp.press('ArrowDown'); assert page.locator('.pk-r .pk-i[aria-selected=true]').count()==1
            # Click an internal selected result using keyboard, then check recent history.
            inp.press('ArrowUp'); inp.press('Enter'); page.wait_for_timeout(300)
            recent=page.evaluate("JSON.parse(localStorage.getItem('inv-search-recents-v1')||'[]')")
            heap=session.send('Runtime.getHeapUsage')
            reports.append({'profile':name,'viewport':viewport,'cpuThrottle':cpu,'latencyMs':lat,'bytesPerSecond':down,'pageReadyMs':init,'searchRequestsBeforeOpen':initial,'searchRequests':len(requests),'pageHeapBeforeSearchBytes':base_heap,'pageHeapDuringSearchBytes':search_heap,'pageHeapAfterNavigationBytes':heap.get('usedSize'),'recent':recent,'queries':searches,'pageErrors':errors})
            ctx.close()
            if video: video.save_as(str(OUT/f'{name}.webm'))
        browser.close()
    (OUT/'results.json').write_text(json.dumps(reports,indent=2)); print(json.dumps(reports,indent=2))
if __name__=='__main__':main()
