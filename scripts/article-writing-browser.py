"""Actual compiled UI + Pages Functions + isolated SQLite, no live site mutation."""
from pathlib import Path
from subprocess import Popen,PIPE
from playwright.sync_api import sync_playwright,expect
import os,time,json
ROOT=Path(__file__).resolve().parent.parent
server=Popen(['node',str(ROOT/'scripts/article-writing-fixture.mjs')],cwd=ROOT,stdout=PIPE,text=True)
origin=server.stdout.readline().strip();assert origin.startswith('http://127.0.0.1:')
def local_only(route):
 if route.request.url.startswith(origin+'/'):route.continue_()
 else:route.abort()
def fill(page,slug,title,body):
 page.get_by_label('文章标题').fill(title)
 page.get_by_label('文章链接 slug').fill(slug)
 page.get_by_label('标签',exact=True).fill('测试,验证')
 page.get_by_label('文章简介').fill('仅隔离环境测试')
 page.get_by_label('Markdown 正文').fill(body)
def expect_count(page,selector,n):expect(page.locator(selector)).to_have_count(n)
try:
 with sync_playwright() as pw:
  options={'headless':True,'args':['--no-sandbox','--disable-gpu']}
  if os.environ.get('BROWSER_EXECUTABLE'):options['executable_path']=os.environ['BROWSER_EXECUTABLE']
  browser=pw.chromium.launch(**options)
  for width,height in [(1365,900),(390,844)]:
   admin=browser.new_context(viewport={'width':width,'height':height})
   admin.add_cookies([{'name':'session','value':'1'*64,'url':origin}])
   admin.route('**/*',local_only);editor=admin.new_page();editor.on('dialog',lambda d:d.accept())
   reader=browser.new_context(viewport={'width':width,'height':height});reader.route('**/*',local_only)
   listPage=reader.new_page();listPage.goto(origin+'/articles/',wait_until='domcontentloaded')
   expect(listPage.get_by_role('button',name='站长新文')).to_be_visible();listPage.get_by_role('button',name='站长新文').click()
   slug='test-writing-'+str(width);title='测试写作 '+str(width);body='## 真实预览标题\n\n**强调文字**\n\n- 第一项\n- 第二项\n\n> 引用\n\n| 表头 | 内容 |\n| --- | --- |\n| 甲 | 乙 |'
   editor.goto(origin+'/admin/',wait_until='domcontentloaded');expect(editor.get_by_role('heading',name='✎ 在线编辑器')).to_be_visible(timeout=12000)
   # automatic draft and recovery after reload
   fill(editor,slug,title,body);expect(editor.get_by_text('恢复稿已同步',exact=False).first).to_be_visible(timeout=10000)
   editor.get_by_role('button',name='预览',exact=True).click();expect(editor.locator('.preview .online-markdown h2')).to_have_text('真实预览标题');expect(editor.locator('.preview .online-markdown strong')).to_have_text('强调文字');expect(editor.locator('.preview table')).to_be_visible()
   preview_html=editor.locator('.preview .online-markdown').inner_html()
   editor.reload(wait_until='domcontentloaded');expect(editor.get_by_role('button',name='恢复',exact=True)).to_be_visible(timeout=12000);editor.get_by_role('button',name='恢复',exact=True).click();expect(editor.get_by_label('Markdown 正文')).to_have_value(body)
   editor.get_by_role('button',name='存草稿',exact=True).click();expect(editor.get_by_text('草稿已保存',exact=False)).to_be_visible(timeout=12000)
   assert listPage.request.get(origin+'/api/articles?slug='+slug).status==404
   editor.get_by_role('button',name='发布文章',exact=True).click();expect(editor.get_by_text('已发布：',exact=False)).to_be_visible(timeout=12000)
   expect(editor.get_by_role('button',name='更新已发布文章')).to_be_enabled(timeout=12000)
   public=listPage.request.get(origin+'/api/articles?slug='+slug);assert public.ok
   etag=public.headers['etag'];assert listPage.request.get(origin+'/api/articles?slug='+slug,headers={'If-None-Match':etag}).status==304
   assert any(x['slug']==slug for x in listPage.request.get(origin+'/api/search-articles?q='+slug.replace('test-writing-','测试写作%20')).json()['items'])
   # Independent browser context has no localStorage message; active polling must update automatically.
   expect(listPage.get_by_text(title,exact=True)).to_be_visible(timeout=22000)
   listPage.get_by_text(title,exact=True).click();listPage.wait_for_url('**/articles/?slug='+slug)
   expect(listPage.locator('.online-markdown h2')).to_have_text('真实预览标题')
   assert listPage.locator('.online-markdown').inner_html()==preview_html
   editor.get_by_label('Markdown 正文').fill(body+'\n\n修改已发布正文')
   editor.get_by_role('button',name='更新已发布文章').click();expect(editor.get_by_text('已发布：',exact=False)).to_be_visible()
   expect(listPage.get_by_text('修改已发布正文',exact=True)).to_be_visible(timeout=22000)
   editor.get_by_role('button',name='版本历史').click();expect(editor.get_by_role('button',name='版本 1 · '+title,exact=False)).to_be_visible()
   assert editor.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+2')
   editor.get_by_role('button',name='转为草稿（下架）').click();expect(editor.get_by_text('草稿已保存',exact=False)).to_be_visible()
   expect(listPage.get_by_text('该文章不存在或已下架。')).to_be_visible(timeout=22000)
   editor.get_by_role('region',name='已保存文章').get_by_role('button',name='删除',exact=True).click();expect(editor.get_by_text('文章已删除',exact=False)).to_be_visible()
   assert listPage.request.get(origin+'/api/articles?slug='+slug).status==404
   print(f'PASS {width}x{height}: autosave/recovery, Markdown equivalence, draft privacy, publish, independent-reader polling, edit/history/unpublish/delete',flush=True)
   reader.close();admin.close()
  browser.close()
finally:
 server.terminate();server.wait(timeout=5)
