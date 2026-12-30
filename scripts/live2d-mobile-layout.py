"""No-GPU layout regression: the actual Live2D stage and controls share
one screen, and the inner control pane scrolls without moving the stage.
Test fixture only; it never pretends to animate a model."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright,expect
import json, os, re
from urllib.parse import urlsplit
root=Path(__file__).resolve().parent.parent/"dist/client"
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
fixture=root/"qa/live2d/controls/index.html"
def route_fixture(route):
 if not route.request.url.startswith(origin+"/"):return route.abort()
 path=urlsplit(route.request.url).path
 if path in ("/character/","/yui/","/iroha/") or (path=="/club/" and not fixture.exists()):
  # Production does not expose QA routes. Use its exact built markup/CSS with
  # only the ready-model state simulated in this isolated browser.
  html=(root/path.strip("/")/"index.html").read_text()
  html=re.sub(r'data-selectable="(true|false)"',r'data-selectable="\1" data-layout-preview="true"',html,count=1).replace('data-poster="true"','data-poster="false"',1)
  html=re.sub(r'(<fieldset[^>]*id="l2d-controls"[^>]*?)\sdisabled(?=[\s>])',r'\1',html,count=1)
  return route.fulfill(status=200,content_type="text/html",body=html)
 if "/api/" in route.request.url:return route.fulfill(status=200,json={"user":None,"guest":True})
 if "/live2d/runtime/" in route.request.url:return route.abort()
 route.continue_()
def settle_workbench(page):
 # A Swup route can finish inserting markup before its initial transition or
 # font-induced scroll anchoring has settled. Measure only the stable layout,
 # not a partially animated frame; the two-pixel drift assertion stays strict.
 page.evaluate("""async () => {
   await document.fonts.ready;
   await new Promise(resolve => {
     let prev="", steady=0, start=performance.now();
     const check=()=>{
       const stage=document.querySelector('#l2d-stage').getBoundingClientRect();
       const dock=document.querySelector('.l2d-control-scroll').getBoundingClientRect();
       const now=[stage.y,stage.height,dock.y,dock.height,scrollY].map(x=>x.toFixed(2)).join(',');
       steady=now===prev?steady+1:0;
       prev=now;
       if(steady>=6 || performance.now()-start>2000)resolve();else requestAnimationFrame(check);
     };
     requestAnimationFrame(check);
   });
 }""")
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
    # Expanding the final panel may scroll the inner area; realign the
    # stage/controls group as when entering the interaction area.
    page.locator(".l2d-workbench").evaluate("(e)=>e.scrollIntoView({block:'start',behavior:'instant'})")
    # Scroll the control region to the end, without scrolling the outer document.
    scroller.evaluate("(e)=>e.scrollTop=0")
    settle_workbench(page)
    before=stage.bounding_box()
    outer=page.evaluate("scrollY")
    scroller.evaluate("(e)=>e.scrollTop=e.scrollHeight")
    page.wait_for_function("document.querySelector('.l2d-control-scroll').scrollTop>0")
    settle_workbench(page)
    after=stage.bounding_box()
    stats=scroller.evaluate("(e)=>({scroll:e.scrollTop,client:e.clientHeight,total:e.scrollHeight,rect:e.getBoundingClientRect().toJSON()})")
    assert before and after and abs(before['y']-after['y'])<2, (before,after)
    assert abs(page.evaluate("scrollY")-outer)<2,"inner scroll moved outer page"
    assert stats["total"]>stats["client"] and stats["scroll"]>0,stats
    assert after["y"]>=-2 and after["y"]+after["height"]<=h+2,(w,h,after)
    if w<=900:
     assert stats["rect"]["bottom"]<=h+2,(w,h,stats)
     if h>=640:assert after["height"]>=min(h*.48,470)-2,(w,h,after)
     assert stats["client"]>=100,(w,h,stats)
     expect(page.locator(".l2d-mobile-stage-link")).to_be_visible()
    else:expect(page.locator(".l2d-mobile-stage-link")).not_to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"horizontal overflow"
    print(f"PASS {w}×{h} {theme}: stage {after['height']:.0f}px fixed in view, controls scroll {stats['scroll']:.0f}px",flush=True)
    ctx.close()
  # Exercise the actual user path: homepage role artwork leads to the
  # individual character page (not the unified clubroom).
  for name,path in [("雪之下雪乃","character"),("由比滨结衣","yui"),("一色彩羽","iroha")]:
   for w,h,theme in [(360,640,"light"),(390,844,"dark"),(430,932,"light"),(1024,640,"dark"),(1280,720,"light"),(1920,1080,"dark")]:
    ctx=browser.new_context(viewport={"width":w,"height":h},has_touch=w<=900,is_mobile=w<=900,color_scheme=theme)
    ctx.add_init_script(f"localStorage.setItem('theme',{json.dumps(theme)})")
    ctx.route("**/*",route_fixture)
    page=ctx.new_page()
    page.goto(origin+"/",wait_until="domcontentloaded")
    link=page.locator('.cast-card').filter(has=page.locator(f'img[alt^="{name}"]')).first
    expect(link).to_have_attribute("href",f"/{path}/")
    link.click()
    page.wait_for_url(f"**/{path}/")
    stage=page.locator("#l2d-stage")
    expect(stage).to_have_attribute("data-poster","false")
    nav=page.get_by_role("navigation",name="角色快速切换")
    for label,href in [("雪乃","/character/"),("结衣","/yui/"),("一色","/iroha/"),("返回奉仕部","/club/")]:
     expect(nav.get_by_role("link",name=label,exact=True)).to_have_attribute("href",href)
    expect(nav.locator('[aria-current="page"]')).to_have_attribute("href",f"/{path}/")
    # Dossier UI must be compact, useful on the right, and separated
    # from the stage on these same real homepage entry routes.
    header=page.locator(".character-dossier-header")
    expect(header.get_by_role("heading",name=name)).to_be_visible()
    expect(header.locator("[data-spoiler-toggle]")).to_be_visible()
    expect(header.locator(".character-dossier-intro")).to_be_visible()
    hb=header.bounding_box(); lb=header.locator(".character-dossier-identity").bounding_box(); rb=header.locator(".character-dossier-context").bounding_box()
    assert hb and lb and rb and (hb["height"]<=220 if w<=900 else hb["height"]<=180),(path,w,h,hb)
    if w>900:assert rb["x"]>lb["x"]+lb["width"],(path,w,h,lb,rb)
    gap=page.locator(".character-detail-grid").evaluate("(e)=>e.getBoundingClientRect().top-e.previousElementSibling.getBoundingClientRect().bottom")
    assert round(gap,2)>=14,(path,w,h,gap) # CSS sub-pixel rounding
    scroller=page.locator(".l2d-control-scroll")
    expect(scroller).to_have_css("overflow-y","auto")
    page.locator(".l2d-workbench").evaluate("(e)=>e.scrollIntoView({block:'start',behavior:'instant'})")
    if w<=900:expect(page.locator(".l2d-mobile-stage-link")).to_be_visible()
    else:expect(page.locator(".l2d-mobile-stage-link")).not_to_be_visible()
    settle_workbench(page)
    before=stage.bounding_box()
    assert before and before["height"]>=(min(h*.48,470)-2 if w<=900 else min(h-155,515)-2),(path,w,h,before)
    outer=page.evaluate("scrollY")
    # Real mouse wheel event over the controls; on a phone this is equivalent
    # to swiping that independently scrolling region.
    box=scroller.bounding_box()
    if w>900:assert box["x"]>before["x"]+before["width"] and abs(box["y"]-before["y"])<100,(path,w,h,before,box)
    page.mouse.move(box["x"]+box["width"]*.6,box["y"]+min(box["height"]*.5,70))
    page.mouse.wheel(0,650)
    page.wait_for_function("document.querySelector('.l2d-control-scroll').scrollTop>0")
    settle_workbench(page)
    after=stage.bounding_box()
    assert after and abs(before["y"]-after["y"])<2 and abs(page.evaluate("scrollY")-outer)<2,(path,before,after)
    assert after["y"]>=-2 and after["y"]+after["height"]<=h+2,(path,w,h,after)
    assert box["y"]+box["height"]<=h+2,(path,w,h,box)
    assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1")
    print(f"PASS homepage → {path} {w}×{h} {theme}: {after['height']:.0f}px stage, actual wheel scroll",flush=True)
    if w==390 and path=="character":
     nav.get_by_role("link",name="结衣",exact=True).click()
     page.wait_for_url("**/yui/")
     expect(nav.locator('[aria-current="page"]')).to_have_attribute("href","/yui/")
     nav.get_by_role("link",name="一色",exact=True).click()
     page.wait_for_url("**/iroha/")
     expect(nav.locator('[aria-current="page"]')).to_have_attribute("href","/iroha/")
     nav.get_by_role("link",name="返回奉仕部",exact=True).click()
     page.wait_for_url("**/club/")
     expect(page.locator("#character-tabs")).to_be_visible()
     print("PASS homepage → Yukino → Yui → Iroha → club",flush=True)
    ctx.close()
  browser.close()
finally:server.shutdown()
