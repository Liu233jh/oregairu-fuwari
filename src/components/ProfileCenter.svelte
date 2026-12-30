<script>
 import {onMount} from "svelte";
 import MemberAvatar from "./MemberAvatar.svelte";
 import ProfileEditor from "./ProfileEditor.svelte";
 import DeleteAccountCard from "./DeleteAccountCard.svelte";
 import {provenanceLabel,sourceDetails} from "../scripts/quote-provenance";
 import {url} from "../utils/url-utils";
 import {sharedRead,publishActivityChange} from "../scripts/shared-read";
 let activeQuoteIds=new Set();
 const isCuratedQuoteId=id=>activeQuoteIds.has(id);
 let removing='',removeError='';
 let mailSummary=null,deletionNotice=false;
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
  if(!user||removing)return;const uid=user.id;removing=id;removeError='';
  const oldIds=quoteIds,oldFavorites=quoteFavorites;quoteIds=quoteIds.filter(x=>x!==id);quoteFavorites=quoteFavorites.filter(x=>x.id!==id);
  try{const r=await fetch('/api/quote-favorites',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id,active:false,userId:uid})});if(user?.id!==uid)return;if(!r.ok)throw new Error('remove failed');publishActivityChange();}catch{if(user?.id===uid){quoteIds=oldIds;quoteFavorites=oldFavorites;removeError='取消收藏未确认，正在核对收藏状态。'}}finally{removing='';if(user?.id===uid)void load(true);}
 }
 onMount(()=>{
  const visible=()=>{if(!document.hidden)void load(true)};
  const auth=e=>{removing='';removeError='';if(e.detail?.user)deletionNotice=false;void load();};
  const activity=()=>{if(user&&!removing)void load(true)};
  const deleted=()=>{deletionNotice=true;};
  const profile=e=>{const next=e.detail?.user;if(user&&next?.id===user.id){profileGeneration++;user={...user,nickname:next.nickname,avatarUrl:next.avatarUrl,avatarKey:next.avatarKey,customAvatar:next.customAvatar};}};
  window.addEventListener('oregairu:activity-changed',activity);window.addEventListener('oregairu:auth',auth);window.addEventListener('oregairu:profile',profile);window.addEventListener('oregairu:account-deleted',deleted);document.addEventListener('visibilitychange',visible);void load();
  return()=>{++loadEpoch;window.removeEventListener('oregairu:activity-changed',activity);window.removeEventListener('oregairu:auth',auth);window.removeEventListener('oregairu:profile',profile);window.removeEventListener('oregairu:account-deleted',deleted);document.removeEventListener('visibilitychange',visible)};
 });
</script>
<section class="member-center" aria-label="个人中心">
 {#if loading}
  <div class="card-base member-masthead profile-skeleton" role="status" aria-label="正在读取个人中心">
   <div class="profile-identity"><div class="skeleton-avatar"></div><div class="skeleton-lines"><span></span><span></span><span></span></div></div>
   <div class="skeleton-control" aria-hidden="true"></div><div class="skeleton-control" aria-hidden="true"></div>
  </div>
  <div class="member-workbench" aria-hidden="true"><div class="card-base member-panel skeleton-communication"><div class="skeleton-line"></div><div></div><div></div></div><div class="card-base member-panel skeleton-activity"><div class="skeleton-line"></div><div class="stats skeleton-stats">{#each [1,2,3,4] as _}<div></div>{/each}</div><div class="skeleton-line"></div></div></div>
 {:else if loadError}
  <div class="card-base member-guest">
   <div><p class="member-kicker">MY CLUBROOM / 个人中心</p><h1>个人中心暂时无法读取</h1><p class="member-muted" role="alert">请检查网络连接后重试。</p></div>
   <button type="button" class="primary" on:click={load}>重试</button>
  </div>
 {:else if !user}
  {#if deletionNotice}<p class="deletion-success" role="status">当前站点账号已经注销，所有设备的登录会话已退出。</p>{/if}
  <div class="card-base member-guest">
   <div class="profile-identity"><MemberAvatar size="4.25rem" nickname="游客"/><div class="profile-copy">
    <p class="member-kicker">MY CLUBROOM / 个人中心</p><h1>游客模式</h1>
    <p class="member-muted">无需登录即可浏览全站。登录后可评论、点赞、收藏，也能回看个人记录。</p>
   </div></div>
   <button type="button" class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录 / 注册</button>
  </div>
 {:else}
  <header class="card-base member-masthead" aria-label="会员资料">
   <div class="profile-identity">
    <MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="4.25rem" eager={true}/>
    <div class="profile-copy">
     <p class="member-kicker">MY CLUBROOM / 个人中心</p>
     <div class="profile-name"><h1>{user.nickname}</h1>{#if user.role==='admin'}<span class="badge">❄ 站长</span>{/if}</div>
     <p class="member-email" title={user.email}>{user.email}</p>
    </div>
   </div>
   {#key user.id}<ProfileEditor {user}/>{/key}
   <button type="button" class="account-security member-password" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:password-reset'))}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path stroke-linecap="round" d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2"/></svg>设置 / 修改登录密码
   </button>
  </header>
  <div class="member-workbench">
   <section class="card-base member-panel correspondence-panel" aria-labelledby="member-correspondence">
    <div class="section-heading"><div><p class="member-kicker">01 / CORRESPONDENCE</p><h2 id="member-correspondence">部室通信</h2></div></div>
    <p class="panel-note">公开留言与私密委托，各自有自己的信箱。</p>
    <div class="correspondence-shortcuts" aria-label="我的部室通信">
     <a href={url('/guestbook/?view=mine')}><span class="shortcut-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path stroke-linecap="round" d="M8 10h8M8 13h5"/></svg></span><div><strong>我的留言</strong><small>查看在部室留下的话</small><span class="channel-label">公开交流</span></div><span aria-hidden="true">↗</span></a>
     <a href={url('/commissions/')}><span class="shortcut-icon private" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="3" y="5" width="18" height="14" rx="2"/><path stroke-linecap="round" stroke-linejoin="round" d="m4 7 8 6 8-6"/></svg></span><div><strong>我的委托 {#if mailSummary?.unread>0}<span class="unread">{mailSummary.unread} 未读</span>{/if}</strong><small>{mailSummary?mailSummary.total+' 封信 · 查看回复与进度':'查看站长回复与处理进度'}</small><span class="channel-label private-label">仅本人及站长可读</span></div><span aria-hidden="true">↗</span></a>
    </div>
   </section>
   <section class="card-base member-panel activity-panel" aria-labelledby="member-activities">
    <div class="section-heading"><div><p class="member-kicker">02 / MY COLLECTION</p><h2 id="member-activities">我的活动记录</h2></div><span class="section-note">评论、点赞与收藏</span></div>
    <div class="stats" aria-label="活动类别">
     <button type="button" class:active={tab==='comments'} aria-pressed={tab==='comments'} on:click={()=>selectTab('comments')}><span class="stat-label">我的评论</span><b>{activityLoading||activityError?'—':comments.length}</b></button>
     <button type="button" class:active={tab==='likes'} aria-pressed={tab==='likes'} on:click={()=>selectTab('likes')}><span class="stat-label">♥ 点赞</span><b>{activityLoading||activityError?'—':likes.length}</b></button>
     <button type="button" class:active={tab==='favorites'} aria-pressed={tab==='favorites'} on:click={()=>selectTab('favorites')}><span class="stat-label">★ 文章收藏</span><b>{activityLoading||activityError?'—':favorites.length}</b></button>
     <button type="button" class:active={tab==='quotes'} aria-pressed={tab==='quotes'} on:click={()=>selectTab('quotes')}><span class="stat-label">☆ 语录收藏</span><b>{activityLoading||activityError||quotesError?'—':quoteIds.length}</b></button>
    </div>
    <div class="activity-results">
  {#if activityLoading}<p class="empty" role="status">正在同步你的收藏与互动记录…</p>
  {:else if activityError}<p class="empty">互动记录暂时无法读取。</p><button type="button" class="primary" on:click={()=>load(true)}>重试</button>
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
   {#if quotesError}<p class="empty">收藏内容暂时无法读取，请稍后重试。</p><button type="button" class="primary" on:click={load}>重试</button>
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
    </div>
   </section>
  </div>
  <section class="card-base member-panel" aria-label="我的追番与阅读足迹"><h2>我的春物旅程</h2><p class="member-muted">追番进度、原著阅读和最近浏览的文章，由你选择是否跨设备同步。</p><a class="primary" href={url('/me/progress/')}>查看阅读足迹 ↗</a></section>
  {#key user.id}<DeleteAccountCard {user}/>{/key}
 {/if}
</section>
<style>
 .deletion-success{border:1px solid var(--line-divider);padding:.8rem 1rem;background:var(--card-bg);border-radius:.7rem;color:var(--accent-ink);font-weight:700;font-size:.85rem;line-height:1.6}
 .member-center{--member-line:color-mix(in oklab,var(--primary) 12%,var(--line-divider));display:grid;gap:1rem;min-width:0}
 .member-masthead,.member-guest{padding:clamp(1rem,2.4vw,1.65rem);border:1px solid var(--member-line);background:linear-gradient(110deg,color-mix(in oklab,var(--primary) 6%,var(--card-bg)),var(--card-bg) 64%);min-width:0}
 .member-masthead{display:grid;grid-template-columns:minmax(0,1fr) max-content max-content;align-items:center;gap:.65rem .75rem}
 .profile-identity{display:flex;align-items:center;gap:.9rem;min-width:0;grid-column:1;grid-row:1}
 .profile-copy{min-width:0;flex:1}
 .member-kicker{font-size:.66rem;font-weight:800;letter-spacing:.12em;color:var(--accent-ink);line-height:1.5;margin:0 0 .22rem}
 .profile-name{display:flex;align-items:center;flex-wrap:wrap;gap:.45rem}
 .profile-name h1,.member-guest h1{font-size:clamp(1.45rem,2.6vw,2rem);line-height:1.2;font-weight:850;overflow-wrap:anywhere;min-width:0;color:var(--text-90)}
 .member-email{font-size:.84rem;color:var(--text-75);overflow-wrap:anywhere;margin-top:.33rem}
 .badge{flex:none;font-size:.69rem;padding:.15rem .5rem;border-radius:9999px;background:var(--btn-regular-bg);color:var(--accent-ink);vertical-align:middle;font-weight:750}
 /* The existing Editor's toggle is an action in the heading; its expanded
    form occupies its own full-width grid row instead of squeezing into a toolbar. */
 .member-masthead :global(.profile-editor){display:contents}
 .member-masthead :global(.editor-toggle){grid-column:2;grid-row:1;display:flex;flex-direction:column;align-items:stretch;gap:.3rem;min-width:0;max-width:14.5rem}
 .member-masthead :global(.edit-button){min-height:44px;padding:.56rem .8rem;white-space:normal}
 .member-masthead :global(.editor-paper){grid-column:1/-1;grid-row:2;margin-top:.25rem;min-width:0}
 .member-masthead :global(.save-notice){font-size:.69rem;max-width:14rem}
 .account-security{display:inline-block;font-size:.82rem;color:var(--accent-ink);font-weight:750;margin-top:.65rem}
 .member-password{grid-column:3;grid-row:1;display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:44px;padding:.56rem .8rem;margin:0;border:1px solid var(--member-line);border-radius:.55rem;background:var(--card-bg);line-height:1.4}
 .member-password svg{width:1.1rem;height:1.1rem;flex:none}
 .member-password:hover{border-color:var(--primary);background:var(--btn-regular-bg)}
 .member-workbench{display:grid;grid-template-columns:minmax(15rem,.82fr) minmax(0,2.18fr);align-items:start;gap:1rem;min-width:0}
 .member-panel{min-width:0;padding:clamp(.9rem,2.1vw,1.45rem);border:1px solid var(--member-line)}
 .section-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:.5rem;min-width:0}
 .section-heading h2{font-size:1.3rem;line-height:1.3;font-weight:850;color:var(--text-90);margin:0}
 .section-note,.panel-note{font-size:.75rem;color:var(--text-75);line-height:1.6}
 .section-note{text-align:right}
 .panel-note{margin:.5rem 0 .75rem}
 .correspondence-shortcuts{display:grid;gap:.55rem}
 .correspondence-shortcuts a{display:flex;min-width:0;align-items:center;gap:.65rem;padding:.85rem .65rem;border:1px solid var(--member-line);border-radius:.6rem;background:color-mix(in oklab,var(--primary) 3%,var(--card-bg))}
 .correspondence-shortcuts a:hover{border-color:var(--primary);background:color-mix(in oklab,var(--primary) 7%,var(--card-bg))}
 .correspondence-shortcuts a>div{flex:1;min-width:0}
 .correspondence-shortcuts strong{display:block;font-size:.92rem;overflow-wrap:anywhere}
 .correspondence-shortcuts small{display:block;color:var(--text-75);font-size:.72rem;margin-top:.18rem;line-height:1.5;overflow-wrap:anywhere}
 .channel-label{display:inline-block;font-size:.67rem;font-weight:650;color:var(--accent-ink);margin-top:.3rem}
 .channel-label.private-label{color:var(--text-75)}
 .correspondence-shortcuts a>span:last-child{color:var(--accent-ink);font-size:.85rem;flex:none}
 .shortcut-icon{display:grid;place-items:center;flex:none;width:2.3rem;height:2.3rem;border-radius:.55rem;background:var(--btn-regular-bg);color:var(--accent-ink)}
 .shortcut-icon svg{width:1.25rem;height:1.25rem}
 .shortcut-icon.private{background:color-mix(in oklab,#cc9855 17%,var(--card-bg));color:#956629}
 :global(.dark) .shortcut-icon.private{color:#efc07d}
 .unread{display:inline-block;font-size:.63rem;line-height:1.3;padding:.15rem .32rem;color:var(--action-fg);background:var(--action-bg);border-radius:999px;white-space:nowrap}
 .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.55rem;margin:.9rem 0 .75rem}
 .stats button{padding:.7rem .75rem .6rem;border:1px solid var(--member-line);border-radius:.6rem;background:color-mix(in oklab,var(--primary) 3%,var(--card-bg));display:flex;flex-direction:column;align-items:flex-start;gap:.2rem;min-width:0;position:relative;transition:background .15s,border-color .15s;text-align:left}
 .stats button:hover{background:var(--btn-regular-bg);border-color:var(--primary)}
 .stats button b{font-size:1.65rem;line-height:1.05;font-weight:800;color:var(--text-90);font-variant-numeric:tabular-nums}
 .stats button .stat-label{font-size:.76rem;color:var(--text-75);line-height:1.4}
 .stats button.active{background:var(--btn-regular-bg);border-color:var(--primary);box-shadow:inset 0 -3px 0 var(--primary)}
 .stats button.active .stat-label,.stats button.active b{color:var(--accent-ink)}
 .member-center :is(button,a):focus-visible{outline:2px solid var(--primary);outline-offset:2px}
 .activity-results{border-top:1px solid var(--member-line);padding-top:.5rem;min-width:0}
 .item{display:block;padding:.8rem .65rem;margin-top:.25rem;border-bottom:1px solid var(--member-line);border-radius:.3rem;overflow-wrap:anywhere}
 .item:last-child{border-bottom:0}
 a.item:hover{background:color-mix(in oklab,var(--primary) 5%,var(--card-bg))}
 .item p{color:var(--text-90);font-size:.94rem;line-height:1.65}
 .item small{color:var(--text-75);font-size:.74rem;line-height:1.5}
 .quote-item p{font-weight:600}
 .quote-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;font-size:.9rem;padding:.25rem .15rem .1rem}
 .quote-head a{font-size:.75rem;color:var(--accent-ink);font-weight:700}
 .quote-source{display:block;margin-top:.2rem}
 .empty{color:var(--text-75);font-size:.85rem;line-height:1.65;padding:.9rem .3rem .45rem}
 .member-guest{display:flex;align-items:center;justify-content:space-between;gap:1.25rem}
 .member-muted{color:var(--text-75);font-size:.86rem;line-height:1.65;margin-top:.45rem}
 .primary{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.6rem 1.2rem;border-radius:.55rem;background:var(--action-bg);color:var(--action-fg);font-weight:750;font-size:.87rem;white-space:nowrap}
 .activity-results .primary{margin:.5rem .3rem}
 .skeleton-avatar{width:4.25rem;height:4.25rem;border-radius:50%;background:var(--btn-regular-bg);flex:none}
 .skeleton-lines{flex:1;display:grid;gap:.45rem;min-width:0}
 .skeleton-lines span{display:block;width:min(55%,13rem);height:.8rem;border-radius:.4rem;background:var(--btn-regular-bg)}
 .skeleton-lines span:first-child{width:min(48%,8rem);height:.6rem}.skeleton-lines span:nth-child(2){height:1.25rem}.skeleton-lines span:last-child{width:min(78%,17rem)}
 .skeleton-control{width:7.5rem;height:2.35rem;border-radius:.55rem;background:var(--btn-regular-bg)}
 .skeleton-line{height:.85rem;width:min(60%,10rem);border-radius:.35rem;background:var(--btn-regular-bg);margin:.2rem 0 .85rem}
 .skeleton-communication>div:not(.skeleton-line){height:4.5rem;margin-top:.6rem;border-radius:.55rem;background:var(--btn-regular-bg)}
 .skeleton-stats div{height:4rem;border-radius:.6rem;background:var(--btn-regular-bg)}
 @media(max-width:850px){
  .member-workbench{grid-template-columns:minmax(0,1fr);gap:.75rem}
  .correspondence-shortcuts{grid-template-columns:repeat(2,minmax(0,1fr))}
  .panel-note{margin:.4rem 0 .55rem}
  .member-center{gap:.75rem}
 }
 @media(max-width:640px){
  .member-masthead{grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem .45rem;padding:.9rem}
  .profile-identity{grid-column:1/-1;gap:.7rem}
  .member-masthead :global(.editor-toggle){grid-column:1;grid-row:2;max-width:none}
  .member-masthead :global(.editor-paper){grid-row:3}
  .member-masthead :global(.save-notice){max-width:none}
  .member-masthead :global(.edit-button),.member-password{font-size:.76rem;padding:.45rem .35rem;width:100%}
  .member-password{grid-column:2;grid-row:2}
  .skeleton-control{grid-row:2;width:100%}
  .section-heading h2{font-size:1.18rem}
  .section-note{font-size:.69rem}
  .stats button{padding:.6rem .55rem}
  .stats button b{font-size:1.5rem}.stats button .stat-label{font-size:.7rem}
  .member-guest{align-items:stretch;flex-direction:column;gap:.8rem}
  .member-muted{font-size:.82rem}
 }
 @media(max-width:480px){.stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:.45rem;margin:.75rem 0 .6rem}.correspondence-shortcuts{grid-template-columns:1fr}.correspondence-shortcuts a{padding:.65rem}.section-note{display:none}}
 @media(prefers-reduced-motion:reduce){.stats button{transition:none}}
</style>
