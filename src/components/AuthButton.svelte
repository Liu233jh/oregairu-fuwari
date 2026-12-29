<script>
 let user=null,open=false,email='',code='',msg='',sent=false,busy=false,tsToken='',tsId=null;
 const SITE_KEY='0x4AAAAAAHHgbRNLVc7l64-j';
 function renderTs(){if(typeof window==='undefined'||user)return;const el=document.getElementById('ts-box');if(!el||el.dataset.done)return;const go=()=>{if(window.turnstile&&!el.dataset.done){el.dataset.done='1';tsId=window.turnstile.render(el,{sitekey:SITE_KEY,action:'login',callback:t=>tsToken=t,'expired-callback':()=>tsToken=''})}};if(window.turnstile)go();else{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=go;document.head.appendChild(s)}}
 $:if(open&&!user&&typeof window!=='undefined')setTimeout(renderTs,50);
 const notify=()=>{if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user}}))};
 async function load(){try{user=(await(await fetch('/api/me',{cache:'no-store'})).json()).user}catch{}}
 async function sendCode(){if(busy||!email.includes('@')){msg='先填正确的邮箱';return}busy=true;try{const d=await(await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,turnstile:tsToken})})).json();msg=d.error||'验证码已发送，去邮箱看看';sent=!d.error;tsToken='';if(window.turnstile&&tsId!==null)window.turnstile.reset(tsId)}catch{msg='网络不太顺，稍后再试'}busy=false}
 async function login(){if(busy)return;busy=true;try{const d=await(await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code})})).json();msg=d.error||'';if(!d.error){open=false;user=d.user||user;await load();notify()}}catch{msg='网络不太顺，稍后再试'}busy=false}
 async function logout(){await fetch('/api/auth/logout',{method:'POST'});user=null;open=false;notify()}
 if(typeof window!=='undefined'){window.addEventListener('oregairu:auth',e=>{user=e.detail?.user??null});window.addEventListener('oregairu:open-login',()=>{if(!user)open=true});document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})}
 load();
</script>
<div class="relative">
 <button class="btn-plain scale-animation rounded-lg h-11 px-3 font-bold active:scale-95" on:click={()=>open=!open}>{user?user.nickname:'游客 · 登录'}</button>
 {#if open}
 <div class="panel card-base absolute right-0 top-12 w-80 max-w-[86vw] p-5 z-50">
  {#if user}
   <div class="flex items-center gap-3">
    <div class="avatar">{user.nickname?.slice(0,1)||'雪'}</div>
    <div class="min-w-0"><p class="font-bold truncate">{user.nickname}</p><p class="text-sm opacity-60 truncate">{user.email}</p></div>
   </div>
   {#if user.role==='admin'}<a class="menu" href="/admin/panel/">❄ 站长后台</a><a class="menu" href="/admin/">✎ 在线编辑器</a>{/if}
   <a class="menu" href="/me/">个人中心</a><a class="menu" href="/articles/">站长新文章</a>
   <button class="menu text-left w-full" on:click={logout}>退出登录</button>
  {:else}
   <p class="font-bold text-lg">欢迎回来</p>
   <p class="text-sm opacity-60 mb-4">游客可浏览全站；登录后评论、点赞、收藏。邮箱验证码登录，新邮箱自动注册</p>
   <input class="field" bind:value={email} type="email" placeholder="邮箱" on:keydown={e=>e.key==='Enter'&&sendCode()}>
   <div id="ts-box" class="ts"></div>
   <button class="primary" disabled={busy} on:click={sendCode}>{busy?'发送中…':sent?'重新发送验证码':'发送验证码'}</button>
   {#if sent}
    <input class="field code" bind:value={code} inputmode="numeric" maxlength="6" placeholder="6 位验证码" on:keydown={e=>e.key==='Enter'&&login()}>
    <button class="primary" disabled={busy} on:click={login}>{busy?'登录中…':'登录 / 注册'}</button>
   {/if}
  {/if}
  {#if msg}<p class="msg">{msg}</p>{/if}
 </div>
 {/if}
</div>
<style>
 .panel{border-radius:var(--r-xl);box-shadow:var(--sh-blue);animation:pop .18s ease-out}
 @keyframes pop{from{opacity:0;transform:translateY(-4px) scale(.98)}}
 .avatar{width:2.75rem;height:2.75rem;border-radius:9999px;display:grid;place-items:center;font-weight:800;color:#fff;background:var(--primary);flex:none}
 .menu{display:block;margin-top:.6rem;padding:.65rem .8rem;border-radius:var(--r-sm);font-weight:700;transition:.15s}
 .menu:hover{background:var(--btn-plain-bg-hover)}
 .field{width:100%;padding:.7rem .9rem;border-radius:var(--r-sm);margin-bottom:.6rem;background:var(--btn-regular-bg);outline:2px solid transparent;transition:.15s}
  .field:focus{outline-color:var(--primary)}
 .code{letter-spacing:.35em;text-align:center;font-weight:700}
 .primary{width:100%;padding:.7rem;border-radius:var(--r-sm);margin-bottom:.6rem;background:var(--primary);color:#fff;font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.98)} .primary:disabled{opacity:.6}
 .msg{font-size:.85rem;margin-top:.4rem;color:var(--primary)}
</style>
