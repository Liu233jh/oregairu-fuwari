<script>
 import {onMount} from 'svelte';
 let user=null,data=null,loading=true,msg='',updated='';
 const fmt=t=>{if(!t)return'';const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));if(isNaN(d))return String(t).slice(0,16).replace('T',' ');const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
 async function load(){
  try{
   user=(await(await fetch('/api/me',{cache:'no-store'})).json()).user;
   if(!user||user.role!=='admin'){data=null;loading=false;return}
   const d=await(await fetch('/api/admin/overview',{cache:'no-store'})).json();
   if(d.error){data=null;msg=d.error}else{data=d;msg='';updated=new Date().toLocaleTimeString('zh-CN',{hour12:false})}
  }catch{msg='加载失败，稍后再试'}
  loading=false;
 }
 async function delComment(c){if(!confirm('删除这条评论？'))return;await fetch('/api/comments',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:c.id})});await load()}
 onMount(()=>{const timer=setInterval(()=>{if(!document.hidden&&user?.role==='admin')load()},30000);const auth=e=>{user=e.detail?.user??null;if(!user||user.role!=='admin')data=null;load()};const visible=()=>{if(!document.hidden)load()};window.addEventListener('oregairu:auth',auth);document.addEventListener('visibilitychange',visible);load();return()=>{clearInterval(timer);window.removeEventListener('oregairu:auth',auth);document.removeEventListener('visibilitychange',visible)}})
 $: cards=data?[
  ['注册用户',data.stats.users,'❄'],['已发布文章',data.stats.articles,'✎'],['草稿',data.stats.drafts,'✎'],
  ['评论',data.stats.comments,'✦'],['点赞',data.stats.likes,'♥'],['收藏',data.stats.favorites,'★'],
 ]:[];
</script>
{#if loading}
 <section class="card-base p-10 text-center opacity-60" style="border-radius:var(--radius-large)">加载中… ❄</section>
{:else if !user||user.role!=='admin'}
 <section class="card-base p-10 text-center" style="border-radius:var(--radius-large)">
  <p class="text-4xl mb-3">❄</p>
  <h1 class="text-xl font-bold">这里什么都没有</h1>
  <p class="opacity-60 mt-2">{user?'这个页面只有站长能看':'请先用站长邮箱登录'}</p>
  <a class="back" href="/">← 回首页</a>
 </section>
{:else if data}
 <section class="card-base p-5 md:p-8" style="border-radius:var(--radius-large)">
  <div class="flex items-center justify-between flex-wrap gap-3">
   <div>
    <h1 class="text-2xl md:text-3xl font-bold">站长后台</h1>
    <p class="opacity-60 mt-1 text-sm">{user.email} · 管理员{#if updated} · 更新于 {updated}{/if}</p>
   </div>
   <div class="flex gap-2">
    <a class="ghost" href="/admin/">✎ 写文章</a>
    <button class="primary" on:click={load}>刷新</button>
   </div>
  </div>
  {#if msg}<p class="msg">{msg}</p>{/if}
  <div class="grid grid-cols-2 md:grid-cols-3 gap-3 mt-6">
   {#each cards as [label,n,icon]}
    <div class="stat"><span class="icon">{icon}</span><b>{n}</b><small>{label}</small></div>
   {/each}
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
     <b>{c.nickname||'访客'}</b> <small class="opacity-50">{fmt(c.created_at)} · {c.slug}</small>
     <span class="block mt-0.5 break-words">{c.content}</span>
    </span>
    <button class="ghost small danger flex-none" on:click={()=>delComment(c)}>删除</button>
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

  <h2 class="h">最近用户 <span class="sub">{data.recentUsers.length} 人</span></h2>
  {#each data.recentUsers as u (u.id)}
   <div class="row">
    <span class="min-w-0 truncate"><b>{u.nickname||'访客'}</b> <small class="opacity-50">{u.email}</small></span>
    {#if u.role==='admin'}<span class="badge">管理员</span>{/if}
   </div>
  {/each}
 </section>
{/if}
<style>
 .back{display:inline-block;margin-top:1rem;font-weight:700;color:var(--accent-ink)}
 .primary{padding:.6rem 1.2rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.97)}
 .ghost{padding:.6rem 1.1rem;border-radius:var(--r-sm);font-weight:700;background:var(--btn-regular-bg);transition:.15s;display:inline-block}
 .ghost:hover{color:var(--accent-ink)}
 .ghost.small{padding:.35rem .8rem;font-size:.85rem} .ghost.danger:hover{color:var(--c-pink-dark)}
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
