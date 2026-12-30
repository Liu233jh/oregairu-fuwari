"""Local, isolated slow-network acceptance tests for the released HTML/CSS.
No real login, D1, email, external network or account writes.
--baseline prints results without asserting the new behavior.
"""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from threading import Thread
from urllib.parse import urlsplit
import os, re, json, time, argparse
from playwright.sync_api import sync_playwright, expect
parser=argparse.ArgumentParser()
parser.add_argument("--root",default=str(Path(__file__).resolve().parent.parent/"dist/client"))
parser.add_argument("--baseline",action="store_true")
args=parser.parse_args()
root=Path(args.root)
user={"id":123456,"nickname":"测试部员","email":"fixture@example.invalid","role":"user","avatarKey":"club","avatarUrl":"/avatars/club.webp"}
delay={}
def css(path):
 return set(re.findall(r'<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"',(root/path).read_text()))
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def copyfile(self,source,outputfile):
  try:super().copyfile(source,outputfile)
  except (BrokenPipeError, ConnectionResetError):pass
 def json_response(self,data):
  body=json.dumps(data).encode();self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
 def do_GET(self):
  path=urlsplit(self.path).path
  if path in delay:time.sleep(delay[path])
  if path.startswith("/api/"):
   if path=="/api/me":data={"user":user}
   elif path=="/api/my-activity":data={"user":user,"comments":[],"likes":[],"favorites":[],"quoteFavorites":[],"mailSummary":{"total":0,"unread":0}}
   elif path=="/api/comments":data={"user":user,"comments":[],"likes":0,"favorites":0,"liked":False,"favorited":False}
   elif path=="/api/me/progress":data={"userId":user["id"],"enabled":False,"checked":[],"reading":[]}
   else:data={}
   return self.json_response(data)
  return super().do_GET()
 def do_POST(self):
  content=json.loads(self.rfile.read(int(self.headers.get("Content-Length",0))) or b"{}")
  time.sleep(.7)
  if urlsplit(self.path).path=="/api/react":
   return self.json_response({"active":content["active"],"likes":1 if content["active"] else 0,"favorites":0})
  self.send_error(405)
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
def context(browser, width=1365):
 ctx=browser.new_context(viewport={"width":width,"height":900 if width>1000 else 844},service_workers="block",has_touch=width<1024,is_mobile=width<1024)
 def local_only(route):
  if route.request.url.startswith(origin+"/"):route.continue_()
  else:route.abort()
 ctx.route("**/*",local_only)
 return ctx
def transition(browser,width=1365):
 ctx=context(browser,width);p=ctx.new_page()
 p.goto(origin+"/me/",wait_until="domcontentloaded")
 expect(p.locator(".account-privacy")).to_be_visible()
 p.wait_for_function("Boolean(window.swup)")
 before=p.locator(".account-privacy").evaluate("(el)=>parseFloat(getComputedStyle(el).padding)")
 unique=css("works/index.html")-css("me/index.html")
 assert unique,"expected route-specific CSS"
 for path in unique:delay[path]=.8
 p.evaluate("""()=>{window.__navSamples=[];let start=performance.now();let sample=()=>{const e=document.querySelector('.account-privacy');if(e&&performance.now()-start<2500){window.__navSamples.push({padding:parseFloat(getComputedStyle(e).padding),pending:document.documentElement.hasAttribute('data-nav-pending'),message:!document.getElementById('nav-loading-status')?.hidden&&!!document.getElementById('nav-loading-status')});requestAnimationFrame(sample)}};sample()}""")
 if width<1024:
  p.get_by_role("button",name="Menu",exact=True).tap()
  link=p.locator('#nav-menu-panel a[href="/works/"]')
 else:link=p.locator('#navbar a[href="/works/"]:visible').first
 t=time.monotonic();link.tap() if width<1024 else link.click()
 expect(p.locator("#timeline-title")).to_be_visible(timeout=10000)
 p.wait_for_function("!document.documentElement.hasAttribute('data-nav-pending')")
 elapsed=round((time.monotonic()-t)*1000)
 samples=p.evaluate("window.__navSamples")
 minimum=min(x["padding"] for x in samples)
 pending=any(x["pending"] for x in samples);message=any(x["message"] for x in samples)
 styles=p.evaluate("Array.from(document.querySelectorAll('head link[rel=stylesheet]')).map(l=>l.getAttribute('href'))")
 old=css("me/index.html")-css("works/index.html")
 print(f"transition {width}px: visible destination {elapsed}ms with 800ms delayed CSS; outgoing padding {before}->{minimum}px; pending={pending}; status={message}; old route CSS removed={not bool(old & set(styles))}",flush=True)
 if not args.baseline:
  assert minimum==before, "outgoing content lost CSS during loading"
  assert pending and message, "no immediate feedback while slow nav waits"
  assert not old & set(styles),"unused route styles still attached"
  if width<1024:assert "float-panel-closed" in p.locator("#nav-menu-panel").get_attribute("class"),"mobile menu stayed open after navigation"
  assert p.locator("[data-image-wait]").count()==0,"loaded images should never wait for a cohort"
 ctx.close();delay.clear()
def warm_intent(browser):
 ctx=context(browser);p=ctx.new_page()
 p.goto(origin+"/me/",wait_until="domcontentloaded")
 expect(p.locator(".account-privacy")).to_be_visible()
 p.wait_for_function("Boolean(window.swup)")
 unique=css("works/index.html")-css("me/index.html")
 for path in unique:delay[path]=.8
 link=p.locator('#navbar a[href="/works/"]:visible').first
 link.hover()
 if not args.baseline:expect(p.locator("link[data-route-css-warm]").first).to_be_attached(timeout=3000)
 # Deliberate dwell models a real user considering a navbar link.
 p.wait_for_timeout(1050)
 t=time.monotonic();link.click();expect(p.locator("#timeline-title")).to_be_visible(timeout=10000)
 elapsed=round((time.monotonic()-t)*1000)
 print(f"hover-intent: destination {elapsed}ms after 1050ms dwell, 800ms route CSS delay",flush=True)
 ctx.close();delay.clear()
def version_guard(browser):
 if args.baseline:return
 ctx=context(browser);p=ctx.new_page()
 p.goto(origin+"/me/",wait_until="domcontentloaded");expect(p.locator(".account-privacy")).to_be_visible()
 p.wait_for_function("Boolean(window.swup)")
 html=(root/"works/index.html").read_text()
 html,count=re.subn(r'(<meta name="site-build" content=")[^"]+',r'\g<1>next-deployment-fixture',html)
 assert count==1,"missing deployment marker"
 p.route(origin+"/works/",lambda r:r.fulfill(status=200,content_type="text/html",body=html,headers={"Cache-Control":"no-store"}))
 p.evaluate("window.__oldDocumentForVersionTest=true")
 p.locator('#navbar a[href="/works/"]:visible').first.click()
 expect(p.locator("#timeline-title")).to_be_visible(timeout=10000)
 assert p.evaluate("!window.__oldDocumentForVersionTest"),"different deployment reused old document"
 assert p.locator('meta[name=site-build]').get_attribute("content")=="next-deployment-fixture"
 print("version guard: different deployment triggers a clean document reload",flush=True)
 ctx.close()
def reaction(browser):
 ctx=context(browser,390);p=ctx.new_page()
 p.goto(origin+"/posts/core-concepts/",wait_until="domcontentloaded")
 btn=p.get_by_role("button",name="点赞文章")
 expect(btn).to_be_enabled()
 t=time.monotonic();btn.click();expect(p.get_by_role("button",name="取消文章点赞")).to_have_attribute("aria-pressed","true")
 instant=round((time.monotonic()-t)*1000)
 expect(p.get_by_text("已点赞",exact=True).first).to_be_visible()
 p.wait_for_function("document.querySelector('.article-actions .action.like')?.getAttribute('aria-busy')==='false'")
 print(f"reaction: optimistic UI {instant}ms with 700ms isolated server delay",flush=True)
 if not args.baseline:assert instant<500
 ctx.close()
try:
 with sync_playwright() as pw:
  kw={"headless":True,"args":["--no-sandbox","--disable-gpu"]}
  if os.environ.get("BROWSER_EXECUTABLE"):kw["executable_path"]=os.environ["BROWSER_EXECUTABLE"]
  browser=pw.chromium.launch(**kw)
  transition(browser);transition(browser,390);warm_intent(browser);version_guard(browser);reaction(browser);browser.close()
finally:server.shutdown()
