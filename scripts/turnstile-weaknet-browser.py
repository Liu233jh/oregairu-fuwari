"""Built-site browser tests using synthetic Turnstile, identity and mail APIs.
No traffic to Cloudflare or email providers; no real challenge bypass or real writes."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import os
ROOT=Path(__file__).resolve().parent.parent/'dist/client'
assert (ROOT/'index.html').is_file(), 'Build first'
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
MOCK='''window.__ts={history:[],active:new Map()};window.turnstile={render(box,opts){const id=String(__ts.history.length+1);const el=document.createElement('div');el.textContent='Synthetic challenge';box.append(el);const item={id,opts,el};__ts.history.push(item);__ts.active.set(id,item);return id;},remove(id){__ts.active.get(id)?.el.remove();__ts.active.delete(id);}};'''
try:
 with sync_playwright() as p:
  kwargs={'headless':True,'args':['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']}
  if os.environ.get('BROWSER_EXECUTABLE'):kwargs['executable_path']=os.environ['BROWSER_EXECUTABLE']
  browser=p.chromium.launch(**kwargs)
  ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block');posts=[];script_requests=[];fail_first=[True];held=[];hang=[False];hang_send=[False]
  def route(req):
   parsed=urlsplit(req.request.url)
   if parsed.hostname=='challenges.cloudflare.com' and parsed.path.endswith('/api.js'):
    script_requests.append(req.request.url)
    if hang[0]:held.append(req);return
    if fail_first[0]:fail_first[0]=False;req.abort();return
    req.fulfill(status=200,content_type='text/javascript',body=MOCK,headers={'cache-control':'no-store'});return
   if parsed.netloc!=urlsplit(origin).netloc or parsed.path.startswith('/music/'):req.abort();return
   if parsed.path=='/api/auth/request-code':
    posts.append(req.request.post_data_json)
    if hang_send[0]:held.append(req);return
    req.fulfill(status=200,json={'ok':True,'retryAfter':30});return
   if parsed.path.startswith('/api/'):
    req.fulfill(status=200,json={'user':None,'guest':True});return
   req.continue_()
  ctx.route('**/*',route)
  def start(page):
   page.goto(origin+'/',wait_until='domcontentloaded');page.get_by_role('button',name='游客 · 登录').click();expect(page.locator('.auth-dialog')).to_be_visible();expect(page.locator('.turnstile-challenge')).to_have_count(0)
   page.get_by_role('button',name='免费注册').click();page.locator('#auth-email').fill('weak@example.invalid')
  def hint(page):return page.locator('.turnstile-challenge .hint')
  def send(page):return page.get_by_role('button',name='发送验证码',exact=True)
  page=ctx.new_page();page.clock.install();start(page)
  expect(hint(page)).to_contain_text('自动重试');page.clock.run_for(2100)
  page.wait_for_function('window.__ts?.active.size===1');assert len(script_requests)==2
  assert page.locator('#auth-email').input_value()=='weak@example.invalid'
  expect(send(page)).to_be_disabled()
  page.evaluate("__ts.history.at(-1).opts['error-callback']('300010')")
  expect(hint(page)).to_contain_text('自动重试');page.clock.run_for(5100)
  page.wait_for_function('__ts.history.length===2 && __ts.active.size===1')
  page.evaluate("__ts.history[0].opts.callback('stale-token')")
  expect(send(page)).to_be_disabled()
  page.evaluate("__ts.history.at(-1).opts['error-callback']('110200')")
  expect(hint(page)).to_contain_text('配置异常');page.clock.run_for(12000)
  assert page.evaluate('__ts.history.length')==2
  page.get_by_role('button',name='重新验证').click();page.wait_for_function('__ts.history.length===3')
  page.evaluate("__ts.history.at(-1).opts['before-interactive-callback']()")
  page.clock.run_for(20000);expect(hint(page)).to_contain_text('按验证框')
  assert page.evaluate('__ts.history.length')==3
  page.evaluate("__ts.history.at(-1).opts.callback('test-token')")
  expect(send(page)).to_be_enabled()
  page.evaluate("__ts.history.at(-1).opts['expired-callback']()")
  expect(send(page)).to_be_disabled();page.clock.run_for(2100)
  page.wait_for_function('__ts.history.length===4')
  page.evaluate("__ts.history.at(-1).opts.callback('fresh-token')")
  send(page).click();expect(page.locator('#auth-code')).to_be_visible();assert len(posts)==1 and posts[0]['turnstile']=='fresh-token'
  page.wait_for_function('__ts.active.size===0')
  page.close()
  # Hung official loader: bounded UI, manual retry, no send.
  hang[0]=True;page=ctx.new_page();page.clock.install();start(page)
  page.wait_for_function("document.querySelector('script[src*=\"challenges.cloudflare.com/turnstile\"]') !== null")
  page.clock.run_for(15100);expect(hint(page)).to_contain_text('加载失败');expect(page.get_by_role('button',name='重新验证')).to_be_visible();expect(send(page)).to_be_disabled();assert len(posts)==1
  page.get_by_role('button',name='关闭登录窗口').click();expect(page.locator('.turnstile-challenge')).to_have_count(0);page.clock.run_for(12000)
  for request in held:
   try:request.abort()
   except Exception:pass
  held.clear();page.close()
  # Lost response after valid challenge: never auto-send another OTP.
  hang[0]=False;hang_send[0]=True;page=ctx.new_page();page.clock.install();start(page)
  page.wait_for_function('window.__ts?.active.size===1')
  page.evaluate("__ts.history.at(-1).opts.callback('valid-token')")
  send(page).click();page.wait_for_function("document.querySelector('.auth-dialog button.primary')?.textContent.includes('发送中')")
  page.clock.run_for(8100);expect(page.locator('.notice')).to_contain_text('网络较慢')
  page.clock.run_for(27000);expect(page.locator('#auth-code')).to_be_visible();expect(page.locator('.notice')).to_contain_text('暂未确认')
  assert len(posts)==2
  page.clock.run_for(31000);assert len(posts)==2
  for request in held:
   try:request.abort()
   except Exception:pass
  page.close();browser.close();print('Turnstile synthetic weak-network browser checks passed')
finally:
 server.shutdown();server.server_close()
