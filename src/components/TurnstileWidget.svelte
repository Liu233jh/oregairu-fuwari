<script context="module">
 let scriptPromise;
 function loadTurnstile(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
   script.async=true;script.defer=true;
   script.onload=()=>window.turnstile?resolve(window.turnstile):reject(new Error('Turnstile unavailable'));
   script.onerror=()=>reject(new Error('Turnstile unavailable'));
   document.head.appendChild(script);
  }).catch(error=>{scriptPromise=null;throw error});
  return scriptPromise;
 }
</script>
<script>
 import {onMount,onDestroy} from 'svelte';
 export let token='';
 let box,id=null,api=null,alive=true,message='正在加载人机验证…',loading=true;
 const sitekey=import.meta.env.PUBLIC_TURNSTILE_SITE_KEY||'0x4AAAAAAHHgbRNLVc7l64-j';
 async function init(){
  token='';loading=true;message='正在加载人机验证…';
  try{
   api=await loadTurnstile();if(!alive)return;
   if(id!==null){api.remove(id);id=null}
   id=api.render(box,{sitekey,action:'login',theme:document.documentElement.classList.contains('dark')?'dark':'light',size:box.clientWidth<300?'compact':'flexible',
    callback:value=>{token=value;message='验证通过，可以发送验证码。';loading=false},
    'expired-callback':()=>{token='';message='验证已过期，请重新验证。';loading=false},
    'timeout-callback':()=>{token='';message='验证超时，请重新验证。';loading=false},
    'error-callback':errorCode=>{token='';message='人机验证未通过，请重试'+(errorCode?'（错误 '+String(errorCode).replace(/[^0-9]/g,'')+'）':'')+'；若仍失败，请使用正常浏览器。';loading=false;return true}
   });
   loading=false;message='请完成人机验证。';
  }catch{message='人机验证加载失败，请检查网络后重试。';loading=false}
 }
 export function reset(){
  token='';message='请完成人机验证。';
  if(api&&id!==null){try{api.reset(id);return}catch{}}
  init();
 }
 onMount(init);
 onDestroy(()=>{alive=false;token='';if(api&&id!==null){try{api.remove(id)}catch{}}});
</script>
<div class="challenge">
 <div bind:this={box} class="widget"></div>
 <p class="hint" role="status">{message}</p>
 {#if !token&&!loading}<button type="button" class="retry" on:click={reset}>重新验证</button>{/if}
</div>
<style>
 .challenge{width:100%;min-width:0;margin-bottom:.6rem}
 .widget{max-width:100%;overflow:hidden;min-height:65px}
 .hint{font-size:.78rem;line-height:1.5;opacity:.72;margin-top:.3rem}
 .retry{font-size:.78rem;font-weight:600;color:var(--accent-ink);padding:.3rem 0}
</style>
