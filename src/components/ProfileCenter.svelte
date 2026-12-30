<script>
 import {onMount} from "svelte";
 import MemberAvatar from "./MemberAvatar.svelte";
 import ProfileEditor from "./ProfileEditor.svelte";
 import {provenanceLabel,sourceDetails} from "../scripts/quote-provenance";
 import {url} from "../utils/url-utils";
 import {sharedRead} from "../scripts/shared-read";
 let activeQuoteIds=new Set();
 const isCuratedQuoteId=id=>activeQuoteIds.has(id);
 let removing='',removeError='';
 let mailSummary=null;
 let user=null,comments=[],likes=[],favorites=[],quoteFavorites=[],quoteIds=[],quotesError=false,quoteLoading=false,quoteLoaded=false,loading=true,activityLoading=true,activityError=false,tab='comments',loadEpoch=0,loadError=false,profileGeneration=0;
 const fmt=t=>{if(!t)return'';const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));if(isNaN(d))return'';const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
 function clearActivities(){mailSummary=null;comments=[];likes=[];favorites=[];quoteFavorites=[];quoteIds=[];quotesError=false;quoteLoaded=false;quoteLoading=false;}
 async function load(preserve=false){
  const epoch=++loadEpoch,profileVersion=profileGeneration;quoteLoading=false;
  if(preserve!==true||!user){loading=true;user=null;clearActivities();activityLoading=true;}
  loadError=false;activityError=false;
  // Identity first, then personal lists. No localStorage/private snapshot cache.
  // Start the independent requests concurrently; quote text is lazy.
  const meTask=preserve===true&&user?Promise.resolve():sharedRead('/api/me').then(d=>{
   if(epoch!==loadEpoch||preserve===true||!loading||!d.user)return;
   if(user&&user.id!==d.user.id)clearActivities();
   if(!user||profileVersion===profileGeneration)user=d.user;
   loading=false;
  }).catch(()=>{});
  try{
   const d=await sharedRead('/api/my-activity',preserve===true);
   if(epoch!==loadEpoch)return;
   if(d.user&&!d.error){
    const next=d.user;
    if(!user||user.id!==next.id){clearActivities();user=next;}
    else if(profileVersion===profileGeneration)user=next;
    loading=false;
    comments=d.comments||[];likes=d.likes||[];favorites=d.favorites||[];
    quotesError=d.quoteFavoritesUnavailable===true;
    const ids=Array.isArray(d.quoteFavorites)?d.quoteFavorites:[];
    if(JSON.stringify(ids)!==JSON.stringify(quoteIds)){quoteLoaded=false;quoteLoading=false;quoteFavorites=[];}
    quoteIds=ids;
    activityLoading=false;
    if(d.mailSummary&&Number.isInteger(d.mailSummary.total)&&Number.isInteger(d.mailSummary.unread))mailSummary=d.mailSummary;else void loadMail(epoch);
    if(tab==='quotes')void loadQuotes(epoch);
   }else if(d.guest===true){user=null;clearActivities();loading=false;activityLoading=false;}
   else{await meTask;if(epoch!==loadEpoch)return;activityError=true;loadError=!user;loading=false;activityLoading=false;}
  }catch{await meTask;if(epoch===loadEpoch){activityError=true;loadError=!user;loading=false;activityLoading=false;}}
 }
 async function loadQuotes(epoch=loadEpoch){
  if(quoteLoaded||quoteLoading||quotesError||!quoteIds.length)return;
  quoteLoading=true;
  try{
   const [qr,curation]=await Promise.all([fetch(url('/quotes-data.json')),import('../scripts/quote-curation')]);if(!qr.ok)throw Error('quotes unavailable');
   const qd=await qr.json();if(!Array.isArray(qd.items))throw Error('quotes unavailable');
   if(epoch!==loadEpoch)return;
   activeQuoteIds=new Set(curation.curatedQuoteIds);
   const items=new Map(qd.items.filter(q=>isCuratedQuoteId(q.id)).map(q=>[q.id,q]));
   quoteFavorites=quoteIds.map(id=>({id,item:items.get(id)||null}));quoteLoaded=true;
  }catch{if(epoch===loadEpoch)quotesError=true;}
  finally{if(epoch===loadEpoch)quoteLoading=false;}
 }
 function selectTab(value){tab=value;if(value==='quotes')void loadQuotes();}
 async function loadMail(epoch){try{
   const r=await fetch('/api/commissions?summary=1',{cache:'no-store'});if(!r.ok)return;
   const d=await r.json();if(epoch===loadEpoch&&user&&Number.isInteger(d.total)&&Number.isInteger(d.unread))mailSummary=d;
  }catch{/* Personal activities stay usable without mail summary. */}}
 async function removeArchived(id){
  if(!user||removing)return;removing=id;removeError='';
  try{const r=await fetch('/api/quote-favorites',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,active:false,userId:user.id})});if(!r.ok)throw new Error('remove failed');await load(true);}catch{removeError='取消收藏失败，请重试。'}finally{removing='';}
 }
 onMount(()=>{
  const visible=()=>{if(!document.hidden)void load(true)};
  const auth=()=>void load();
  const profile=e=>{const next=e.detail?.user;if(user&&next?.id===user.id){profileGeneration++;user={...user,nickname:next.nickname,avatarUrl:next.avatarUrl,avatarKey:next.avatarKey,customAvatar:next.customAvatar};}};
  window.addEventListener('oregairu:auth',auth);window.addEventListener('oregairu:profile',profile);document.addEventListener('visibilitychange',visible);void load();
  return()=>{++loadEpoch;window.removeEventListener('oregairu:auth',auth);window.removeEventListener('oregairu:profile',profile);document.removeEventListener('visibilitychange',visible)};
 });
</script>
<section class="card-base p-5 md:p-7" style="border-radius:var(--radius-large)">
 {#if loading}<div class="profile-skeleton" role="status" aria-label="正在读取个人中心"><div class="skeleton-avatar"></div><div class="skeleton-lines"><span></span><span></span></div></div><div class="stats skeleton-stats" aria-hidden="true">{#each [1,2,3,4] as _}<div></div>{/each}</div>
 {:else if loadError}<p class="empty">个人中心暂时无法读取。</p><button class="primary" on:click={load}>重试</button>
 {:else if !user}
  <h1 class="text-2xl font-bold">游客模式</h1>
  <p class="opacity-60 mt-2">不登录也能浏览全站文章、语录与角色页；登录后才能评论、点赞、收藏，并在个人中心回看。</p>
  <button class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录 / 注册</button>
 {:else}
  <div class="flex items-center gap-4">
   <MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="3.5rem" eager={true}/>
   <div class="min-w-0"><h1 class="text-2xl font-bold truncate">{user.nickname}{#if user.role==='admin'} <span class="badge">❄ 站长</span>{/if}</h1><p class="text-sm opacity-60 truncate">{user.email}</p></div>
  </div>
  {#key user.id}<ProfileEditor {user}/>{/key}
  <button class="account-security" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:password-reset'))}>设置 / 修改登录密码</button>
  <div class="correspondence-shortcuts" aria-label="我的部室通信">
   <a href={url('/guestbook/?view=mine')}><span class="shortcut-icon" aria-hidden="true">✎</span><div><strong>我的留言</strong><small>查看在部室留下的话</small></div><span aria-hidden="true">↗</span></a>
   <a href={url('/commissions/')}><span class="shortcut-icon private" aria-hidden="true">✉</span><div><strong>我的委托 {#if mailSummary?.unread>0}<span class="unread">{mailSummary.unread} 未读</span>{/if}</strong><small>{mailSummary?mailSummary.total+' 封信 · 查看回复与进度':'查看站长回复与处理进度'}</small></div><span aria-hidden="true">↗</span></a>
  </div>
  <div class="stats">
   <button class:active={tab==='comments'} on:click={()=>selectTab('comments')}><b>{activityLoading||activityError?'—':comments.length}</b><span>我的评论</span></button>
   <button class:active={tab==='likes'} on:click={()=>selectTab('likes')}><b>{activityLoading||activityError?'—':likes.length}</b><span>♥ 点赞</span></button>
   <button class:active={tab==='favorites'} on:click={()=>selectTab('favorites')}><b>{activityLoading||activityError?'—':favorites.length}</b><span>★ 文章收藏</span></button>
   <button class:active={tab==='quotes'} on:click={()=>selectTab('quotes')}><b>{activityLoading||activityError||quotesError?'—':quoteIds.length}</b><span>☆ 语录收藏</span></button>
  </div>
  {#if activityLoading}<p class="empty" role="status">正在同步你的收藏与互动记录…</p>
  {:else if activityError}<p class="empty">互动记录暂时无法读取。</p><button class="primary" on:click={()=>load(true)}>重试</button>
  {:else if tab==='comments'}
   {#if !comments.length}<p class="empty">还没有评论，去文章底部说点什么吧。</p>{/if}
   {#each comments as c}{#if c.href}<a class="item" href={c.href}><p>{c.content}</p><small>{c.title||c.slug} · {fmt(c.created_at)}</small></a>{:else}<div class="item"><p>{c.content}</p><small>原文章已下架</small></div>{/if}{/each}
  {:else if tab==='likes'}
   {#if !likes.length}<p class="empty">还没有点赞的文章。</p>{/if}
   {#each likes as a}{#if a.href}<a class="item" href={a.href}><p>♥ {a.title||a.slug}</p></a>{:else}<div class="item">♥ {a.title||a.slug} · 原文章已下架</div>{/if}{/each}
  {:else if tab==='favorites'}
   {#if !favorites.length}<p class="empty">还没有收藏的文章。</p>{/if}
   {#each favorites as a}{#if a.href}<a class="item" href={a.href}><p>★ {a.title||a.slug}</p></a>{:else}<div class="item">★ {a.title||a.slug} · 原文章已下架</div>{/if}{/each}
  {:else}
   <div class="quote-head"><strong>我的语录收藏</strong><a href={url('/quotes/?scope=favorites')}>打开收藏语录档案 →</a></div>
   {#if quotesError}<p class="empty">收藏内容暂时无法读取，请稍后重试。</p><button class="primary" on:click={load}>重试</button>
   {:else if quoteLoading||(quoteIds.length&&!quoteLoaded)}<p class="empty">正在展开收藏的语录…</p>{:else if !quoteFavorites.length}<p class="empty">还没有收藏语录，去语录档案收藏喜欢的一句吧。</p>
   {:else}
    {#each quoteFavorites as q (q.id)}
     {#if q.item}
      <a class="item quote-item" href={url('/quotes/?scope=favorites&quote='+encodeURIComponent(q.id))}>
       <p>「{q.item.text}」</p>
       <small>{q.item.charName} · {provenanceLabel(q.item.provenance)}{!['verified','edition'].includes(q.item.provenance?.status)?' · 人物归属待核':''}</small>
       {#if sourceDetails(q.item.provenance)}<small class="quote-source">{sourceDetails(q.item.provenance)}</small>{/if}
      </a>
     {:else}<div class="item"><p>{isCuratedQuoteId(q.id)?'收藏条目暂时无法显示':'此历史语录已移出公开展柜'}</p><small>旧收藏记录仍保留 · {q.id}</small>{#if !isCuratedQuoteId(q.id)}<button class="account-security" disabled={!!removing} on:click={()=>removeArchived(q.id)}>取消旧收藏</button>{/if}</div>{/if}
    {/each}
   {/if}
   {#if removeError}<p class="empty" role="alert">{removeError}</p>{/if}
  {/if}
 {/if}
</section>
<style>
 .profile-skeleton{display:flex;align-items:center;gap:1rem;min-height:3.5rem}.skeleton-avatar{width:3.5rem;height:3.5rem;border-radius:50%;background:var(--btn-regular-bg)}.skeleton-lines{flex:1;display:grid;gap:.55rem}.skeleton-lines span{display:block;width:min(55%,14rem);height:.9rem;border-radius:.4rem;background:var(--btn-regular-bg)}.skeleton-lines span:last-child{width:min(80%,20rem);height:.65rem}.skeleton-stats div{height:4.5rem;border-radius:var(--r-lg);background:var(--btn-regular-bg)}
 .badge{font-size:.75rem;padding:.15rem .5rem;border-radius:9999px;background:var(--btn-regular-bg);color:var(--accent-ink);vertical-align:middle}
 .primary{margin-top:1rem;padding:.7rem 1.4rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800}
 .account-security{margin-top:.8rem;font-size:.85rem;color:var(--accent-ink);font-weight:700}
 .correspondence-shortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem;margin:1rem 0 .2rem}
 .correspondence-shortcuts a{display:flex;min-width:0;align-items:center;gap:.55rem;padding:.75rem;border:1px solid var(--line-divider);border-radius:var(--r-lg);background:color-mix(in oklab,var(--primary) 5%,var(--card-bg))}
 .correspondence-shortcuts a:hover{border-color:var(--primary)} .correspondence-shortcuts a>div{flex:1;min-width:0}
 .correspondence-shortcuts strong{display:block;font-size:.88rem;overflow-wrap:anywhere}.correspondence-shortcuts small{display:block;opacity:.7;font-size:.72rem;margin-top:.15rem;overflow-wrap:anywhere}
 .correspondence-shortcuts a>span:last-child{color:var(--accent-ink)} .shortcut-icon{display:grid;place-items:center;flex:none;width:2rem;height:2rem;border-radius:.5rem;background:var(--btn-regular-bg);color:var(--accent-ink);font-size:1.18rem}
 .shortcut-icon.private{background:color-mix(in oklab,#cc9855 17%,var(--card-bg));color:#956629} :global(.dark) .shortcut-icon.private{color:#efc07d}
 .unread{display:inline-block;font-size:.63rem;line-height:1.3;padding:.15rem .32rem;color:var(--action-fg);background:var(--action-bg);border-radius:999px;white-space:nowrap}
 @media(max-width:475px){.correspondence-shortcuts{grid-template-columns:1fr}}
 .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.6rem;margin:1.2rem 0}
 .stats button{padding:.8rem;border-radius:var(--r-lg);background:var(--btn-regular-bg);display:flex;flex-direction:column;gap:.15rem;transition:.15s}
 .stats button b{font-size:1.3rem}.stats button span{font-size:.8rem;opacity:.6}
 .stats button.active{outline:2px solid var(--primary)}
 .item{display:block;padding:.8rem 1rem;margin-top:.6rem;border-radius:var(--r-lg);background:var(--btn-regular-bg);transition:.15s;overflow-wrap:anywhere}
 .item:hover{transform:translateY(-1px);box-shadow:var(--sh-blue)}
 .item small{opacity:.55}
 .quote-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;font-size:.9rem}
 .quote-head a{font-size:.75rem;color:var(--accent-ink)}
 .quote-source{display:block;margin-top:.2rem}
 @media(max-width:400px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
 .empty{opacity:.55;padding:1rem 0}
</style>
