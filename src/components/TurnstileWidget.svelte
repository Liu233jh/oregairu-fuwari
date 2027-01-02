<script context="module">
 const SCRIPT_URL='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
 const SCRIPT_TIMEOUT_MS=15000;
 let scriptPromise;
 function loadTurnstile(){
  if(window.turnstile?.render)return Promise.resolve(window.turnstile);
  if(scriptPromise)return scriptPromise;
  scriptPromise=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   let settled=false;
   const timer=setTimeout(()=>finish(new Error('Turnstile script timeout')),SCRIPT_TIMEOUT_MS);
   function finish(error){
    if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;
    if(error){script.remove();reject(error)}else resolve(window.turnstile);
   }
   script.src=SCRIPT_URL;script.async=true;script.defer=true;
   script.onload=()=>finish(window.turnstile?.render?null:new Error('Turnstile unavailable'));
   script.onerror=()=>finish(new Error('Turnstile script error'));
   try{document.head.appendChild(script)}catch(error){finish(error)}
  }).catch(error=>{scriptPromise=null;throw error});
  return scriptPromise;
 }
 function challengeError(errorCode){
  const code=String(errorCode??'').replace(/[^0-9]/g,'').slice(0,12),suffix=code?'（错误 '+code+'）':'';
  if(['110100','110110','110200','400020','400021','400070'].includes(code))return {retryable:false,text:'站点安全验证配置异常'+suffix+'，请联系站长。'};
  if(code==='200100')return {retryable:false,text:'请检查设备日期、时间是否为自动设置，刷新页面后重试'+suffix+'。'};
  if(code==='200500')return {retryable:true,text:'安全验证框暂未加载'+suffix+'，请检查网络或浏览器是否拦截了验证资源。'};
  if(code==='110600'||code==='110620')return {retryable:true,text:'安全验证超时'+suffix+'，可以重新验证，已填写邮箱不会丢失。'};
  if(code.startsWith('300')||code.startsWith('600'))return {retryable:true,text:'安全验证暂未通过'+suffix+'，请重试；仍失败可尝试更新浏览器或在系统浏览器中打开。'};
  return {retryable:false,text:'安全验证遇到问题'+suffix+'，请重新验证；持续失败可联系站长。'};
 }
</script>
<script>
 import {onMount} from 'svelte';
 export let token='';
 let box,id=null,api=null,alive=false,generation=0,retryCount=0;
 let slowTimer,watchTimer,retryTimer,phase='loading',allowRetry=false;
 let message='正在加载人机验证…';
 const RETRY_DELAYS=[2000,5000];
 const sitekey=import.meta.env.PUBLIC_TURNSTILE_SITE_KEY||'0x4AAAAAAHHgbRNLVc7l64-j';
 const current=run=>alive&&run===generation;
 function clearWatch(){clearTimeout(slowTimer);clearTimeout(watchTimer)}
 function retire(){
  ++generation;clearWatch();clearTimeout(retryTimer);token='';
  const retired=id;id=null;
  if(api&&retired!==null){try{api.remove(retired)}catch{}}
  return generation;
 }
 function fail(run,text,retryable=false){
  if(!current(run))return;
  const retryRun=retire();allowRetry=true;phase='failed';message=text;
  if(!retryable||retryCount>=RETRY_DELAYS.length)return;
  if(navigator.onLine===false){phase='offline';message='网络暂时断开，恢复连接后将重试。邮箱不会清空。';return;}
  const delay=RETRY_DELAYS[retryCount++];phase='retrying';message=text+' 正在准备自动重试…';
  retryTimer=setTimeout(()=>{if(current(retryRun))void init()},delay);
 }
 function watch(run){
  clearWatch();slowTimer=setTimeout(()=>{
   if(current(run)&&phase==='checking')message='网络较慢，安全验证可能需要更多时间。';
  },6000);
  watchTimer=setTimeout(()=>{
   if(current(run)&&phase==='checking'){message='安全验证仍在等待，可以继续等待或重新验证。';allowRetry=true;}
  },18000);
 }
 async function init(){
  if(!alive)return;
  const run=retire();phase='loading';allowRetry=false;message='正在加载人机验证…';
  if(navigator.onLine===false){fail(run,'网络暂时断开，请恢复网络后重试。',true);return;}
  slowTimer=setTimeout(()=>{if(current(run)&&phase==='loading')message='网络较慢，正在加载安全验证…'},6000);
  try{
   const loaded=await loadTurnstile();if(!current(run))return;
   api=loaded;clearWatch();phase='checking';message='正在进行安全验证，请稍候。';watch(run);
   const rendered=api.render(box,{sitekey,action:'login',theme:document.documentElement.classList.contains('dark')?'dark':'light',size:box.clientWidth<300?'compact':'flexible',
    retry:'never','refresh-expired':'manual','refresh-timeout':'manual',
    callback:value=>{if(!current(run))return;if(typeof value!=='string'||!value){fail(run,'验证结果暂不可用，请重新验证。',true);return}clearWatch();clearTimeout(retryTimer);retryCount=0;token=value;phase='passed';allowRetry=false;message='验证通过，可以发送验证码。'},
    'before-interactive-callback':()=>{if(!current(run))return;clearWatch();phase='interactive';allowRetry=true;message='请按验证框中的提示操作。'},
    'after-interactive-callback':()=>{if(!current(run)||phase!=='interactive')return;phase='checking';message='正在确认验证结果，请稍候。';allowRetry=false;watch(run)},
    'expired-callback':()=>fail(run,'安全验证已过期，邮箱不会清空。',true),
    'timeout-callback':()=>fail(run,'操作超时，请重新验证，邮箱不会清空。'),
    'unsupported-callback':()=>fail(run,'当前浏览器不支持安全验证，请尝试系统浏览器或更新版本。'),
    'error-callback':errorCode=>{const error=challengeError(errorCode);fail(run,error.text,error.retryable);return true}
   });
   // A synchronous error callback can retire this generation during render.
   if(current(run))id=rendered;else{try{api.remove(rendered)}catch{}}
  }catch{fail(run,'人机验证加载失败，请检查网络后重试。',true)}
 }
 export function reset(){if(!alive)return;retryCount=0;void init()}
 function onOnline(){if(phase==='offline'&&retryCount<RETRY_DELAYS.length){retryCount++;void init()}}
 onMount(()=>{
  alive=true;window.addEventListener('online',onOnline);void init();
  return()=>{alive=false;window.removeEventListener('online',onOnline);retire()};
 });
</script>
<div class="turnstile-challenge">
 <div bind:this={box} class="widget"></div>
 <p class="hint" role="status" aria-live="polite">{message}</p>
 {#if !token&&allowRetry}<button type="button" class="retry" on:click={reset}>重新验证</button>{/if}
</div>
