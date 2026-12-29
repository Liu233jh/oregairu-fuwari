<script>
 export let slug='';
 let user=null,likes=0,liked=false,busy=false,msg='',pop=false;
 async function load(){try{user=(await(await fetch('/api/me',{cache:'no-store'})).json()).user;const d=await(await fetch('/api/comments?slug='+encodeURIComponent(slug),{cache:'no-store'})).json();likes=d.likes||0;liked=!!d.liked}catch{}}
 async function toggle(){
  if(busy)return;
  if(!user){msg='登录后就能点赞啦';window.dispatchEvent(new CustomEvent('oregairu:open-login'));return}
  busy=true;msg='';
  const prev={likes,liked};liked=!liked;likes+=liked?1:-1;pop=true;setTimeout(()=>pop=false,350);
  try{
   const d=await(await fetch('/api/react',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,type:'like'})})).json();
   if(d.error){({likes,liked}=prev);msg=d.error}
   else{liked=!!d.active;if(typeof d.likes==='number')likes=d.likes;window.dispatchEvent(new CustomEvent('oregairu:react',{detail:{slug,likes,liked}}))}
  }catch{({likes,liked}=prev);msg='网络不太顺，稍后再试'}
  busy=false;
 }
 if(typeof window!=='undefined'){
  window.addEventListener('oregairu:auth',e=>{user=e.detail?.user??null;load()});
  window.addEventListener('oregairu:react',e=>{if(e.detail?.slug===slug){likes=e.detail.likes??likes;liked=!!e.detail.liked}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
 }
 load();
</script>
<div class="wrap">
 <button class="like" class:active={liked} class:pop disabled={busy} aria-pressed={liked} aria-label="给这篇文章点赞" on:click={toggle}>
  <span class="heart">{liked?'♥':'♡'}</span>
  <span>{liked?'已点赞':'点赞'}</span>
  <span class="num">{likes}</span>
 </button>
 {#if msg}<p class="msg" role="status">{msg}</p>{/if}
</div>
<style>
 .wrap{display:flex;flex-direction:column;align-items:center;gap:.4rem;margin:1.2rem 0 .2rem}
 .like{display:inline-flex;align-items:center;gap:.55rem;padding:.8rem 2rem;border-radius:9999px;font-weight:800;font-size:1.05rem;line-height:1;background:rgb(0 0 0/.05);transition:.18s}
 :global(.dark) .like{background:rgb(255 255 255/.08)}
 .like:hover{color:#e11d48;transform:translateY(-2px);box-shadow:0 10px 26px rgb(225 29 72/.18)}
 .like:active{transform:scale(.95)} .like:disabled{opacity:.7}
 .like.active{background:linear-gradient(135deg,#fb7185,#e11d48);color:#fff;box-shadow:0 10px 26px rgb(225 29 72/.35)}
 .heart{font-size:1.35rem;line-height:1}
 .like.pop .heart{animation:pop .35s ease}
 @keyframes pop{40%{transform:scale(1.55) rotate(-8deg)}}
 .num{font-variant-numeric:tabular-nums;opacity:.75}
 .msg{font-size:.85rem;color:var(--primary)}
</style>
