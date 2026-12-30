"""Exercise built pages in a real browser with isolated, synthetic API data.
No external network or actual account, email, D1 or production writes.
Run: python -m pip install playwright && python -m playwright install chromium
Then: python scripts/browser-regression.py
"""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
import os, time, json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent.parent / "dist/client"
assert (ROOT/"me/index.html").is_file(), "Build first"
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server=ThreadingHTTPServer(("127.0.0.1",0),partial(Quiet,directory=str(ROOT)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f"http://127.0.0.1:{server.server_port}"
user=dict(id=123456,nickname="测试部员",email="fixture@example.invalid",role="user",avatarKey="club",
          avatarUrl="/avatars/club.webp",profileEditable=True,customAvatar=False)
article=dict(title="浏览器测试文章",slug="fixture",description="测试用，不会发布",tags=["测试"],
             content="## 测试标题\n\n这是一段测试文字。\n\n> 引用测试\n\n- 测试条目",
             category="导读",created_at="2026-12-30 00:00:00")
def fixture(route):
    url=urlsplit(route.request.url)
    if url.netloc!=urlsplit(origin).netloc:
        route.abort(); return
    path=url.path
    if not path.startswith("/api/"):
        if path=="/avatars/yui.webp": time.sleep(.7)
        route.continue_(); return
    if route.request.method!="GET":
        # This test opens forms and changes local selections, but never commits.
        route.fulfill(status=405,json={"error":"test fixture: writes forbidden"});return
    if path in ("/api/me","/api/profile"):
        data={"user":user,"profileAvailable":True}
    elif path=="/api/my-activity":
        data={"user":user,"comments":[],"likes":[],"favorites":[],"quoteFavorites":[],"mailSummary":{"total":0,"unread":0}}
    elif path=="/api/articles":
        data={"article":article} if "slug=" in url.query else {"articles":[article]}
    elif path=="/api/comments":
        data={"user":user,"comments":[],"likes":0,"favorites":0,"liked":False,"favorited":False}
    elif path=="/api/me/progress":
        data={"userId":user["id"],"enabled":False,"checked":[],"reading":[]}
    elif path=="/api/commissions":
        data={"total":0,"unread":0,"items":[]}
    elif path=="/api/quote-favorites":
        data={"user":user,"ids":[],"favorites":[]}
    else:
        data={}
    route.fulfill(status=200,json=data,headers={"Cache-Control":"no-store"})

def check_editor(page):
    page.get_by_role("button",name="✎ 编辑昵称与头像").click()
    expect(page.locator(".avatar-grid")).to_be_visible()
    expect(page.locator(".avatar-option")).to_have_count(13)
    expect(page.locator(".avatar-grid")).to_have_css("display","grid")
    expect(page.locator(".file-field")).to_have_css("position","absolute")
    expect(page.locator(".preview-card")).to_have_css("display","grid")
    assert float(page.locator(".editor-paper").evaluate("(e)=>parseFloat(getComputedStyle(e).padding)"))>10
    page.locator(".avatar-option").filter(has_text="雪乃").click()
    expect(page.locator(".avatar-option").filter(has_text="雪乃")).to_have_attribute("aria-pressed","true")
    expect(page.get_by_role("button",name="确认保存")).to_be_enabled()
    page.wait_for_function("!document.querySelector('.avatar-grid[data-image-wait]')",timeout=2500)
    expect(page.locator(".account-privacy")).to_be_visible()
    assert float(page.locator(".account-privacy").evaluate("(e)=>parseFloat(getComputedStyle(e).padding)"))>10
    assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"horizontal overflow"
    page.get_by_role("button",name="取消",exact=True).click()
    expect(page.locator(".editor-paper")).to_have_count(0)
    page.get_by_role("button",name="注销我的账号…").click()
    expect(page.locator(".deletion-panel")).to_be_visible()
    assert float(page.locator(".deletion-panel").evaluate("(e)=>parseFloat(getComputedStyle(e).padding)"))>10
    page.get_by_role("button",name="暂不注销").click()

def check_article(page):
    page.goto(origin+"/articles/?slug=fixture",wait_until="domcontentloaded")
    expect(page.get_by_role("heading",name="浏览器测试文章")).to_be_visible()
    expect(page.locator(".article-actions")).to_have_css("display","flex")
    expect(page.locator(".article-comments .row").first).to_have_css("display","grid")
    expect(page.locator(".online-markdown blockquote")).to_be_visible()
    assert page.locator(".online-markdown blockquote").evaluate("(e)=>parseFloat(getComputedStyle(e).padding)")>5
    expect(page.locator(".article-comments textarea")).to_have_css("display","block")
    assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"article horizontal overflow"

def check_journey(page, width):
    page.goto(origin+"/",wait_until="domcontentloaded")
    page.wait_for_function("Boolean(window.swup)")
    # Click the real navigation controls, not direct URL shortcuts.
    for route,selector in [("/works/","#timeline-title"),("/quotes/","#char-filter"),("/club/","#character-tabs"),("/articles/",".journal-masthead")]:
        if width<1024:
            menu=page.locator("#nav-menu-panel")
            if "float-panel-closed" in (menu.get_attribute("class") or ""):
                page.get_by_role("button",name="Menu",exact=True).click()
            menu.locator(f'a[href="{route}"]').click()
        else:
            page.locator(f'#navbar a[href="{route}"]:visible').first.click()
        page.wait_for_url("**"+route)
        expect(page.locator(selector)).to_be_visible()
        page.wait_for_function("!document.documentElement.classList.contains('is-changing')")
        assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),route+" overflow"
        expect(page.locator("main")).to_have_css("opacity","1")
        if route=="/works/":
            page.get_by_role("button",name="原著书架 18 卷").click()
            expect(page.locator(".cover-frame img")).to_have_count(18)
            page.get_by_role("button",name="动画编年 41 话").click()
            expect(page.locator(".timeline-poster-stack img")).to_have_count(3)
        if route=="/quotes/":
            assert page.locator("#char-filter").evaluate("(e)=>getComputedStyle(e).display") in ("flex","grid")
        if route=="/club/":
            expect(page.locator("#character-tabs button")).to_have_count(3)
            page.locator("#character-tabs button").nth(1).click()
            expect(page.locator("#character-tabs button").nth(1)).to_have_attribute("aria-pressed","true")

def guest_fixture(route):
    parsed=urlsplit(route.request.url)
    if parsed.netloc==urlsplit(origin).netloc and parsed.path in ("/api/me","/api/my-activity"):
        route.fulfill(status=200,json={"user":None,"guest":True})
    else:
        fixture(route)

def check_guest(context):
    page=context.new_page()
    page.goto(origin+"/",wait_until="domcontentloaded")
    page.get_by_role("button",name="游客 · 登录").click()
    expect(page.locator(".auth-dialog")).to_be_visible()
    page.get_by_role("button",name="免费注册").click()
    expect(page.locator(".turnstile-challenge")).to_be_visible()
    assert float(page.locator(".turnstile-challenge").evaluate("(e)=>parseFloat(getComputedStyle(e).marginBottom)"))>0
    page.locator("#auth-email").fill("guest@example.invalid")
    expect(page.get_by_role("button",name="发送验证码")).to_be_disabled()
    assert page.locator(".auth-dialog").evaluate("(e)=>e.getBoundingClientRect().width<=innerWidth")
    page.get_by_role("button",name="返回登录").click()
    page.get_by_role("button",name="邮箱验证码").click()
    expect(page.get_by_role("button",name="发送验证码")).to_be_visible()
    page.get_by_role("button",name="关闭登录窗口").click()
    expect(page.locator(".auth-dialog")).to_have_count(0)

try:
  with sync_playwright() as pw:
    kwargs={"headless":True,"args":["--no-sandbox","--disable-gpu"]}
    if os.environ.get("BROWSER_EXECUTABLE"): kwargs["executable_path"]=os.environ["BROWSER_EXECUTABLE"]
    browser=pw.chromium.launch(**kwargs)
    for width,height in [(1365,900),(390,844),(360,760),(430,932)]:
      for theme in ["light","dark"]:
        context=browser.new_context(viewport={"width":width,"height":height},color_scheme=theme)
        context.add_init_script(f"localStorage.setItem('theme',{json.dumps(theme)})")
        context.route("**/*",fixture)
        page=context.new_page()
        page.set_default_timeout(15000)
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(origin+"/me/",wait_until="domcontentloaded")
        check_editor(page)
        # Actual soft navigation and history restoration, not a second direct URL.
        page.get_by_role("link",name="隐私政策 ↗").click()
        page.wait_for_url("**/privacy/")
        page.go_back()
        page.wait_for_url("**/me/")
        check_editor(page)
        check_article(page)
        if width in (1365,390):
            check_journey(page,width)
        assert not errors, errors
        print(f"PASS {width}×{height} {theme}: cold account, delayed images, back navigation, online article",flush=True)
        context.close()
    for width,height in [(1365,900),(390,844)]:
      for theme in ["light","dark"]:
        context=browser.new_context(viewport={"width":width,"height":height},color_scheme=theme)
        context.add_init_script(f"localStorage.setItem('theme',{json.dumps(theme)})")
        context.route("**/*",guest_fixture)
        check_guest(context)
        print(f"PASS {width}×{height} {theme}: guest login and registration layout",flush=True)
        context.close()
    browser.close()
finally:
  server.shutdown()
