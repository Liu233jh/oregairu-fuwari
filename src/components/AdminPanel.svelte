<script>
 import {onMount,tick} from 'svelte';
 import AdminUsers from './AdminUsers.svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 import {sharedRead,publishActivityChange} from '../scripts/shared-read';
 export let staticPosts={};
 let userManager,articleFilter='all',activeSection='';
 let user=null,data=null,loading=true,msg='',updated='',epoch=0;
 let guestbook=null,commissions=null,mutationMsg='',authGeneration=0;
 let pendingComments=new Set(),deletedComments=new Set(),publishingLocal=false;
 function clearPrivate(){activeSection='';articleFilter='all';data=null;guestbook=null;commissions=null;updated='';mutationMsg='';pendingComments=new Set();deletedComments=new Set()}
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
 async function jump(id,filter='all'){
  if(!user||user.role!=='admin')return;
  activeSection=id;
  if(id==='admin-articles')articleFilter=filter;
  if(id==='admin-users')userManager?.open();
  await tick();
  const target=document.getElementById(id);
  if(!target)return;
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }
 function targetInfo(slug,type='post'){
  if(type==='quote')return {label:'语录 '+slug,href:'/quotes/?quote='+encodeURIComponent(slug)};
  if(String(slug).startsWith('article:')){
   const key=slug.slice(8),a=data?.articles?.find(x=>x.slug===key);
   return {label:a?.title||key,href:a?.status==='published'?'/articles/?slug='+encodeURIComponent(key):null};
  }
  return staticPosts[slug]?{label:staticPosts[slug].title,href:staticPosts[slug].href}:{label:slug,href:null};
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
  ['注册用户',data.stats.users,'❄','admin-users','all','管理成员'],['已发布文章',data.stats.articles,'✎','admin-articles','published','查看已发布'],['草稿',data.stats.drafts,'✎','admin-articles','draft','查看草稿'],
  ['评论',data.stats.comments,'✦','admin-comments','all','管理评论'],['点赞',data.stats.likes,'♥','admin-likes','all','查看排行'],['收藏',data.stats.favorites,'★','admin-favorites','all','查看排行'],
 ]:[];
 $: filteredArticles=(data?.articles||[]).filter(a=>articleFilter==='all'||a.status===articleFilter);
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
  <div class="stat-grid" id="admin-shortcuts" tabindex="-1" aria-label="站点数据与管理快捷入口">
   {#each cards as [label,n,icon,id,filter,hint]}
    <button type="button" class="stat" class:chosen={activeSection===id&&(id!=='admin-articles'||articleFilter===filter)} aria-label={label+' '+n+'，'+hint} aria-controls={id} on:click={()=>jump(id,filter)}>
     <span class="stat-top"><span class="icon" aria-hidden="true">{icon}</span><svg class="stat-arrow" aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg></span>
     <span class="stat-main"><b>{n}</b><small>{label}</small></span>
     <span class="stat-hint">{hint}</span>
    </button>
   {/each}
  </div>

  <h2 class="h">部室通信管理</h2>
  <div class="management-links">
   <a href="/guestbook/?view=reports"><div><strong>公开留言簿</strong><small>举报、置顶、精选与内容管理</small></div><span>{typeof guestbook?.reports==='number'?guestbook.reports+' 条待处理举报':'打开管理'} ↗</span></a>
   <a href="/admin/commissions/"><div><strong>私密委托箱</strong><small>查收来信、回复、处理与结案</small></div><span>{typeof commissions?.pending==='number'?commissions.pending+' 封待处理':'打开信箱'} ↗</span></a>
  </div>
  <section class="admin-destination" id="admin-likes" tabindex="-1" aria-label="点赞排行">
   <div class="section-heading"><h2 class="h">点赞排行</h2><button class="back-shortcut" on:click={()=>jump('admin-shortcuts')}>↑ 快捷入口</button></div>
   {#each data.topLiked as t}
    {@const info=targetInfo(t.slug)}
    <div class="row">{#if info.href}<a class="rank-link" href={info.href}>{info.label} ↗</a>{:else}<span class="min-w-0 break-words">{info.label}</span>{/if}<span class="badge">♥ {t.n}</span></div>
   {/each}
   {#if !data.topLiked.length}<p class="empty">还没有点赞</p>{/if}
  </section>
  <section class="admin-destination" id="admin-favorites" tabindex="-1" aria-label="收藏排行">
   <div class="section-heading"><h2 class="h">收藏排行 <span class="sub">文章 / 语录</span></h2><button class="back-shortcut" on:click={()=>jump('admin-shortcuts')}>↑ 快捷入口</button></div>
   {#each (data.topFavorites||[]) as t}
    {@const info=targetInfo(t.slug,t.target_type)}
    <div class="row">{#if info.href}<a class="rank-link" href={info.href}>{info.label} ↗</a>{:else}<span class="min-w-0 break-words">{info.label}</span>{/if}<span class="badge">★ {t.n}</span></div>
   {/each}
   {#if !data.topFavorites?.length}<p class="empty">还没有收藏</p>{/if}
  </section>
  <section class="admin-destination" id="admin-comments" tabindex="-1" aria-label="最近评论">
   <div class="section-heading"><h2 class="h">最近评论 <span class="sub">{data.recentComments.length} 条</span></h2><button class="back-shortcut" on:click={()=>jump('admin-shortcuts')}>↑ 快捷入口</button></div>
   {#each data.recentComments as c (c.id)}
    {@const info=targetInfo(c.slug)}
    <div class="row items-start">
     <span class="min-w-0">
      <span class="admin-author"><MemberAvatar avatarUrl={c.avatarUrl} nickname={c.nickname} size="1.6rem"/><b>{c.nickname||'访客'}</b></span> <small class="opacity-50">{fmt(c.created_at)} · {#if info.href}<a class="rank-link" href={info.href}>{info.label} ↗</a>{:else}{info.label}{/if}</small>
      <span class="block mt-0.5 break-words">{c.content}</span>
     </span>
     <button class="ghost small danger flex-none" disabled={pendingComments.has(c.id)} aria-busy={pendingComments.has(c.id)} on:click={()=>delComment(c)}>{pendingComments.has(c.id)?'删除中…':'删除'}</button>
    </div>
   {/each}
   {#if !data.recentComments.length}<p class="empty">还没有评论</p>{/if}
  </section>
  <section class="admin-destination" id="admin-articles" tabindex="-1" aria-label="在线文章">
   <div class="section-heading"><h2 class="h">在线文章 <span class="sub">{filteredArticles.length} 篇</span></h2><button class="back-shortcut" on:click={()=>jump('admin-shortcuts')}>↑ 快捷入口</button></div>
   <div class="article-filters" aria-label="文章状态">{#each [['all','全部'],['published','已发布'],['draft','草稿']] as [key,label]}<button type="button" class="ghost small" aria-pressed={articleFilter===key} on:click={()=>articleFilter=key}>{label}</button>{/each}<a class="rank-link" href={'/admin/?status='+articleFilter+'#saved-articles'}>管理全部 ↗</a></div>
   {#each filteredArticles as a}
    <div class="row">
     <span class="min-w-0"><b class="truncate block">{a.title}</b><small class="opacity-50">{a.slug}</small></span>
     <span class="article-row-actions"><span class="badge" class:draft={a.status!=='published'}>{a.status==='published'?'已发布':'草稿'}</span><a class="ghost small" href={'/admin/?edit='+encodeURIComponent(a.slug)}>编辑 ↗</a></span>
    </div>
   {/each}
   {#if !filteredArticles.length}<p class="empty">{articleFilter==='draft'?'还没有草稿':articleFilter==='published'?'还没有已发布文章':'还没有在线文章'}</p>{/if}
  </section>

  {#key user.id}
   <AdminUsers bind:this={userManager} actorId={user.id} on:deleted={()=>{
    if(data)data={...data,stats:{...data.stats,users:Math.max(0,data.stats.users-1)}};
    publishingLocal=true;try{publishActivityChange()}finally{publishingLocal=false}
    void load();
   }}/>
  {/key}
  <button class="back-shortcut mt-4" on:click={()=>jump('admin-shortcuts')}>↑ 返回快捷入口</button>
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
 .stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem;margin-top:1.3rem;scroll-margin-top:6rem}
 .stat{display:grid;text-align:left;gap:.4rem;min-width:0;padding:.8rem .9rem;border:1px solid var(--line-divider);border-radius:var(--r-lg);background:var(--btn-regular-bg);transition:background .16s,border-color .16s,transform .16s;cursor:pointer}
 .stat:hover,.stat.chosen{border-color:var(--accent-ink);background:color-mix(in oklab,var(--primary) 10%,var(--card-bg))}
 .stat:active{transform:scale(.98)}.stat:focus-visible{outline:2px solid var(--accent-ink);outline-offset:3px}
 .stat-top,.stat-main{display:flex;align-items:center;justify-content:space-between;gap:.55rem}.stat .icon,.stat-arrow{color:var(--accent-ink);font-size:1rem;font-weight:700}
 .stat b{font-size:1.8rem;line-height:1;font-variant-numeric:tabular-nums}.stat small{color:var(--text-75);font-weight:750;text-align:right;line-height:1.35;font-size:.83rem}.stat-hint{color:var(--accent-ink);font-size:.7rem;font-weight:650}
 .admin-destination,.stat-grid,:global(#admin-users){scroll-margin-top:6rem;outline:none}
 .section-heading{display:flex;align-items:baseline;justify-content:space-between;gap:.5rem}.section-heading .h{margin:1.5rem 0 .65rem}
 .back-shortcut,.rank-link{color:var(--accent-ink);font-size:.78rem;font-weight:700;cursor:pointer}.rank-link{overflow-wrap:anywhere}.rank-link:hover,.back-shortcut:hover{text-decoration:underline}
 .article-filters,.article-row-actions{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap}.article-row-actions{flex:none}.article-filters [aria-pressed=true]{background:var(--action-bg);color:var(--action-fg)}
 @media(max-width:640px){.stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.stat{padding:.8rem .7rem}.stat b{font-size:1.55rem}.stat small{font-size:.74rem}.article-row-actions{justify-content:flex-end}}
 @media(prefers-reduced-motion:reduce){.stat{transition:none}}
 .h{font-weight:800;font-size:1.1rem;margin:2rem 0 .6rem} .h .sub{font-size:.85rem;font-weight:400;opacity:.5}
 .row{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.75rem .4rem;border-bottom:1px solid var(--line-divider)}
 
 .badge{font-size:.72rem;font-weight:800;padding:.2rem .6rem;border-radius:9999px;color:var(--action-fg);background:var(--action-bg);flex:none}
 .badge.draft{background:var(--btn-regular-bg);color:var(--base-text)}
 .empty{opacity:.5;padding:1rem 0;text-align:center}
</style>
