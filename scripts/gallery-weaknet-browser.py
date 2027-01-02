"""Compare cold, throttled gallery browsing on a built site. Usage: python scripts/gallery-weaknet-browser.py [dist/client]. Local resources only; no real auth, external requests or audio playback."""
import os,sys,time,json,threading
from pathlib import Path
from urllib.parse import urlsplit, unquote
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
root=Path(sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parent.parent/'dist/client').resolve()
assert (root/'gallery/index.html').exists(),root
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def copyfile(self,source,outputfile):
  try:super().copyfile(source,outputfile)
  except (BrokenPipeError,ConnectionResetError):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{srv.server_port}'
out=[]
with sync_playwright() as pw:
 kwargs={'headless':True,'args':['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']}
 if os.environ.get('BROWSER_EXECUTABLE'):kwargs['executable_path']=os.environ['BROWSER_EXECUTABLE']
 browser=pw.chromium.launch(**kwargs)
 for width,height,dpr in [(390,844,2),(1365,900,1)]:
  context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=dpr,service_workers='block',is_mobile=width<600,has_touch=width<600)
  def fixture(route):
   u=urlsplit(route.request.url)
   if u.netloc!=urlsplit(origin).netloc or u.path.startswith('/music/'):return route.abort()
   if u.path.startswith('/api/'):
    return route.fulfill(status=200,json={'user':None,'guest':True},headers={'Cache-Control':'no-store'})
   return route.continue_()
  context.route('**/*',fixture)
  page=context.new_page()
  cdp=context.new_cdp_session(page)
  cdp.send('Network.enable')
  cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
  cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':400,'downloadThroughput':128000,'uploadThroughput':64000,'connectionType':'cellular3g'})
  context.add_init_script("""(()=>{window.__cls=0;window.__lcp=0;try{new PerformanceObserver(l=>{for (const e of l.getEntries())if(!e.hadRecentInput)window.__cls+=e.value}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});}catch{}})()""")
  started=time.monotonic()
  page.goto(origin+'/gallery/',wait_until='domcontentloaded',timeout=60000)
  expect(page.locator('.visual-card')).to_have_count(14)
  # A visitor who scrolls each gallery group into view: wait for all cards in
  # the group before proceeding, instead of forcing eager image requests.
  for section in ['wallpapers','posters','illustrations']:
   images=page.locator('#'+section+' .visual-card img')
   for i in range(images.count()):
    im=images.nth(i)
    im.scroll_into_view_if_needed(timeout=30000)
    expect(im).to_be_visible()
    page.wait_for_function('(el)=>el.complete && el.naturalWidth>0',arg=im.element_handle(),timeout=60000)
  elapsed=round((time.monotonic()-started)*1000)
  cards=page.locator('.visual-card img').evaluate_all("""els=>els.map(x=>({src:new URL(x.currentSrc).pathname,naturalWidth:x.naturalWidth,cssWidth:x.clientWidth,alt:x.alt}))""")
  # Calculate actual selected asset payload without including unrelated shell,
  # wall clock timings depend on the local browser/CPU.
  assetbytes=sum((root/unquote(p).lstrip('/')).stat().st_size for p in set(c['src'] for c in cards))
  allimgs=page.evaluate("""()=>Object.fromEntries(performance.getEntriesByType('resource').filter(e=>e.initiatorType==='img').map(e=>[new URL(e.name).pathname,e.encodedBodySize]))""")
  metrics=page.evaluate("()=>({cls:window.__cls,lcp:window.__lcp,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1})")
  # The click uses the original full-view URL, not the responsive card.
  first=page.locator('.visual-photo').first
  full=first.get_attribute('href')
  first.click(timeout=15000)
  expect(page.locator('.visual-lightbox[open]')).to_be_visible(timeout=15000)
  page.wait_for_function("document.querySelector('.visual-full')?.complete&&document.querySelector('.visual-full')?.naturalWidth>0",timeout=60000)
  fullsrc=page.locator('.visual-full').get_attribute('src')
  assert full==fullsrc,(full,fullsrc)
  natural=page.locator('.visual-full').evaluate('(e)=>e.naturalWidth')
  page.get_by_role('button',name='关闭大图').click()
  expect(page.locator('.visual-lightbox[open]')).to_have_count(0)
  assert not metrics['overflow']
  record={'width':width,'dpr':dpr,'galleryCardUniqueBytes':assetbytes,'allSelectedCardImages':cards,'allImageResourceEntries':allimgs,'elapsedGalleryScrollMs':elapsed,'firstFull':full,'firstFullNaturalWidth':natural,**metrics}
  out.append(record);print(json.dumps(record,ensure_ascii=False),flush=True)
  context.close()
 browser.close()
srv.shutdown()
