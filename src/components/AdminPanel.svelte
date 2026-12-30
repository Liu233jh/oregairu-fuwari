<script>
 import {onMount} from 'svelte';
 import AdminUsers from './AdminUsers.svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 import {sharedRead,publishActivityChange} from '../scripts/shared-read';
 let user=null,data=null,loading=true,msg='',updated='',epoch=0;
 let guestbook=null,commissions=null,mutationMsg='',authGeneration=0;
 let pendingComments=new Set(),deletedComments=new Set(),publishingLocal=false;
 function clearPrivate(){data=null;guestbook=null;commissions=null;updated='';mutationMsg='';pendingComments=new Set();deletedComments=new Set()}
 function adoptUser(next){
  if(user?.id!==next?.id||user?.role!==next?.role){++authGeneration;clearPrivate()}
  user=next??null;
 }
 const stillActor=(who,generation)=>generation===authGeneration&&user?.id===who&&user?.role==='admin';
 const fmt=t=>{if(!t)return'';const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));if(isNaN(d))return String(t).slice(0,16).replace('T',' ');const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
 async function load(options={}){
  const id=++epoch;
  try{
   // Only the in-flight /me read is shared with the navigation. Never cache private dashboard data.
   const identity=await sharedRead('/api/me');if(id!==epoch)return;
   if(!identity||!('user' in identity))throw Error('session unavailable');
   adoptUser(identity.user);
   if(!user||user.role!=='admin'){msg='';return}
   const who=user.id;
   if(!options.skipCorrespondence)void loadCorrespondence(id,who);
   const r=await fetch('/api/admin/overview',{cache:'no-store'});if(id!==epoch)return;
   if(r.status===401||r.status===403){++epoch;adoptUser(null);loading=false;msg='登录状态已变化，请重新核对站长权限。';return}
   const d=await r.json();if(id!==epoch)return;
   if(!r.ok||d.error){msg=d.error||'后台暂时无法读取';return}
   if(d.viewerId!==who){++epoch;adoptUser(null);loading=false;msg='登录状态已变化，请刷新后重试。';return}
   // A previously started request may contain a just-deleted comment. Never revive it.
   const recentComments=d.recentComments.filter(c=>!deletedComments.has(c.id));
   const removed=d.recentComments.length-recentComments.length;
   data={...d,recentComments,stats:{...d.stats,comments:Math.max(0,d.stats.comments-removed)}};
   msg='';updated=new Date().toLocaleTimeString('zh-CN',{hour12:false});
  }catch{if(id===epoch)msg='暂时无法刷新，稍后再试'}
  finally{if(id===epoch)loading=false}
 }
 async function loadCorrespondence(id,who){
  const read=async(path)=>{try{const r=await fetch(path,{cache:'no-store'});return r.ok?await r.json():null}catch{return null}};
  const [g,c]=await Promise.all([read('/api/guestbook?summary=1'),read('/api/commissions?summary=1&admin=1')]);
  if(id===epoch&&user?.role==='admin'&&user?.id===who){
   if(g)guestbook=g;
   if(c)commissions=c;
  }
 }
 async function delComment(c){
  if(user?.role!=='admin'||pendingComments.has(c.id)||deletedComments.has(c.id)||!confirm('删除这条评论？'))return;
  const who=user.id,generation=authGeneration;
  pendingComments=new Set([...pendingComments,c.id]);mutationMsg='';
  try{
   const r=await fetch('/api/comments',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:c.id,userId:who})});
   if(!stillActor(who,generation))return;
   if(!r.ok){mutationMsg=r.status===409?'登录状态已变化，请刷新后重试。':'删除失败，请重试。';if(r.status===401||r.status===403||r.status===409)void load();return}
   ++epoch;
   deletedComments=new Set([...deletedComments,c.id]);
   if(data){
    const had=data.recentComments.some(x=>x.id===c.id);
    data={...data,recentComments:data.recentComments.filter(x=>x.id!==c.id),stats:{...data.stats,comments:Math.max(0,data.stats.comments-(had?1:0))}};
   }
   mutationMsg='';
   // Invalidate other tabs and personal activity as soon as the server confirms.
   // The local event must not start a second refresh for this mutation.
   publishingLocal=true;try{publishActivityChange()}catch{}finally{publishingLocal=false}
   void load({skipCorrespondence:true});
  }catch{if(stillActor(who,generation))mutationMsg='删除失败，请重试。'}
  finally{
   if(stillActor(who,generation)){const next=new Set(pendingComments);next.delete(c.id);pendingComments=next}
  }
 }
 onMount(()=>{
  const timer=setInterval(()=>{if(!document.hidden&&user?.role==='admin')load()},30000);
  const auth=e=>{++epoch;adoptUser(e.detail?.user??null);load()};
  const profile=e=>{const next=e.detail?.user;if(user&&next?.id===user.id){user={...user,nickname:next.nickname,avatarUrl:next.avatarUrl};load()}};
  const visible=()=>{if(!document.hidden)load()};
  const activity=()=>{if(!publishingLocal&&!document.hidden&&user?.role==='admin')void load()};
  window.addEventListener('oregairu:auth',auth);window.addEventListener('oregairu:profile',profile);window.addEventListener('oregairu:activity-changed',activity);
  document.addEventListener('visibilitychange',visible);load();
  return()=>{++epoch;++authGeneration;clearInterval(timer);window.removeEventListener('oregairu:auth',auth);window.removeEventListener('oregairu:profile',profile);window.removeEventListener('oregairu:activity-changed',activity);document.removeEventListener('visibilitychange',visible)};
 });
 $: cards=data?[
  ['注册用户',data.stats.users,'❄'],['已发布文章',data.stats.articles,'✎'],['草稿',data.stats.drafts,'✎'],
  ['评论',data.stats.comments,'✦'],['点赞',data.stats.likes,'♥'],['收藏',data.stats.favorites,'★'],
 ]:[];
</script>
{#if loading}
 <section class="card-base p-10 text-center opacity-60" style="border-radius:var(--radius-large)">加载中… ❄</section>
{:else if msg&&!user}<section class="card-base p-8 text-center"><p class="msg" role="alert">{msg}</p><button class="primary mt-4" on:click={load}>重试</button></section>
{:else if !user||user.role!=='admin'}
 <section class="card-base p-10 text-center" style="border-radius:var(--radius-large)">
  <p class="text-4xl mb-3">❄</p>
  <h1 class="text-xl font-bold">站长专用入口</h1>
  <p class="opacity-60 mt-2">{user?(user.adminMfaRequired?'请先完成管理员二次验证。':'当前账号没有站长权限。请在导航栏退出后换用授权邮箱。'):'请使用本站已获站长权限的账号登录。正式站与体验服账号相互独立；新注册账号须经服务端授权后才能进入后台。'}</p>
  {#if user?.adminMfaRequired}<div class="gate-actions"><a class="primary" href="/me/security/">完成站长二次验证</a></div>{/if}
  {#if !user}<div class="gate-actions"><button class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录站长账号</button><button class="ghost" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login',{detail:{mode:'register'}}))}>首次注册</button></div>{/if}
  <a class="back" href="/">← 回首页</a>
 </section>
{:else if data}
 <section class="card-base p-5 md:p-8" style="border-radius:var(--radius-large)">
  <div class="flex items-center justify-between flex-wrap gap-3">
   <div class="admin-ident"><MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="3.3rem" eager={true}/><div><h1 class="text-2xl md:text-3xl font-bold">站长后台</h1><p class="opacity-60 mt-1 text-sm">{user.email} · 管理员{#if updated} · 更新于 {updated}{/if}</p></div></div>
   <div class="flex gap-2">
    <a class="ghost" href="/admin/">✎ 写文章</a>
    <a class="ghost" href="/me/security/">账号安全</a>
    <button class="primary" on:click={load}>刷新</button>
   </div>
  </div>
  {#if msg}<p class="msg" role="alert">{msg}</p>{/if}
  {#if mutationMsg}<p class="msg" role="alert">{mutationMsg}</p>{/if}
  <div class="grid grid-cols-2 md:grid-cols-3 gap-3 mt-6">
   {#each cards as [label,n,icon]}
    <div class="stat"><span class="icon">{icon}</span><b>{n}</b><small>{label}</small></div>
   {/each}
  </div>

  <h2 class="h">部室通信管理</h2>
  <div class="management-links">
   <a href="/guestbook/?view=reports"><div><strong>公开留言簿</strong><small>举报、置顶、精选与内容管理</small></div><span>{guestbook?guestbook.reports+' 条待处理举报':'打开管理'} ↗</span></a>
   <a href="/admin/commissions/"><div><strong>私密委托箱</strong><small>查收来信、回复、处理与结案</small></div><span>{commissions?commissions.pending+' 封待处理':'打开信箱'} ↗</span></a>
  </div>
  <h2 class="h">点赞排行</h2>
  {#each data.topLiked as t}
   <div class="row"><span class="truncate">{t.slug}</span><span class="badge">♥ {t.n}</span></div>
  {/each}
  {#if !data.topLiked.length}<p class="empty">还没有点赞</p>{/if}

  <h2 class="h">最近评论 <span class="sub">{data.recentComments.length} 条</span></h2>
  {#each data.recentComments as c (c.id)}
   <div class="row items-start">
    <span class="min-w-0">
     <span class="admin-author"><MemberAvatar avatarUrl={c.avatarUrl} nickname={c.nickname} size="1.6rem"/><b>{c.nickname||'访客'}</b></span> <small class="opacity-50">{fmt(c.created_at)} · {c.slug}</small>
     <span class="block mt-0.5 break-words">{c.content}</span>
    </span>
    <button class="ghost small danger flex-none" disabled={pendingComments.has(c.id)} aria-busy={pendingComments.has(c.id)} on:click={()=>delComment(c)}>{pendingComments.has(c.id)?'删除中…':'删除'}</button>
   </div>
  {/each}
  {#if !data.recentComments.length}<p class="empty">还没有评论</p>{/if}

  <h2 class="h">在线文章 <span class="sub">{data.articles.length} 篇</span></h2>
  {#each data.articles as a}
   <div class="row">
    <span class="min-w-0"><b class="truncate block">{a.title}</b><small class="opacity-50">{a.slug}</small></span>
    <span class="badge" class:draft={a.status!=='published'}>{a.status==='published'?'已发布':'草稿'}</span>
   </div>
  {/each}
  {#if !data.articles.length}<p class="empty">还没有在线文章</p>{/if}

  {#key user.id}
   <AdminUsers actorId={user.id} on:deleted={()=>{
    if(data)data={...data,stats:{...data.stats,users:Math.max(0,data.stats.users-1)}};
    publishingLocal=true;try{publishActivityChange()}finally{publishingLocal=false}
    void load();
   }}/>
  {/key}
 </section>
{:else}
 <section class="card-base p-8 text-center"><h1 class="text-xl font-bold">站长后台暂不可读</h1><p class="msg">{msg||'暂时无法读取站长数据。'}</p><button class="primary mt-4" on:click={load}>重试</button></section>
{/if}
<style>
 .admin-ident,.admin-user,.admin-author{display:flex;align-items:center;gap:.5rem;min-width:0}.admin-ident p,.admin-user span,.admin-author b{overflow-wrap:anywhere}.admin-author{display:inline-flex;vertical-align:middle}.admin-user small{display:block}
 .management-links{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem}
 .management-links a{display:flex;justify-content:space-between;align-items:center;gap:.5rem;border:1px solid var(--line-divider);border-radius:var(--r-lg);padding:.85rem;background:color-mix(in oklab,var(--primary) 5%,var(--card-bg))}
 .management-links a:hover{border-color:var(--primary)}.management-links strong{display:block}.management-links small{display:block;opacity:.7;font-size:.72rem}
 .management-links a>span{font-weight:700;font-size:.78rem;color:var(--accent-ink);flex:none}
 @media(max-width:700px){.management-links{grid-template-columns:1fr}}
 .gate-actions{display:flex;justify-content:center;gap:.6rem;flex-wrap:wrap;margin-top:1rem}
 .back{display:inline-block;margin-top:1rem;font-weight:700;color:var(--accent-ink)}
 .primary{padding:.6rem 1.2rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.97)}
 .ghost{padding:.6rem 1.1rem;border-radius:var(--r-sm);font-weight:700;background:var(--btn-regular-bg);transition:.15s;display:inline-block}
 .ghost:hover{color:var(--accent-ink)}
 .ghost:disabled{opacity:.55;cursor:wait}.ghost.small{padding:.35rem .8rem;font-size:.85rem} .ghost.danger:hover{color:var(--c-pink-dark)}
 .msg{color:var(--c-pink-dark);font-size:.9rem;margin-top:.6rem}
 .stat{display:flex;flex-direction:column;align-items:center;gap:.1rem;padding:1.1rem .5rem;border-radius:var(--r-lg);background:var(--btn-regular-bg);transition:.18s}
 .stat:hover{transform:translateY(-2px);box-shadow:var(--sh-blue-sm)}
 .stat .icon{font-size:1.2rem;color:var(--accent-ink)} .stat b{font-size:1.7rem;line-height:1.1;font-variant-numeric:tabular-nums} .stat small{opacity:.55;font-weight:700}
 .h{font-weight:800;font-size:1.1rem;margin:2rem 0 .6rem} .h .sub{font-size:.85rem;font-weight:400;opacity:.5}
 .row{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.75rem .4rem;border-bottom:1px solid var(--line-divider)}
 
 .badge{font-size:.72rem;font-weight:800;padding:.2rem .6rem;border-radius:9999px;color:var(--action-fg);background:var(--action-bg);flex:none}
 .badge.draft{background:var(--btn-regular-bg);color:var(--base-text)}
 .empty{opacity:.5;padding:1rem 0;text-align:center}
</style>
