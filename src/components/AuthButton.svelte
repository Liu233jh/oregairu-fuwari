<script>
 import TurnstileWidget from './TurnstileWidget.svelte';
 import {onMount} from 'svelte';
 let mode='login';
 function setMode(value){if(busy||sent)return;mode=value;tsToken='';msg='';}
 let root; let user=null,open=false,email='',code='',msg='',sent=false,busy=false,tsToken='',widget,resending=false,sentAt=0;
 const notify=()=>{if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user}}))};
 async function load(){try{user=(await(await fetch('/api/me',{cache:'no-store'})).json()).user}catch{}}
 function changeEmail(){if(busy)return;sent=false;resending=false;sentAt=0;code='';tsToken='';msg='';}
 function startResend(){if(busy)return;if(Date.now()-sentAt<60000){msg='请等待1分钟再重新获取验证码';return}resending=true;tsToken='';msg=mode==='login'?'请点击重新发送；已收到邮件可先尝试登录。':'请验证后重新发送；如果已收到上一封邮件，可先尝试登录。';}
 async function sendCode(){
  if(busy||(sent&&!resending))return;
  email=email.trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){msg='先填正确的邮箱';return}
  if(mode==='register'&&!tsToken){msg='请先完成人机验证';return}
  busy=true;msg='';let success=false;
  try{
   const r=await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,mode,turnstile:tsToken})});
   const d=await r.json();
   if(r.ok&&d.ok){success=true;sent=true;resending=false;sentAt=Date.now();code='';msg=mode==='login'?'若邮箱已注册，请查收验证码（10分钟内有效）。新用户请选择注册。':'验证码已发送，10分钟内有效，请使用最新一封邮件的6位数字。'}
   else msg=d.error||'发送失败，请重试';
  }catch{msg='网络不太顺，稍后再试'}
  finally{tsToken='';if(!success)widget?.reset();busy=false}
 }
 async function login(){
  if(busy||!sent)return;
  code=code.trim();
  if(!/^\d{6}$/.test(code)){msg='请填写6位数字验证码';return}
  busy=true;msg='';
  try{
   const r=await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,mode,code})});
   const d=await r.json();
   if(!r.ok||!d.user){msg=d.error||'登录失败，请重试';if(d.reason==='code_mismatch'&&Number.isInteger(d.remaining))msg+='（还可尝试 '+d.remaining+' 次）';return}
   code='';sent=false;resending=false;sentAt=0;tsToken='';user=d.user;await load();
   if(!user){msg='验证码已通过，但浏览器未保存登录状态。请使用浏览器打开本站后重新获取验证码。';return}
   open=false;notify();
  }catch{msg='网络不太顺，稍后再试'}finally{busy=false}
 }
 async function logout(){try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok){msg='退出失败，请重试';return}user=null;open=false;notify()}catch{msg='退出失败，请重试'}}
 onMount(()=>{const closeOutside=e=>{if(open&&!root?.contains(e.target))open=false};const closeEscape=e=>{if(e.key==='Escape')open=false};document.addEventListener('pointerdown',closeOutside);document.addEventListener('keydown',closeEscape);const onAuth=e=>{user=e.detail?.user??null};const onOpen=()=>{if(!user)open=true};const onVisible=()=>{if(!document.hidden)load()};window.addEventListener('oregairu:auth',onAuth);window.addEventListener('oregairu:open-login',onOpen);document.addEventListener('visibilitychange',onVisible);load();return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeEscape);window.removeEventListener('oregairu:auth',onAuth);window.removeEventListener('oregairu:open-login',onOpen);document.removeEventListener('visibilitychange',onVisible)}});

</script>
<div class="relative" bind:this={root}>
 <button class="btn-plain scale-animation rounded-lg h-11 px-2 font-bold active:scale-95 max-w-[8rem] truncate" aria-expanded={open} on:click={()=>open=!open}>{user?user.nickname:'游客 · 登录'}</button>
 {#if open}
 <div class="panel card-base absolute right-0 top-12 w-80 max-w-[86vw] p-5 z-50">
  {#if user}
   <div class="flex items-center gap-3">
    <div class="avatar">{user.nickname?.slice(0,1)||'雪'}</div>
    <div class="min-w-0"><p class="font-bold truncate">{user.nickname}</p><p class="text-sm opacity-60 truncate">{user.email}</p></div>
   </div>
   {#if user.role==='admin'}<a class="menu" on:click={()=>open=false} href="/admin/panel/">❄ 站长后台</a><a class="menu" on:click={()=>open=false} href="/admin/">✎ 在线编辑器</a>{/if}
   <a class="menu" on:click={()=>open=false} href="/me/">个人中心</a><a class="menu" on:click={()=>open=false} href="/articles/">春学专栏</a>
   <button class="menu text-left w-full" on:click={logout}>退出登录</button>
  {:else}
   <p class="font-bold text-lg">欢迎回来</p>
   <p class="text-sm opacity-60 mb-4">游客可浏览全站；已有账号直接用邮箱登录，新用户注册需人机验证。</p>
   {#if !sent}<div class="auth-modes" aria-label="登录或注册">
    <button type="button" class:chosen={mode==='login'} aria-pressed={mode==='login'} disabled={busy} on:click={()=>setMode('login')}>已有账号 · 登录</button>
    <button type="button" class:chosen={mode==='register'} aria-pressed={mode==='register'} disabled={busy} on:click={()=>setMode('register')}>新用户 · 注册</button>
   </div>{/if}
   <input class="field" bind:value={email} type="email" autocomplete="email" disabled={busy||sent} placeholder="邮箱" on:keydown={e=>e.key==='Enter'&&sendCode()}>
   {#if !sent||resending}
    {#if mode==='register'}<TurnstileWidget bind:token={tsToken} bind:this={widget} />{/if}
    <button class="primary" disabled={busy||(mode==='register'&&!tsToken)} on:click={sendCode}>{busy?'发送中…':sent?'重新发送验证码':'发送验证码'}</button>
   {/if}
   {#if sent}
    <input class="field code" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 位验证码" on:keydown={e=>e.key==='Enter'&&login()}>
    <button class="primary" disabled={busy} on:click={login}>{busy?'登录中…':mode==='login'?'登录':'注册'}</button>
    <div class="retry-actions">
     {#if resending}<button disabled={busy} on:click={()=>{resending=false;tsToken='';msg='可直接输入已收到的验证码。'}}>取消重发</button>{:else}<button disabled={busy} on:click={startResend}>重新获取</button>{/if}
     <button disabled={busy} on:click={changeEmail}>更换邮箱</button>
    </div>
   {/if}
  {/if}
  {#if msg}<p class="msg">{msg}</p>{/if}
 </div>
 {/if}
</div>
<style>
 .auth-modes{display:grid;grid-template-columns:1fr 1fr;gap:.35rem;margin-bottom:.7rem;font-size:.84rem}
 .auth-modes button{padding:.5rem;border:1px solid transparent;border-radius:.5rem;line-height:1.5}
 .auth-modes button.chosen{border-color:var(--primary);color:var(--primary);font-weight:700}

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
 .retry-actions{display:flex;justify-content:space-between;gap:.65rem;margin-top:.5rem;font-size:.8rem;color:var(--primary)}
 .retry-actions button:disabled{opacity:.5}
 .msg{font-size:.85rem;margin-top:.4rem;color:var(--primary)}
</style>
