<script>
 import {onMount} from "svelte";
 import {sharedRead} from "../scripts/shared-read";
 export let slug='';
 let epoch=0, user=null, likes=0, favorites=0, liked=false, favorited=false, busy='', msg='', loading=true, failed=false;
 const path=()=>'/api/comments?slug='+encodeURIComponent(slug);
 async function load(fresh=false){
  if(busy)return;
  const id=++epoch;
  try {
   const d=await sharedRead(path(),fresh);
   if(id!==epoch)return;
   if(d.error||!('user' in d))throw new Error('unavailable');
   user=d.user??null;likes=d.likes||0;favorites=d.favorites||0;liked=!!d.liked;favorited=!!d.favorited;failed=false;
  }catch{if(id===epoch)failed=true}
  finally{if(id===epoch)loading=false}
 }
 async function toggle(type){
  if(busy||loading||failed)return;
  if(!user){msg=type==='like'?'登录后即可点赞。':'登录后即可收藏到个人中心。';window.dispatchEvent(new CustomEvent('oregairu:open-login'));return}
  const viewer=user.id, target=slug, id=++epoch, like=type==='like';
  const previous=like?liked:favorited, count=like?likes:favorites, active=!previous;
  busy=type;msg='';
  // Paint immediately; the server's desired-state response is authoritative.
  if(like){liked=active;likes=Math.max(0,count+(active?1:-1))}
  else{favorited=active;favorites=Math.max(0,count+(active?1:-1))}
  try{
   const r=await fetch('/api/react',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug:target,type,active,userId:viewer})});
   const d=await r.json();
   if(id!==epoch||user?.id!==viewer||slug!==target)return;
   if(!r.ok||d.error)throw Error(d.error||'操作失败，请重试。');
   window.dispatchEvent(new CustomEvent('oregairu:activity-changed'));
   if(like){liked=!!d.active;likes=typeof d.likes==='number'?d.likes:likes;msg=liked?'已点赞':'已取消点赞';}
   else{favorited=!!d.active;favorites=typeof d.favorites==='number'?d.favorites:favorites;msg=favorited?'已收藏到个人中心':'已取消收藏';}
  }catch(e){
   if(id===epoch&&user?.id===viewer&&slug===target){
    if(like){liked=previous;likes=count}else{favorited=previous;favorites=count}
    msg=e instanceof Error&&e.message!=='Failed to fetch'?e.message:'网络连接异常，请稍后重试。';
    // An unknown delivery can have reached D1; reconcile without retrying a write.
    busy='';void load(true);
   }
  }finally{if(id===epoch)busy=''}
 }
 onMount(()=>{
  const onAuth=e=>{++epoch;busy='';user=e.detail?.user??null;msg='';liked=false;favorited=false;loading=true;void load()};
  const visible=()=>{if(!document.hidden&&!busy)void load()};
  window.addEventListener('oregairu:auth',onAuth);document.addEventListener('visibilitychange',visible);void load();
  return()=>{++epoch;window.removeEventListener('oregairu:auth',onAuth);document.removeEventListener('visibilitychange',visible)}
 });
</script>
<section class="article-actions" aria-label="文章互动">
 <div class="caption"><span class="eyebrow">END OF READING</span><strong>喜欢这篇文章？</strong><small>为这份思考点个赞，或收藏留待重读。</small></div>
 <div class="actions">
  <button class="action like" class:active={liked} class:pending={busy==='like'} disabled={!!busy||loading||failed} aria-busy={busy==='like'} aria-pressed={liked} aria-label={liked?'取消文章点赞':'点赞文章'} on:click={()=>toggle('like')}>
   <svg viewBox="0 0 24 24" fill={liked?'currentColor':'none'} stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/></svg>
   <span>{liked?'已点赞':'点赞'}</span><span class="count">{loading||failed?'–':likes}</span>
  </button>
  <button class="action favorite" class:active={favorited} class:pending={busy==='favorite'} disabled={!!busy||loading||failed} aria-busy={busy==='favorite'} aria-pressed={favorited} aria-label={favorited?'取消文章收藏':'收藏文章'} on:click={()=>toggle('favorite')}>
   <svg viewBox="0 0 24 24" fill={favorited?'currentColor':'none'} stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linejoin="round" d="M6 3h12v18l-6-4-6 4V3Z"/></svg>
   <span>{favorited?'已收藏':'收藏'}</span><span class="count">{loading||failed?'–':favorites}</span>
  </button>
 </div>
 {#if failed}<p class="msg" role="status">文章互动暂时无法读取。<button on:click={()=>load(true)}>重试</button></p>{:else if busy}<p class="msg" role="status">正在同步…</p>{:else if msg}<p class="msg" role="status">{msg}{#if favorited} <a href="/me/">去个人中心 ↗</a>{/if}</p>{/if}
</section>
<style>
 .article-actions{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;padding:1rem 1.25rem;margin:.3rem 0 1rem;border:1px solid var(--line-divider);border-radius:.9rem;background:linear-gradient(110deg,color-mix(in oklab,var(--action-bg) 7%,var(--card-bg)),var(--card-bg) 52%)}
 .caption{display:flex;flex-direction:column;gap:.22rem;min-width:0}
 .eyebrow{font-size:.62rem;letter-spacing:.13em;color:var(--accent-ink);font-weight:750}.caption strong{font-size:1.05rem;font-weight:800;color:var(--text-90)}.caption small{font-size:.76rem;color:var(--text-75);line-height:1.5}
 .actions{display:flex;align-items:center;gap:.55rem;flex:0 0 auto}
 .action{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;padding:.65rem .85rem;min-height:44px;min-width:6.6rem;border:1px solid var(--line-divider);border-radius:.65rem;background:var(--card-bg);color:var(--text-90);font-size:.85rem;font-weight:750;white-space:nowrap;transition:background .15s,border-color .15s,transform .15s}
 .action svg{width:1.15rem;height:1.15rem;flex:none}.count{font-variant-numeric:tabular-nums;opacity:.75;font-size:.78rem}
 .like.active{background:var(--c-pink);color:var(--on-pastel);border-color:var(--c-pink)}.favorite.active{background:var(--action-bg);color:var(--action-fg);border-color:var(--action-bg)}
 .action:hover:not(:disabled){border-color:var(--accent-ink);transform:translateY(-1px)}.action:active:not(:disabled){transform:scale(.97)}.action:disabled{opacity:.65;cursor:not-allowed}.action.pending{opacity:1;cursor:progress}.action:focus-visible,.msg button:focus-visible{outline:2px solid var(--accent-ink);outline-offset:2px}
 .msg{width:100%;font-size:.76rem;margin:-.35rem 0 0;color:var(--accent-ink);text-align:right}.msg a,.msg button{font-weight:750;text-decoration:underline}
 @media(max-width:560px){.article-actions{padding:.9rem;gap:.75rem}.actions{width:100%;display:grid;grid-template-columns:1fr 1fr}.action{min-width:0;padding:.65rem .5rem}.msg{text-align:left}}
 @media(prefers-reduced-motion:reduce){.action{transition:none}}
</style>
