"""Verify visible-only statistics, local clocks and cached failure fallback on PC/phone."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
from datetime import datetime,timezone
import os

root=Path(__file__).resolve().parent.parent/'dist/client'
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
stamp=datetime.now(timezone.utc).isoformat()
with sync_playwright() as p:
 kwargs={'headless':True,'args':['--no-sandbox','--disable-gpu']}
 if os.environ.get('BROWSER_EXECUTABLE'):kwargs['executable_path']=os.environ['BROWSER_EXECUTABLE']
 browser=p.chromium.launch(**kwargs)
 for w,h,scheme in [(1440,900,'light'),(390,844,'dark')]:
  state={'requests':0,'fail':False}
  def fixture(route):
   parsed=urlsplit(route.request.url)
   if parsed.netloc!=urlsplit(origin).netloc:return route.abort()
   if parsed.path=='/api/site-stats':
    state['requests']+=1
    if state['fail']:return route.fulfill(status=503,json={})
    if state['requests']==1:return route.fulfill(status=200,json={'status':'pending','refreshing':True})
    return route.fulfill(status=200,json={'status':'ready','pageviews':321,'visits':123,'updatedAt':stamp,'windowStart':'2026-11-30T00:00:00Z','windowEnd':stamp})
   if parsed.path.startswith('/api/'):return route.fulfill(status=200,json={})
   return route.continue_()
  ctx=browser.new_context(viewport={'width':w,'height':h},is_mobile=w<500,has_touch=w<500,color_scheme=scheme)
  ctx.route('**/*',fixture)
  page=ctx.new_page()
  page.goto(origin+'/about/#site-statistics')
  root=page.locator('#site-statistics')
  expect(root.get_by_text('独立域名启用至今',exact=False)).to_be_visible()
  expect(root.get_by_text('2026-09-22',exact=False)).to_be_visible()
  expect(root.get_by_text('2026-12-29',exact=False)).to_be_visible()
  expect(root.get_by_text('321',exact=True)).to_be_visible(timeout=20000)
  assert state['requests']==2,state
  clock=root.locator('.clock').first
  a=clock.inner_text();page.wait_for_timeout(1250);assert clock.inner_text()!=a
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+2')
  page.locator('#wallpaper-credits').scroll_into_view_if_needed()
  page.wait_for_function("document.querySelector('#site-statistics').getBoundingClientRect().bottom < 0")
  page.wait_for_timeout(500);a=clock.inner_text();page.wait_for_timeout(1400)
  assert clock.inner_text()==a,'offscreen timer was not stopped'
  state['fail']=True
  page.goto(origin+'/about/#site-statistics')
  expect(root.get_by_text('321',exact=True)).to_be_visible(timeout=8000)
  expect(root.get_by_text('上次有效记录',exact=False)).to_be_visible(timeout=8000)
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+2')
  print(f'PASS {w}x{h}: dates, ticking clock, offscreen pause, cold retry, cached error fallback, no overflow')
  ctx.close()
 browser.close()
