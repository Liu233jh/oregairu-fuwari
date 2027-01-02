"""Exercise the public quote route, avatar cards and isolated synthetic favorites.
Usage: BROWSER_EXECUTABLE=/.../chromium python scripts/quote-role-browser.py [origin]
Without origin, serve the local built preview. With an explicit preview origin,
only GET static assets; intercept every account/API request with a fixture.
"""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
import json, os, sys
root=Path(__file__).resolve().parent.parent/'dist/client'
server=None
if len(sys.argv)>1:
    origin=sys.argv[1].rstrip('/')
    assert urlsplit(origin).hostname=='preview.oregairu.top',origin
else:
    assert (root/'quotes/index.html').is_file()
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
    Thread(target=server.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_port}'
user={'id':123456,'nickname':'Fixture','email':'fixture@example.invalid','role':'user','avatarKey':'club','avatarUrl':'/avatars/club.webp'}
with sync_playwright() as p:
    kwargs={'headless':True,'args':['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']}
    if os.environ.get('BROWSER_EXECUTABLE'):kwargs['executable_path']=os.environ['BROWSER_EXECUTABLE']
    browser=p.chromium.launch(**kwargs)
    for width,height,dpr in [(390,844,2),(1365,900,1)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=dpr,is_mobile=width<600,has_touch=width<600,service_workers='block')
        saved={'q0344'};writes=[]
        def fixture(route):
            u=urlsplit(route.request.url)
            if u.netloc!=urlsplit(origin).netloc or u.path.startswith('/music/'):return route.abort()
            if not u.path.startswith('/api/'):return route.continue_()
            if u.path=='/api/quote-favorites':
                if route.request.method=='POST':
                    body=route.request.post_data_json
                    assert body['userId']==user['id']
                    writes.append(body)
                    (saved.add if body['active'] else saved.discard)(body['id'])
                    return route.fulfill(status=200,json={**body,'userId':user['id']})
                return route.fulfill(status=200,json={'userId':user['id'],'ids':sorted(saved)})
            if route.request.method!='GET':return route.fulfill(status=405,json={'error':'fixture writes forbidden'})
            if u.path in ['/api/me','/api/profile']:return route.fulfill(status=200,json={'user':user})
            if u.path=='/api/my-activity':return route.fulfill(status=200,json={'user':user,'quoteFavorites':sorted(saved),'comments':[],'likes':[],'favorites':[],'mailSummary':{'total':0,'unread':0}})
            if u.path=='/api/me/progress':return route.fulfill(status=200,json={'userId':user['id'],'enabled':False,'checked':[],'reading':[]})
            return route.fulfill(status=200,json={})
        ctx.route('**/*',fixture)
        page=ctx.new_page()
        page.goto(origin+'/quotes/',wait_until='domcontentloaded')
        expect(page.locator('#quote-grid[data-q-init="1"]')).to_be_visible(timeout=20000)
        expect(page.locator('#char-filter .q-role')).to_have_count(12)
        expect(page.locator('#char-filter .q-role img')).to_have_count(12)
        for im in page.locator('#char-filter .q-role img').all():
            page.wait_for_function('(e)=>e.complete&&e.naturalWidth>0',arg=im.element_handle(),timeout=15000)
        assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1')
        assert page.locator('.q-role-rail').evaluate('(e)=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==(4 if width<600 else 6)
        page.locator('[data-role="komachi"]').click()
        expect(page.locator('#q-list-title')).to_have_text('比企谷小町的语录')
        expect(page.locator('#quote-grid .quote-card')).to_have_count(4)
        page.locator('[data-role="kawasaki"]').click()
        expect(page.locator('#q-role-guide')).to_be_visible()
        expect(page.locator('#q-empty-text')).to_contain_text('正在核对原典')
        expect(page.locator('#quote-grid')).to_be_hidden()
        page.locator('#q-empty-reset').click()
        page.locator('#q-search').fill('青春')
        expect(page.locator('#q-count')).not_to_have_text('共 110 条 · 第 1/5 页')
        expect(page.locator('#q-reset')).to_be_visible()
        page.goto(origin+'/quotes/?char=yukino&quote=q0345',wait_until='domcontentloaded')
        expect(page.locator('#quote-grid .quote-card')).to_have_count(1)
        expect(page.locator('#quote-grid .quote-card')).to_have_attribute('data-char','hachiman')
        expect(page.locator('[data-role="hachiman"]')).to_have_attribute('aria-pressed','true')
        page.locator('[data-qfav="q0345"]').click()
        expect(page.locator('[data-qfav="q0345"]')).to_have_attribute('aria-pressed','true')
        assert writes[-1]['id']=='q0345' and writes[-1]['active']
        page.locator('[data-qshare="q0345"]').click()
        expect(page.locator('.q-share-dialog')).to_be_visible()
        expect(page.locator('#q-share-link')).to_have_value(origin+'/quotes/?quote=q0345')
        page.keyboard.press('Escape')
        expect(page.locator('.q-share-dialog')).to_have_count(0)
        page.locator('[data-spoiler-toggle]').click()
        expect(page.locator('#q-spoiler-reveal')).to_be_visible()
        expect(page.locator('#quote-grid')).to_be_hidden()
        page.locator('#q-spoiler-reveal').click()
        expect(page.locator('#quote-grid .quote-card')).to_have_count(1)
        page.locator('[data-spoiler-toggle]').click()
        page.goto(origin+'/quotes/?quote=q0344',wait_until='domcontentloaded')
        expect(page.locator('#q-related-scene')).to_be_visible()
        expect(page.locator('#q-related-scene')).to_have_attribute('href','/quotes/?quote=q0345')
        page.locator('#q-related-scene').click()
        expect(page.locator('#quote-grid .quote-card')).to_have_attribute('data-char','hachiman')
        page.goto(origin+'/quotes/?scope=favorites',wait_until='domcontentloaded')
        expect(page.locator('#quote-grid .quote-card')).to_have_count(1)
        expect(page.locator('#q-fav-status')).to_contain_text('历史条目')
        assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+1')
        print(json.dumps({'viewport':[width,height],'DPR':dpr,'roles':12,'avatars':'loaded','filters':'pass','emptyGuide':'pass','deepLink':'pass','favorites':'synthetic-only','share':'pass','spoiler':'pass','archive':'pass','overflow':False},ensure_ascii=False),flush=True)
        ctx.close()
    browser.close()
if server:server.shutdown()
