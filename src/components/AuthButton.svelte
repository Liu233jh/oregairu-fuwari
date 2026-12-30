<script>
 import TurnstileWidget from './TurnstileWidget.svelte';
 import {onMount} from 'svelte';
 let previewSite=false;
 let mode='password',password='',confirmation='',resetForUser=false;
 function setMode(value){if(busy||sent)return;mode=value;tsToken='';msg='';password='';confirmation='';}
 function closePanel(){open=false;password='';confirmation='';if(resetForUser){resetForUser=false;changeEmail();mode='password';}}
 function togglePanel(){if(busy)return;if(open){closePanel();return}open=true;msg='';}
 function openReset(){if(busy)return;resetForUser=!!user;changeEmail();mode='password-reset';email=user?.email||email;open=true;}
 function cancelReset(){if(busy)return;resetForUser=false;changeEmail();mode='password';password='';confirmation='';}
 // A logged-in user already knows their own role; do not probe or expose
 // configured admin addresses in a logged-out registration/reset form.
 $: newPasswordMinimum=resetForUser&&user?.role==='admin'?15:12;
 const validNewPassword=()=>[...password].length>=newPasswordMinimum&&[...password].length<=128&&new TextEncoder().encode(password).length<=512;
 let root; let user=null,open=false,email='',code='',msg='',sent=false,busy=false,tsToken='',widget,resending=false,sentAt=0;
 const notify=()=>{if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user}}))};
 async function load(){try{user=(await(await fetch('/api/me',{cache:'no-store'})).json()).user}catch{}}
 function changeEmail(){if(busy)return;sent=false;resending=false;sentAt=0;code='';tsToken='';msg='';password='';confirmation='';}
 function startResend(){if(busy)return;if(Date.now()-sentAt<60000){msg='请等待1分钟再重新获取验证码';return}resending=true;tsToken='';msg=mode!=='register'?'请点击重新发送；已收到邮件可先尝试登录。':'请验证后重新发送；如果已收到上一封邮件，可先尝试登录。';}
 async function sendCode(){
  if(busy||mode==='password'||(sent&&!resending))return;
  email=email.trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){msg='先填正确的邮箱';return}
  if(mode==='register'&&!tsToken){msg='请先完成人机验证';return}
  busy=true;msg='';let success=false;
  try{
   const r=await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,mode,turnstile:tsToken})});
   const d=await r.json();
   if(r.ok&&d.ok){success=true;sent=true;resending=false;sentAt=Date.now();code='';msg=mode==='register'?'验证码已发送，10分钟内有效，请使用最新邮件。':'若邮箱已在本站注册，请查收验证码（10分钟内有效）。首次访问请先注册；如刚获取过其他验证码，等待1分钟后重发。'}
   else msg=d.error||'发送失败，请重试';
  }catch{msg='网络不太顺，稍后再试'}
  finally{tsToken='';if(!success)widget?.reset();busy=false}
 }
 async function loginPassword(){
  if(busy)return;
  email=email.trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!password){msg='请填写邮箱和密码';return}
  busy=true;msg='';
  try{
   const r=await fetch('/api/auth/password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});
   const d=await r.json();
   if(!r.ok||!d.user){msg=d.error||'登录失败，请重试';return}
   user=d.user;await load();
   if(!user){msg='浏览器未保存登录状态，请重新登录。';return}
   closePanel();notify();
  }catch{msg='网络不太顺，稍后再试'}finally{busy=false;password=''}
 }
 async function login(){
  if(busy||!sent)return;
  code=code.trim();
  if(!/^\d{6}$/.test(code)){msg='请填写6位数字验证码';return}
  if((mode==='password-reset'||(mode==='register'&&password))&&(!validNewPassword()||password!==confirmation)){msg=`请输入一致的${newPasswordMinimum}–128字符密码（管理员至少15字符）`;return}
  busy=true;msg='';
  try{
   const r=await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,mode,code,...((mode==='password-reset'||mode==='register')&&password?{password}:{})})});
   const d=await r.json();
   if(!r.ok||!d.user){msg=d.error||'登录失败，请重试';if(d.reason==='code_mismatch'&&Number.isInteger(d.remaining))msg+='（还可尝试 '+d.remaining+' 次）';return}
   code='';sent=false;resending=false;sentAt=0;tsToken='';user=d.user;await load();
   if(!user){msg='验证码已通过，但浏览器未保存登录状态。请使用浏览器打开本站后重新获取验证码。';return}
   resetForUser=false;mode='password';closePanel();notify();
  }catch{msg='网络不太顺，稍后再试'}finally{busy=false}
 }
 async function logout(){try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok){msg='退出失败，请重试';return}user=null;open=false;notify()}catch{msg='退出失败，请重试'}}
 onMount(()=>{previewSite=window.location.hostname==='preview.oregairu.top';const closeOutside=e=>{if(open&&!root?.contains(e.target)&&!busy)closePanel()};const closeEscape=e=>{if(e.key==='Escape'&&!busy)closePanel()};document.addEventListener('pointerdown',closeOutside);document.addEventListener('keydown',closeEscape);const onAuth=e=>{user=e.detail?.user??null};const onOpen=()=>{if(!user)open=true};const onReset=()=>openReset();const onVisible=()=>{if(!document.hidden)load()};window.addEventListener('oregairu:auth',onAuth);window.addEventListener('oregairu:open-login',onOpen);window.addEventListener('oregairu:password-reset',onReset);document.addEventListener('visibilitychange',onVisible);load();return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeEscape);window.removeEventListener('oregairu:auth',onAuth);window.removeEventListener('oregairu:open-login',onOpen);window.removeEventListener('oregairu:password-reset',onReset);document.removeEventListener('visibilitychange',onVisible)}});

</script>
<div class="relative" bind:this={root}>
 <button class="btn-plain scale-animation rounded-lg h-11 px-2 font-bold active:scale-95 max-w-[8rem] truncate" aria-expanded={open} on:click={togglePanel}>{user?user.nickname:'游客 · 登录'}</button>
 {#if open}
 <div class="panel auth-panel card-base absolute right-0 top-12 w-80 max-w-[86vw] p-5 z-50">
  {#if user&&!resetForUser}
   <div class="flex items-center gap-3">
    <div class="avatar">{user.nickname?.slice(0,1)||'雪'}</div>
    <div class="min-w-0"><p class="font-bold truncate">{user.nickname}</p><p class="text-sm opacity-60 truncate">{user.email}</p></div>
   </div>
   {#if user.role==='admin'}<a class="menu" on:click={()=>open=false} href="/admin/panel/">❄ 站长后台</a><a class="menu" on:click={()=>open=false} href="/admin/">✎ 在线编辑器</a>{/if}
   <a class="menu" on:click={()=>open=false} href="/me/">个人中心</a><a class="menu" on:click={()=>open=false} href="/articles/">春学专栏</a>
   <button class="menu text-left w-full" on:click={openReset}>设置 / 修改密码</button>
   <button class="menu text-left w-full" on:click={logout}>退出登录</button>
  {:else}
   <p class="font-bold text-lg">{mode==='password-reset'?'设置 / 重置密码':'欢迎回来'}</p>
   <p class="text-sm opacity-60 mb-3">{mode==='password-reset'?'先验证原邮箱，然后设置新密码；重置后其他登录会话失效。':mode==='register'?'新用户完成邮箱与人机验证即可注册。':'邮箱密码和验证码都可以登录。'}</p>
   {#if previewSite}<p class="text-xs opacity-75 mb-3">先行体验服：账号与正式服独立。首次来这里请先注册。</p>{/if}
   {#if !sent&&mode!=='password-reset'}<div class="auth-modes" aria-label="认证方式">
    <button type="button" class:chosen={mode==='password'} aria-pressed={mode==='password'} disabled={busy} on:click={()=>setMode('password')}>密码登录</button>
    <button type="button" class:chosen={mode==='login'} aria-pressed={mode==='login'} disabled={busy} on:click={()=>setMode('login')}>验证码登录</button>
    <button type="button" class:chosen={mode==='register'} aria-pressed={mode==='register'} disabled={busy} on:click={()=>setMode('register')}>注册</button>
   </div>{/if}
   <input class="field" bind:value={email} type="email" autocomplete="email" aria-label="邮箱" disabled={busy||sent||resetForUser} placeholder="邮箱" on:keydown={e=>e.key==='Enter'&&(mode==='password'?loginPassword():sendCode())}>
   {#if mode==='password'}
    <input class="field" type="password" bind:value={password} aria-label="密码" autocomplete="current-password" maxlength="256" placeholder="密码" disabled={busy} on:keydown={e=>e.key==='Enter'&&loginPassword()}>
    <button class="primary" disabled={busy||!email||!password} on:click={loginPassword}>{busy?'登录中…':'登录'}</button>
    <button class="reset-link" type="button" disabled={busy} on:click={openReset}>还没设置密码 / 忘记密码？</button>
   {:else}
    {#if !sent||resending}
     {#if mode==='register'}<TurnstileWidget bind:token={tsToken} bind:this={widget} />{/if}
     <button class="primary" disabled={busy||(mode==='register'&&!tsToken)} on:click={sendCode}>{busy?'发送中…':sent?'重新发送验证码':'发送验证码'}</button>
    {/if}
    {#if sent}
     <input class="field code" bind:value={code} inputmode="numeric" autocomplete="one-time-code" aria-label="6位验证码" maxlength="6" placeholder="6 位验证码" on:keydown={e=>e.key==='Enter'&&mode==='login'&&login()}>
     {#if mode==='password-reset'||mode==='register'}
      <input class="field" type="password" bind:value={password} aria-label="新密码" autocomplete="new-password" maxlength="256" placeholder={mode==='register'?`设置密码（可选，至少${newPasswordMinimum}字符）`:`新密码（至少${newPasswordMinimum}字符）`} aria-describedby="password-policy-hint" disabled={busy}>
      <p id="password-policy-hint" class="password-policy-hint">普通用户12–128字符，管理员15–128字符。推荐使用长口令。</p>
      {#if password}<input class="field" type="password" bind:value={confirmation} aria-label="确认新密码" autocomplete="new-password" maxlength="256" placeholder="确认密码" disabled={busy} on:keydown={e=>e.key==='Enter'&&login()}>{/if}
     {/if}
     <button class="primary" disabled={busy} on:click={login}>{busy?'处理中…':mode==='password-reset'?'验证并设置密码':mode==='login'?'登录':'注册'}</button>
     <div class="retry-actions">
      {#if resending}<button disabled={busy} on:click={()=>{resending=false;tsToken='';msg='可直接输入已收到的验证码。'}}>取消重发</button>{:else}<button disabled={busy} on:click={startResend}>重新获取</button>{/if}
      {#if !resetForUser}<button disabled={busy} on:click={changeEmail}>更换邮箱</button>{/if}
     </div>
    {/if}
    {#if mode==='password-reset'}<button class="reset-link" type="button" disabled={busy} on:click={cancelReset}>返回{resetForUser?'个人菜单':'登录'}</button>{/if}
   {/if}
  {/if}
  {#if msg}<p class="msg">{msg}</p>{/if}
 </div>
 {/if}
</div>
<style>
 .auth-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.25rem;margin-bottom:.7rem;font-size:.84rem}
 .auth-modes button{padding:.45rem .2rem;border:1px solid transparent;border-radius:.5rem;line-height:1.5}
 .auth-modes button.chosen{border-color:var(--accent-ink);color:var(--accent-ink);font-weight:700}

 :global(#navbar) .auth-panel{background:var(--card-bg);max-height:calc(100dvh - 5rem);overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--line-divider)}
 .panel{border-radius:var(--r-xl);box-shadow:var(--sh-blue);animation:pop .18s ease-out}
 @keyframes pop{from{opacity:0;transform:translateY(-4px) scale(.98)}}
 .avatar{width:2.75rem;height:2.75rem;border-radius:9999px;display:grid;place-items:center;font-weight:800;color:var(--action-fg);background:var(--action-bg);flex:none}
 .menu{display:block;margin-top:.6rem;padding:.65rem .8rem;border-radius:var(--r-sm);font-weight:700;transition:.15s}
 .menu:hover{background:var(--btn-plain-bg-hover)}
 .field{width:100%;padding:.7rem .9rem;border-radius:var(--r-sm);margin-bottom:.6rem;background:var(--btn-regular-bg);outline:2px solid transparent;transition:.15s}
  .field:focus{outline-color:var(--accent-ink)}
 .code{letter-spacing:.35em;text-align:center;font-weight:700}
 .primary{width:100%;padding:.7rem;border-radius:var(--r-sm);margin-bottom:.6rem;background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.98)} .primary:disabled{opacity:.6}
 .retry-actions{display:flex;justify-content:space-between;gap:.65rem;margin-top:.5rem;font-size:.8rem;color:var(--accent-ink)}
 .retry-actions button:disabled{opacity:.5}
 .password-policy-hint{font-size:.73rem;line-height:1.5;opacity:.7;margin:-.25rem 0 .6rem}
 .reset-link{font-size:.8rem;color:var(--accent-ink);text-align:left;padding:.3rem 0}
 .msg{font-size:.85rem;margin-top:.4rem;color:var(--accent-ink)}
</style>
