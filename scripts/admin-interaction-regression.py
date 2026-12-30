"""Real-browser stateful synthetic tests; no external network or real account writes."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
import os,json,time
root=Path(__file__).resolve().parent.parent/'dist/client'
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(H,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
admin={'id':1,'role':'admin','nickname':'站长测试','email':'admin@example.invalid','avatarUrl':'/avatars/club.webp'}
row={'id':88,'user_id':2,'nickname':'样例用户','slug':'season-1','content':'需要删除的测试评论','created_at':'2026-12-30 00:00:00','avatarUrl':'/avatars/yui.webp'}
member={'id':2,'nickname':'样例用户','email':'fixture@example.invalid','role':'user','protected':False,'verified':True,'createdAt':'2026-12-30','avatarUrl':'/avatars/yui.webp'}
posts=[{'id':1,'slug':'fixture-published','title':'已发布样例','description':'公开','tags':'测试','content':'正文','status':'published','revision':1,'created_at':'2026-12-30 00:00:00'},{'id':2,'slug':'fixture-draft','title':'草稿样例','description':'私有','tags':'测试','content':'草稿','status':'draft','revision':1,'created_at':'2026-12-30 00:00:00'}]
state={'comments':[row],'users':[member],'deletedComment':0,'deletedUser':0,'identity':admin,'liked':False}
def fixture(route):
 p=urlsplit(route.request.url)
 if p.netloc!=urlsplit(origin).netloc:
  route.abort();return
 if not p.path.startswith('/api/'):
  route.continue_();return
 if p.path=='/api/me':d={'user':state['identity']}
 elif p.path=='/api/auth/logout':state['identity']=None;d={'ok':True}
 elif p.path=='/api/auth/password':state['identity']=member;d={'user':member}
 elif p.path=='/api/comments' and route.request.method=='GET':d={'user':state['identity'],'comments':state['comments'],'liked':state['liked'],'likes':int(state['liked']),'favorited':False,'favorites':0}
 elif p.path=='/api/react':
  b=route.request.post_data_json;assert b['userId']==2;state['liked']=b['active'];d={'active':state['liked'],'likes':int(state['liked']),'favorites':0}
 elif p.path=='/api/admin/overview':
  d={'viewerId':1,'stats':{'users':1+len(state['users']),'articles':1,'drafts':1,'comments':len(state['comments']),'likes':1,'favorites':2},'recentComments':state['comments'],'recentUsers':state['users'],'topLiked':[{'slug':'season-1','n':1}],'articles':posts,'topFavorites':[{'target_type':'post','slug':'article:fixture-published','n':1},{'target_type':'quote','slug':'q0001','n':1}]}
 elif p.path=='/api/admin/posts':d={'articles':posts}
 elif p.path=='/api/admin/writing-drafts':d={'drafts':[],'max':30}
 elif p.path=='/api/comments' and route.request.method=='DELETE':
  assert route.request.post_data_json=={'id':88,'userId':1}
  state['comments']=[];state['deletedComment']+=1;d={'ok':True}
 elif p.path=='/api/admin/users':
  if route.request.method=='POST':
   b=route.request.post_data_json;assert b['targetId']==2 and b['expectedActorId']==1 and b['confirmation']=='删除账号' and b['code']=='123456'
   state['users']=[];state['deletedUser']+=1;d={'ok':True,'deleted':True,'targetId':2,'actorId':1}
  else:d={'actorId':1,'users':state['users'],'nextBefore':None,'mfaReady':True}
 elif p.path=='/api/guestbook':d={'reports':0}
 elif p.path=='/api/commissions':d={'pending':0}
 elif p.path=='/api/site-stats':d={'status':'ready','pageviews':321,'visits':123,'updatedAt':'2026-12-30T16:00:00Z'}
 else:d={}
 route.fulfill(status=200,json=d,headers={'Cache-Control':'no-store'})
with sync_playwright() as p:
 kwargs={'headless':True,'args':['--no-sandbox','--disable-gpu']}
 if os.environ.get('BROWSER_EXECUTABLE'):kwargs['executable_path']=os.environ['BROWSER_EXECUTABLE']
 browser=p.chromium.launch(**kwargs)
 for width,height in [(1440,900),(390,844)]:
  state.update(comments=[row],users=[member],deletedComment=0,deletedUser=0,identity=admin,liked=False)
  ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
  ctx.route('**/*',fixture);page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  page.goto(origin+'/admin/panel/');expect(page.get_by_text('需要删除的测试评论')).to_be_visible(timeout=12000)
  # Each statistic is an actual control, not a decorative card. Clicking
  # filters or jumps to the exact destination without a reload.
  def shortcut(label,destination):
   page.get_by_role('button',name=label,exact=False).first.click()
   expect(page.locator('#'+destination)).to_be_focused()
  shortcut('已发布文章 1','admin-articles')
  expect(page.locator('#admin-articles').get_by_text('已发布样例')).to_be_visible()
  expect(page.locator('#admin-articles').get_by_text('草稿样例')).to_have_count(0)
  shortcut('草稿 1','admin-articles')
  expect(page.locator('#admin-articles').get_by_text('草稿样例')).to_be_visible()
  expect(page.locator('#admin-articles').get_by_text('已发布样例')).to_have_count(0)
  shortcut('点赞 1','admin-likes')
  expect(page.locator('#admin-likes a')).to_have_attribute('href','/posts/season-1/')
  shortcut('收藏 2','admin-favorites')
  expect(page.locator('#admin-favorites').get_by_role('link',name='已发布样例 ↗')).to_have_attribute('href','/articles/?slug=fixture-published')
  expect(page.locator('#admin-favorites').get_by_role('link',name='语录 q0001 ↗')).to_have_attribute('href','/quotes/?quote=q0001')
  shortcut('评论 1','admin-comments')

  page.get_by_role('button',name='删除',exact=True).click();expect(page.get_by_text('需要删除的测试评论')).to_have_count(0)
  assert state['deletedComment']==1
  expect(page.get_by_text('还没有评论')).to_be_visible()
  shortcut('注册用户 2','admin-users');expect(page.get_by_text('fixture@example.invalid')).to_be_visible()
  page.get_by_role('button',name='删除账号',exact=True).click()
  expect(page.get_by_role('button',name='永久删除此账号')).to_be_disabled()
  page.get_by_label('删除原因（仅记录管理分类）').select_option('duplicate')
  page.get_by_label('输入“删除账号”确认').fill('删除账号')
  page.get_by_label('输入验证器的最新六位动态验证码').fill('123456')
  page.get_by_role('button',name='永久删除此账号').click()
  expect(page.get_by_text('账号已删除，原会话和关联资料已清理。该邮箱仍可重新注册。')).to_be_visible()
  expect(page.get_by_text('fixture@example.invalid')).to_have_count(0)
  assert state['deletedUser']==1
  shortcut('草稿 1','admin-articles')
  page.locator('#admin-articles').get_by_role('link',name='管理全部 ↗').click()
  page.wait_for_url('**/admin/?status=draft#saved-articles')
  expect(page.locator('#saved-articles').get_by_text('草稿样例',exact=True)).to_be_visible(timeout=12000)
  expect(page.locator('#saved-articles').get_by_text('已发布样例',exact=True)).to_have_count(0)
  page.goto(origin+'/admin/panel/')
  shortcut('已发布文章 1','admin-articles')
  page.locator('#admin-articles').get_by_role('link',name='编辑 ↗').click()
  page.wait_for_url('**/admin/?edit=fixture-published')
  expect(page.get_by_label('文章标题')).to_have_value('已发布样例',timeout=12000)
  assert not errors,errors
  page.goto(origin+'/about/#site-statistics');expect(page.get_by_text('321',exact=True)).to_be_visible(timeout=12000)
  assert page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth+2')
  print(f'PASS {width}x{height} all six admin shortcuts, article deep links, administrator deletion, typed OTP, stats and no horizontal overflow')
  ctx.close()
 # Two same-origin tabs share authentication and activity, not fabricated cross-device push.
 state.update(identity=member,liked=False,comments=[])
 ctx=browser.new_context(viewport={'width':1365,'height':900})
 ctx.route('**/*',fixture)
 first=ctx.new_page();second=ctx.new_page()
 for tab in [first,second]:
  tab.goto(origin+'/posts/season-1/')
  expect(tab.get_by_role('button',name='点赞文章')).to_be_enabled(timeout=12000)
 first.get_by_role('button',name='点赞文章').click()
 expect(first.get_by_role('button',name='取消文章点赞')).to_be_visible()
 expect(second.get_by_role('button',name='取消文章点赞')).to_be_visible(timeout=10000)
 first.get_by_role('button',name='样例用户',exact=True).click()
 first.get_by_role('button',name='退出当前设备').click()
 expect(first.get_by_role('button',name='游客 · 登录')).to_be_visible()
 expect(second.get_by_role('button',name='游客 · 登录')).to_be_visible(timeout=10000)
 expect(second.get_by_text('登录后参与讨论')).to_be_visible()
 first.get_by_role('button',name='游客 · 登录').click()
 first.locator('#auth-email').fill('fixture@example.invalid')
 first.locator('#auth-password').fill('synthetic-password')
 first.locator('dialog[open]').get_by_role('button',name='登录',exact=True).click()
 expect(first.get_by_role('button',name='样例用户',exact=True)).to_be_visible(timeout=10000)
 expect(second.get_by_role('button',name='样例用户',exact=True)).to_be_visible(timeout=10000)
 print('PASS cross-tab like, logout and signed-in identity across two browser tabs')
 ctx.close()
 browser.close()
