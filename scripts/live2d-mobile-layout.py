"""No-GPU layout regression: the actual Live2D stage and controls share
one screen, and the inner control pane scrolls without moving the stage.
Test fixture only; it never pretends to animate a model."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright,expect
import json, os, re
root=Path(__file__).resolve().parent.parent/"dist/client"
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
fixture=root/"qa/live2d/controls/index.html"
def route_fixture(route):
 if not route.request.url.startswith(origin+"/"):return route.abort()
 if route.request.url==origin+"/club/" and not fixture.exists():
  # Production does not expose QA routes. Use its exact built markup/CSS with
  # only the ready-model state simulated in this isolated browser.
  html=(root/"club/index.html").read_text()
  html=html.replace('data-selectable="true"','data-selectable="true" data-layout-preview="true"',1).replace('data-poster="true"','data-poster="false"',1)
  html=re.sub(r'(<fieldset[^>]*id="l2d-controls"[^>]*?)\sdisabled(?=[\s>])',r'\1',html,count=1)
  return route.fulfill(status=200,content_type="text/html",body=html)
 if "/api/" in route.request.url:return route.fulfill(status=200,json={"user":None,"guest":True})
 if "/live2d/runtime/" in route.request.url:return route.abort()
 route.continue_()
try:
 with sync_playwright() as p:
  kw={"headless":True,"args":["--no-sandbox","--disable-gpu"]}
  if os.environ.get("BROWSER_EXECUTABLE"):kw["executable_path"]=os.environ["BROWSER_EXECUTABLE"]
  browser=p.chromium.launch(**kw)
  for w,h in [(360,640),(390,844),(430,932),(768,1024),(844,390),(1365,900)]:
   for theme in ["light","dark"]:
    ctx=browser.new_context(viewport={"width":w,"height":h},has_touch=w<=900,is_mobile=w<=900,color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('theme',{json.dumps(theme)})")
    ctx.route("**/*",route_fixture)
    page=ctx.new_page()
    page.goto(origin+("/qa/live2d/controls/" if fixture.exists() else "/club/"),wait_until="domcontentloaded")
    stage=page.locator("#l2d-stage")
    scroller=page.locator(".l2d-control-scroll")
    page.locator(".l2d-workbench").evaluate("(e)=>e.scrollIntoView({block:'start',behavior:'instant'})")
    expect(stage).to_be_visible()
    expect(scroller).to_have_css("overflow-y","auto")
    for details in page.locator(".l2d-extra").all():
     if details.get_attribute("open") is None:details.locator("summary").click()
    # Scroll the control region to the end, without scrolling the outer document.
    scroller.evaluate("(e)=>e.scrollTop=0")
    before=stage.bounding_box()
    outer=page.evaluate("scrollY")
    scroller.evaluate("(e)=>e.scrollTop=e.scrollHeight")
    page.wait_for_function("document.querySelector('.l2d-control-scroll').scrollTop>0")
    after=stage.bounding_box()
    stats=scroller.evaluate("(e)=>({scroll:e.scrollTop,client:e.clientHeight,total:e.scrollHeight,rect:e.getBoundingClientRect().toJSON()})")
    assert before and after and abs(before['y']-after['y'])<2, (before,after)
    assert abs(page.evaluate("scrollY")-outer)<2,"inner scroll moved outer page"
    assert stats["total"]>stats["client"] and stats["scroll"]>0,stats
    assert after["y"]>=-2 and after["y"]+after["height"]<=h+2,(w,h,after)
    if w<=900:
     assert stats["rect"]["bottom"]<=h+2,(w,h,stats)
     expect(page.locator(".l2d-mobile-stage-link")).to_be_visible()
    else:expect(page.locator(".l2d-mobile-stage-link")).not_to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"horizontal overflow"
    print(f"PASS {w}×{h} {theme}: stage {after['height']:.0f}px fixed in view, controls scroll {stats['scroll']:.0f}px",flush=True)
    ctx.close()
  browser.close()
finally:server.shutdown()
