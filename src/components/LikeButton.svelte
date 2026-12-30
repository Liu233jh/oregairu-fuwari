<script>
 import {onMount} from "svelte";
 import {sharedRead} from "../scripts/shared-read";
 let epoch=0;
 export let slug='';
 let user=null,likes=0,liked=false,busy=false,msg='',pop=false;
 async function load(){const id=++epoch;try{const [me,d]=await Promise.all([sharedRead("/api/me"),sharedRead("/api/comments?slug="+encodeURIComponent(slug))]);if(id!==epoch)return;user=me.user;likes=d.likes||0;liked=!!d.liked}catch{}}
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
 onMount(()=>{const onAuth=e=>{user=e.detail?.user??null;load()};const onReact=e=>{if(e.detail?.slug===slug){likes=e.detail.likes??likes;liked=!!e.detail.liked}};const visible=()=>{if(!document.hidden)load()};window.addEventListener("oregairu:auth",onAuth);window.addEventListener("oregairu:react",onReact);document.addEventListener("visibilitychange",visible);load();return()=>{++epoch;window.removeEventListener("oregairu:auth",onAuth);window.removeEventListener("oregairu:react",onReact);document.removeEventListener("visibilitychange",visible)}})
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
 .like{display:inline-flex;align-items:center;gap:.55rem;padding:.8rem 2rem;border-radius:9999px;font-weight:800;font-size:1.05rem;line-height:1;background:var(--btn-regular-bg);transition:.18s}
 
 .like:hover{color:var(--c-pink-dark);transform:translateY(-2px);box-shadow:var(--sh-pink)}
 .like:active{transform:scale(.95)} .like:disabled{opacity:.7}
 .like.active{background:linear-gradient(135deg,var(--c-pink),var(--c-pink-dark));color:var(--on-pastel);box-shadow:var(--sh-pink)}
 .heart{font-size:1.35rem;line-height:1}
 .like.pop .heart{animation:pop .35s ease}
 @keyframes pop{40%{transform:scale(1.55) rotate(-8deg)}}
 .num{font-variant-numeric:tabular-nums;opacity:.75}
 .msg{font-size:.85rem;color:var(--accent-ink)}
</style>
