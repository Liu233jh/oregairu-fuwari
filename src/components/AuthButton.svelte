<script>
 import TurnstileWidget from './TurnstileWidget.svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 import {onMount,tick} from 'svelte';
 import {sharedRead} from '../scripts/shared-read';
 let previewSite=false,root,dialog,menuOpen=false,modalOpen=false,user=null;
 let profileGeneration=0,identityGeneration=0;
 let accountHint='',authFeedback='',feedbackTimer,reauthFor=null;
 let mode='password',email='',password='',confirmation='',code='',msg='',notice='',sent=false,busy=false,tsToken='',widget,resending=false,retryAt=0,retryEmail='',now=Date.now(),showPassword=false,setPassword=true,resetForUser=false;
 $: isRegistration=mode==='register';
 $: isReset=mode==='password-reset';
 $: wantsPassword=isReset||(isRegistration&&setPassword);
 $: minimum=resetForUser&&(user?.role==='admin'||user?.adminEligible)?10:8;
 $: waitSeconds=retryEmail===email.trim().toLowerCase()?Math.max(0,Math.ceil((retryAt-now)/1000)):0;
 function setCooldown(seconds){now=Date.now();retryAt=now+Math.max(1,seconds)*1000;retryEmail=cleanEmail();}
 const cooldownText=()=>waitSeconds>60?Math.ceil(waitSeconds/60)+' 分钟后重发':waitSeconds+' 秒后重发';
 $: title=reauthFor?'验证当前账号邮箱':isRegistration?'创建你的账号':isReset?'设置 / 重置密码':sent?'查收邮箱验证码':'欢迎回来';
 $: description=reauthFor?(sent?'填写最新邮件中的 6 位验证码。成功后将返回安全页。':'为开启或更新管理员二次验证，请验证当前账号邮箱。取消不会退出现有登录。'):isRegistration?(sent?'验证邮箱并选择登录方式。':'加入奉仕部，收藏喜欢的语录。'):isReset?'验证邮箱后设置新密码。':sent?'输入最新邮件中的 6 位数字。':'继续收藏、追番和参与讨论。';
 const notify=(remote=false)=>window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user,remote}}));
 function profileFields(next){return {nickname:next.nickname,avatarUrl:next.avatarUrl,avatarKey:next.avatarKey,customAvatar:next.customAvatar};}
 async function load(fresh=false){const identityVersion=identityGeneration,profileVersion=profileGeneration;try{const d=await sharedRead('/api/me',fresh);if(!('user' in d))return false;const next=d.user??null;if(identityVersion!==identityGeneration)return false;user=next&&user?.id===next.id&&profileVersion!==profileGeneration?{...next,...profileFields(user)}:next;return true}catch{return false}}
 function clearStep(){accountHint='';sent=false;resending=false;code='';password='';confirmation='';tsToken='';msg='';notice='';showPassword=false;setPassword=true;}
 async function focusEntry(){await tick();dialog?.querySelector('[data-focus]')?.focus()}
 async function switchMode(value){if(busy||reauthFor)return;clearStep();mode=value;resetForUser=value==='password-reset'&&!!user;if(resetForUser)email=user.email;await focusEntry()}
 async function openAuth(value='password',subject=null){
  if(busy||reauthFor)return;
  menuOpen=false;clearStep();reauthFor=subject;mode=subject?'login':value;resetForUser=value==='password-reset'&&!!user;
  if(reauthFor)email=reauthFor.email;else if(resetForUser)email=user.email;
  modalOpen=true;await tick();
  if(dialog&&!dialog.open)dialog.showModal();
  await focusEntry();
 }
 function closeAuth(){if(busy)return;dialog?.close();modalOpen=false;clearStep();mode='password';resetForUser=false;reauthFor=null;email='';}
 const reauthError=message=>window.dispatchEvent(new CustomEvent('oregairu:security-reauth-error',{detail:{message}}));
 async function openSecurityReauth(e){
  e.preventDefault();
  if(busy||modalOpen){reauthError('请先关闭其他登录窗口。');return;}
  // Never accept an email originating from an event, query string, or form
  // field. Resolve the current authenticated administrator from the server.
  if(!await load(true)||!user||user.id!==e.detail?.userId||!(user.role==='admin'||user.adminEligible)||!user.email){
   reauthError('登录状态已变化或暂时无法核对，请刷新安全页重试。');return;
  }
  if(busy||modalOpen){reauthError('请先关闭其他登录窗口。');return;}
  await openAuth('login',Object.freeze({id:user.id,email:user.email.trim().toLowerCase()}));
 }
 async function ensureReauthIdentity(){
  if(!reauthFor)return true;
  const expected=reauthFor;
  if(!await load(true)||reauthFor!==expected||!user||user.id!==expected.id||user.email?.trim().toLowerCase()!==expected.email){
   msg='当前登录状态已变化或暂时无法核对。请取消并回到安全页刷新后重试。';return false;
  }
  return true;
 }
 function cancelDialog(e){e.preventDefault();closeAuth()}
 function closeBackdrop(e){if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeAuth()}}
 function togglePanel(){if(busy)return;if(user){menuOpen=!menuOpen;msg=''}else openAuth()}
 function openReset(){openAuth('password-reset')}
 function prefetchProfile(){if(user)void sharedRead('/api/my-activity').catch(()=>{});}

 function backToEmail(){if(busy||reauthFor)return;clearStep();focusEntry()}
 function startResend(){if(busy||waitSeconds>0)return;resending=true;tsToken='';msg='';notice='';if(!isRegistration)sendCode();}
 function cancelResend(){resending=false;tsToken='';msg='';notice='';focusEntry();}
 const cleanEmail=()=>reauthFor?reauthFor.email:email.trim().toLowerCase();
 const emailValid=()=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail());
 const cleanCode=value=>String(value||'').normalize('NFKC').replace(/[^0-9]/g,'').slice(0,6);
 function newPasswordValid(){const n=[...password].length;return n>=minimum&&n<=15&&password===confirmation}
 async function sendCode(){
  if(busy||waitSeconds>0||mode==='password'||(sent&&!resending))return;
  email=cleanEmail();if(!emailValid()){msg='请输入正确的邮箱地址。';return;}
  if(isRegistration&&!tsToken){msg='请先完成人机验证。';return;}
  if(navigator.onLine===false){msg='网络暂时断开，恢复连接后可继续，邮箱不会清空。';return;}
  busy=true;msg='';notice='';accountHint='';let success=false,requestStarted=false,slowTimer,deadline;
  try{
   if(!await ensureReauthIdentity())return;
   const controller=new AbortController();
   slowTimer=setTimeout(()=>{if(busy)notice='网络较慢，正在确认验证码发送状态，请稍候。'},8000);
   deadline=setTimeout(()=>controller.abort(),35000);
   requestStarted=true;
   const r=await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:cleanEmail(),mode:reauthFor?'login':mode,turnstile:tsToken}),signal:controller.signal});
   const d=await r.json();
   notice='';
   if(r.ok&&d.ok){success=true;sent=true;resending=false;setCooldown(Number(d.retryAfter)||30);code='';notice=d.delivery==='unconfirmed'?'发信状态暂未确认。如果已收到验证码可直接输入；也可稍后重发。':isRegistration?'注册验证码已发送，10 分钟内有效。':'验证码已发送，请查收最新邮件。';}
   else if(!reauthFor&&(d.reason==='account_not_registered'||d.reason==='account_already_registered')){sent=false;resending=false;code='';accountHint=d.reason;msg='';focusEntry();}
   else {msg=d.error||'暂时无法发送，请重试。';if(r.status===429&&Number(d.retryAfter)>0)setCooldown(d.retryAfter);}
  }catch{
   notice='';
   if(isRegistration&&requestStarted){
    // The request may already have reached the server. Never automatically
    // send another email; preserve access to any OTP that did arrive.
    success=true;sent=true;resending=false;setCooldown(30);code='';
    notice='暂未确认邮件是否发送成功。若已收到验证码，可以直接输入；也可稍后手动重发。';
   }else msg='网络连接异常，请稍后重试。';
  }
  finally{clearTimeout(slowTimer);clearTimeout(deadline);tsToken='';if(!success)widget?.reset();busy=false;if(success)focusEntry();}
 }
 async function finishAuth(d){
  const securityFlow=reauthFor;
  if(securityFlow&&d.user?.id!==securityFlow.id){msg='返回账号与当前账号不一致，请取消后刷新安全页核对。';return false;}
  const loaded=await load(true);
  if(!loaded||!user||user.id!==d.user.id){msg='未能确认浏览器登录状态，请刷新后检查，必要时重新登录。';return false;}
  dialog?.close();modalOpen=false;clearStep();mode='password';resetForUser=false;reauthFor=null;email='';notify();
  if(securityFlow){authFeedback=user.adminMfaRequired?'邮箱验证成功，请先在安全页完成本次二次验证，然后确认站长密码。':'邮箱验证成功，请在安全页于 10 分钟内确认站长密码。';clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>authFeedback='',7000)}
  else if(user.adminMfaRequired){authFeedback='已登录普通会话。站长请在账号安全中完成二次验证。';clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>authFeedback='',7000)}
  else if(d.registrationOutcome){authFeedback=d.registrationOutcome==='existing'?'该邮箱已有账号，已登录原账号。':'注册成功，欢迎加入奉仕部。';clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>authFeedback='',5000);}
  return true;
 }
 async function loginPassword(){
  if(busy||reauthFor)return;email=cleanEmail();if(!emailValid()||!password){msg='请填写邮箱与密码。';return;}
  busy=true;msg='';
  try{const r=await fetch('/api/auth/password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});const d=await r.json();
   if(!r.ok||!d.user){msg=d.error||'登录失败，请重试。';return;}
   await finishAuth(d);
  }catch{msg='网络连接异常，请稍后重试。';}finally{busy=false;password='';}
 }
 async function confirmCode(){
  if(busy||!sent)return;code=cleanCode(code);
  if(!/^\d{6}$/.test(code)){msg='请输入 6 位数字验证码。';return;}
  if(wantsPassword&&!newPasswordValid()){msg=password!==confirmation?'两次输入的密码不一致。':`请输入 ${minimum}–15 个字符的密码。`;return;}
  busy=true;msg='';
  try{
   if(!await ensureReauthIdentity())return;
   const r=await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:cleanEmail(),mode:reauthFor?'login':mode,code,...(wantsPassword&&!reauthFor?{password}:{})})});const d=await r.json();
   if(!r.ok||!d.user){msg=d.error||'验证失败，请重试。';if(d.reason==='code_mismatch'&&Number.isInteger(d.remaining))msg+='（剩余 '+d.remaining+' 次）';return;}
   await finishAuth(d);
  }catch{msg='网络连接异常，请稍后重试。';}finally{busy=false;}
 }
 async function logout(){if(busy)return;busy=true;msg='';try{const r=await fetch('/api/auth/logout',{method:'POST'});if(!r.ok){msg='退出失败，请重试。';return}user=null;menuOpen=false;notify()}catch{msg='退出失败，请重试。'}finally{busy=false}}
 onMount(()=>{
  previewSite=window.location.hostname==='preview.oregairu.top';
  const timer=setInterval(()=>{if(retryAt>0)now=Date.now()},1000);
  const outside=e=>{if(menuOpen&&!root?.contains(e.target)&&!busy)menuOpen=false};
  const escape=e=>{if(e.key==='Escape'&&menuOpen&&!busy)menuOpen=false};
  const onAuth=e=>{identityGeneration++;user=e.detail?.user??null};
  const onProfile=e=>{const next=e.detail?.user;if(user&&next?.id===user.id){profileGeneration++;user={...user,...profileFields(next)};}};
  const onOpen=e=>{if(!user)openAuth(e.detail?.mode==='register'?'register':'password')};
  const onReset=()=>openReset();
  const identityStamp=u=>[u?.id,u?.role,u?.adminMfaEnrolled,u?.adminMfaRequired,u?.adminSecurityUnavailable].join(':');
  const onVisible=async()=>{if(document.hidden)return;const old=user,before=identityStamp(old);if(!await load(true))return;if(before!==identityStamp(user))notify();else if(user&&(old?.nickname!==user.nickname||old?.avatarUrl!==user.avatarUrl))window.dispatchEvent(new CustomEvent('oregairu:profile',{detail:{user}}));};
  const onRemoteAuth=async()=>{if(busy)return;menuOpen=false;user=null;notify(true);if(await load(true))notify(true);};
  const onRemoteProfile=async()=>{if(busy)return;const before=user?.id;if(await load(true)){if(before!==user?.id)notify(true);else if(user)window.dispatchEvent(new CustomEvent('oregairu:profile',{detail:{user,remote:true}}));}};
  window.addEventListener('oregairu:remote-auth',onRemoteAuth);window.addEventListener('oregairu:remote-profile',onRemoteProfile);
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('oregairu:auth',onAuth);window.addEventListener('oregairu:profile',onProfile);window.addEventListener('oregairu:open-login',onOpen);window.addEventListener('oregairu:password-reset',onReset);window.addEventListener('oregairu:security-reauth',openSecurityReauth);load();
  return()=>{window.removeEventListener('oregairu:remote-auth',onRemoteAuth);window.removeEventListener('oregairu:remote-profile',onRemoteProfile);clearInterval(timer);clearTimeout(feedbackTimer);dialog?.close();document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('oregairu:auth',onAuth);window.removeEventListener('oregairu:profile',onProfile);window.removeEventListener('oregairu:open-login',onOpen);window.removeEventListener('oregairu:password-reset',onReset);window.removeEventListener('oregairu:security-reauth',openSecurityReauth)};
 });
</script>

<div class="relative" bind:this={root}>
 {#if authFeedback}<p class="auth-success" role="status">{authFeedback}</p>{/if}
 <button class="btn-plain scale-animation rounded-lg h-11 px-2 font-bold active:scale-95 max-w-[8rem] truncate" aria-expanded={menuOpen||modalOpen} aria-haspopup={user?'true':'dialog'} on:click={togglePanel}>{#if user}<span class="nav-member"><MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="1.65rem" eager={true}/><span>{user.nickname}</span></span>{:else}游客 · 登录{/if}</button>
 {#if menuOpen&&user}
 <div class="account-menu card-base absolute right-0 top-12 z-50">
  <div class="identity"><MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="2.75rem" eager={true}/><div class="min-w-0"><strong class="block truncate">{user.nickname}</strong><span class="account-email">{user.email}</span>{#if user.role==='admin'}<span class="role">{user.adminMfaEnrolled?'站长 · 本设备已验证':'站长'}</span>{:else if user.adminMfaRequired}<span class="role">站长 · 本设备待验证</span>{/if}</div></div>
  {#if user.role==='admin'}<a class="menu" on:click={()=>menuOpen=false} href="/admin/panel/">❄　站长后台</a><a class="menu" on:click={()=>menuOpen=false} href="/admin/">✎　在线编辑器</a>{/if}
  <a class="menu" on:pointerdown={prefetchProfile} on:click={()=>{prefetchProfile();menuOpen=false}} href="/me/">个人中心 ↗</a>
  <a class="menu" on:click={()=>menuOpen=false} href="/me/security/">{user.adminMfaRequired?'完成站长二次验证':'账号安全与设备'} ↗</a>
  <button type="button" class="menu" on:click={openReset}>设置 / 修改密码</button>
  <button type="button" class="menu logout" disabled={busy} on:click={logout}>退出当前设备</button>
  {#if msg}<p class="feedback" role="alert">{msg}</p>{/if}
 </div>
 {/if}
 {#if modalOpen}
 <dialog bind:this={dialog} class="auth-dialog" aria-labelledby="auth-title" on:cancel={cancelDialog} on:click={closeBackdrop}>
  <header class="auth-heading">
   <div class="auth-brand"><span class="brand-mark">奉</span><div><span>OREGAIRU / MEMBER</span><small>奉仕部 · 会员档案</small></div></div>
   <button type="button" class="close" aria-label={reauthFor?'取消邮箱验证':'关闭登录窗口'} disabled={busy} on:click={closeAuth}>×</button>
  </header>
  <div class="auth-body">
   {#if isRegistration||isReset}
   <div class="steps" aria-label={sent?'第2步，共2步':'第1步，共2步'}><span class:active={!sent}><b>{sent?'✓':'1'}</b>邮箱验证</span><i></i><span class:active={sent}><b>2</b>{isReset?'设置密码':'完成注册'}</span></div>
   {/if}
   <h2 id="auth-title">{title}</h2><p class="intro">{description}</p>
   {#if previewSite}<div class="environment-note"><span>体验服</span><p>{reauthFor?'正在验证当前体验服账号。':'账号与正式服独立，首次来访请注册。'}</p></div>{/if}
   {#if !reauthFor&&!isRegistration&&!isReset&&!sent}
   <div class="auth-tabs" aria-label="登录方式">
    <button type="button" class:active={mode==='password'} aria-pressed={mode==='password'} disabled={busy} on:click={()=>switchMode('password')}>密码登录</button>
    <button type="button" class:active={mode==='login'} aria-pressed={mode==='login'} disabled={busy} on:click={()=>switchMode('login')}>邮箱验证码</button>
   </div>
   {/if}
   {#if !sent}
   <form on:submit|preventDefault={mode==='password'?loginPassword:sendCode} novalidate>
    <label for="auth-email">邮箱</label>
    <input id="auth-email" class="field" data-focus={reauthFor?undefined:''} type="email" autocomplete="email" bind:value={email} on:input={()=>accountHint=''} disabled={busy||resetForUser||!!reauthFor} placeholder="name@example.com">
    {#if accountHint&&!reauthFor}<div class="account-hint" role="status"><span>{accountHint==='account_already_registered'?'该邮箱已注册。':'该邮箱尚未注册。'}</span><button type="button" class="text-link" disabled={busy} on:click={()=>switchMode(accountHint==='account_already_registered'?'login':'register')}>{accountHint==='account_already_registered'?'去登录 →':'去注册 →'}</button></div>{/if}
    {#if mode==='password'}
     <div class="field-label"><label for="auth-password">密码</label><button type="button" class="text-link" disabled={busy} on:click={openReset}>忘记密码？</button></div>
     <div class="password-field"><input id="auth-password" class="field" type={showPassword?'text':'password'} bind:value={password} autocomplete="current-password" maxlength="256" placeholder="输入密码" disabled={busy}><button type="button" class="reveal" aria-label={showPassword?'隐藏密码':'显示密码'} on:click={()=>showPassword=!showPassword}>{showPassword?'隐藏':'显示'}</button></div>
     {#if msg}<div class="account-hint password-hint" role="alert"><span>{msg}</span><button type="button" class="text-link" disabled={busy} on:click={()=>switchMode('login')}>改用验证码 →</button></div>{/if}
     <button type="submit" class="primary" disabled={busy||!email||!password}>{busy?'登录中…':'登录'}</button>
    {:else}
     {#if isRegistration}<div class="verification"><span class="field-hint">请完成安全验证后继续。</span><TurnstileWidget bind:token={tsToken} bind:this={widget}/></div>{/if}
     <button type="submit" class="primary" data-focus={reauthFor?'':undefined} disabled={busy||waitSeconds>0||!email||(isRegistration&&!tsToken)}>{busy?'发送中…':waitSeconds>0?cooldownText():'发送验证码'}</button>
     {#if isReset}<p class="small-note">密码重置后，其他设备的登录会话将退出。</p>{/if}
    {/if}
   </form>
   {:else if resending}
   <div class="mail-summary"><span>发送至</span><strong>{email}</strong></div>
   {#if isRegistration}<TurnstileWidget bind:token={tsToken} bind:this={widget}/>{/if}
   <button type="button" class="primary" disabled={busy||waitSeconds>0||(isRegistration&&!tsToken)} on:click={sendCode}>{busy?'发送中…':waitSeconds>0?cooldownText():'重新发送验证码'}</button>
   <button type="button" class="text-link back" disabled={busy} on:click={cancelResend}>返回输入已收到的验证码</button>
   {:else}
   <div class="mail-summary"><div><span>验证邮箱</span><strong>{email}</strong></div>{#if !resetForUser&&!reauthFor}<button type="button" class="text-link" disabled={busy} on:click={backToEmail}>更换</button>{/if}</div>
   <form on:submit|preventDefault={confirmCode} novalidate>
    <div class="field-label"><label for="auth-code">6 位验证码</label><button type="button" class="text-link" disabled={busy||waitSeconds>0} on:click={startResend}>{waitSeconds>0?cooldownText():'重新发送'}</button></div>
    <input id="auth-code" data-focus class="field otp" inputmode="numeric" autocomplete="one-time-code" maxlength="24" bind:value={code} on:input={e=>{e.currentTarget.value=cleanCode(e.currentTarget.value)}} placeholder="000000" disabled={busy}>
    {#if isRegistration}<label class="option"><input type="checkbox" bind:checked={setPassword} disabled={busy}>同时设置登录密码</label>{/if}
    {#if wantsPassword}
     <label for="auth-new-password">新密码</label>
     <div class="password-field"><input id="auth-new-password" class="field" type={showPassword?'text':'password'} bind:value={password} autocomplete="new-password" maxlength="30" placeholder={minimum+'–15 个字符'} disabled={busy} aria-describedby="auth-password-rule"><button type="button" class="reveal" aria-label={showPassword?'隐藏密码':'显示密码'} on:click={()=>showPassword=!showPassword}>{showPassword?'隐藏':'显示'}</button></div>
     <p class="field-hint" id="auth-password-rule">普通用户 8–15 字符，管理员 10–15 字符。不强制符号，请避免常见弱密码。</p>
     <label for="auth-confirm">确认密码</label><input id="auth-confirm" class="field" type={showPassword?'text':'password'} bind:value={confirmation} autocomplete="new-password" maxlength="30" placeholder="再输入一次密码" disabled={busy}>
    {:else if isRegistration}<p class="small-note">可直接使用邮箱验证码登录，稍后在个人中心设置密码。</p>{/if}
    <button type="submit" class="primary" disabled={busy||code.length!==6}>{busy?'正在验证…':isRegistration?'完成注册':isReset?'验证并设置密码':reauthFor?'验证并返回安全页':'验证并登录'}</button>
   </form>
   {/if}
   {#if sent&&!isRegistration&&!resending}<p class="small-note">未收到邮件？请查看垃圾箱，或稍后重新发送。</p>{/if}
   {#if msg&&mode!=='password'}<div class="feedback" role="alert">{msg}</div>{:else if notice}<div class="notice" role="status">{notice}</div>{/if}
   <footer class="auth-footer">
    {#if reauthFor}<button type="button" class="text-link" disabled={busy} on:click={closeAuth}>取消验证，返回安全页</button>
    {:else if isRegistration}<span>已有账号？</span><button type="button" class="text-link" disabled={busy} on:click={()=>switchMode('password')}>返回登录</button>
    {:else if isReset}<button type="button" class="text-link" disabled={busy} on:click={resetForUser?closeAuth:()=>switchMode('password')}>← {resetForUser?'返回个人菜单':'返回登录'}</button>
    {:else}<span>没有账号？</span><button type="button" class="text-link" disabled={busy} on:click={()=>switchMode('register')}>免费注册</button>{/if}
   </footer>
  </div>
 </dialog>
 {/if}
</div>
<style>
 .account-menu{width:min(18.5rem,88vw);padding:.85rem;border-radius:1rem;border:1px solid var(--line-divider);background:var(--card-bg);box-shadow:0 12px 35px #14263b26}
 .identity{display:flex;align-items:center;gap:.7rem;padding:.4rem .3rem .85rem;border-bottom:1px solid var(--line-divider);margin-bottom:.4rem}
 .nav-member{max-width:100%;display:flex;gap:.38rem;align-items:center;justify-content:flex-start;min-width:0}.nav-member>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
 .account-email{display:block;color:var(--text-75);font-size:.76rem;overflow:hidden;text-overflow:ellipsis}.role{font-size:.68rem;color:var(--accent-ink)}
 .menu{display:block;width:100%;padding:.7rem .75rem;text-align:left;border-radius:.55rem;font-size:.88rem;font-weight:650}.menu:hover{background:var(--btn-plain-bg-hover)}.logout{margin-top:.25rem;color:var(--accent-ink)}
 .auth-dialog{position:fixed;inset:0;margin:auto;width:min(430px,calc(100vw - 28px));max-height:calc(100dvh - 24px);max-width:none;padding:0;border:1px solid var(--line-divider);border-radius:1.45rem;background:var(--card-bg);color:var(--text-90);overflow:auto;overscroll-behavior:contain;box-shadow:0 25px 85px #0b18354d;animation:auth-in .18s ease-out}
 .auth-dialog::backdrop{background:#14203288;backdrop-filter:blur(5px)}
 @keyframes auth-in{from{opacity:0;transform:translateY(8px) scale(.99)}}
 .auth-heading{display:flex;align-items:center;justify-content:space-between;padding:1.05rem 1.25rem;background:linear-gradient(115deg,color-mix(in oklab,var(--action-bg) 11%,var(--card-bg)),var(--card-bg));border-bottom:1px solid var(--line-divider)}
 .auth-brand{display:flex;align-items:center;gap:.75rem}.brand-mark{display:grid;place-items:center;width:2.4rem;height:2.4rem;border-radius:.7rem;background:var(--action-bg);color:var(--action-fg);font-weight:800;font-family:serif;font-size:1.35rem}
 .auth-brand span:not(.brand-mark){display:block;font-size:.67rem;font-weight:800;color:var(--accent-ink);letter-spacing:.1em}.auth-brand small{font-size:.79rem;font-weight:600;opacity:.72}
 .close{display:grid;place-items:center;width:2rem;height:2rem;border-radius:50%;font-size:1.45rem;opacity:.65;line-height:1}.close:hover{background:var(--btn-regular-bg);opacity:1}
 .auth-body{padding:1.35rem 1.5rem 1.15rem}.auth-body h2{font-size:1.65rem;line-height:1.2;font-weight:850;margin-bottom:.38rem;letter-spacing:-.025em}.intro{font-size:.85rem;line-height:1.5;opacity:.72;margin-bottom:1.05rem}
 .environment-note{display:flex;align-items:center;gap:.55rem;padding:.5rem .6rem;margin-bottom:1rem;border:1px solid var(--line-divider);border-radius:.55rem;font-size:.73rem;line-height:1.4;background:var(--btn-regular-bg)}.environment-note span{flex:none;color:var(--accent-ink);font-weight:800}
 .auth-tabs{display:grid;grid-template-columns:1fr 1fr;background:var(--btn-regular-bg);border-radius:.7rem;padding:.23rem;margin-bottom:1.1rem;gap:.2rem}.auth-tabs button{padding:.54rem .35rem;border-radius:.48rem;font-size:.85rem;font-weight:600;opacity:.68}.auth-tabs button.active{background:var(--card-bg);box-shadow:0 1px 4px #122a461c;color:var(--accent-ink);opacity:1}
 .steps{display:flex;align-items:center;gap:.45rem;margin-bottom:1rem;font-size:.75rem;opacity:.92}.steps span{display:flex;align-items:center;gap:.3rem;white-space:nowrap;opacity:.64}.steps span.active{opacity:1;color:var(--accent-ink);font-weight:750}.steps b{display:grid;place-items:center;width:1.32rem;height:1.32rem;border-radius:50%;background:var(--btn-regular-bg);font-size:.72rem}.steps .active b{background:var(--action-bg);color:var(--action-fg)}.steps i{height:1px;flex:1;background:var(--line-divider)}
 .auth-body label{display:block;font-size:.79rem;font-weight:650;margin-bottom:.42rem}.field-label{display:flex;justify-content:space-between;align-items:center;gap:.4rem;margin-bottom:.35rem}.field-label label{margin-bottom:0}
 .field{display:block;width:100%;min-height:44px;border:1px solid var(--line-divider);border-radius:.68rem;padding:.65rem .85rem;margin-bottom:1rem;background:var(--btn-regular-bg);color:inherit;font-size:1rem;outline:none}.field:focus{border-color:var(--accent-ink);box-shadow:0 0 0 3px color-mix(in oklab,var(--action-bg) 16%,transparent)}
 .password-field{position:relative}.password-field .field{padding-right:4rem}.reveal{position:absolute;right:.65rem;top:.78rem;font-size:.75rem;font-weight:650;color:var(--accent-ink)}
 .primary{display:block;width:100%;min-height:46px;padding:.68rem .9rem;margin-top:.25rem;border-radius:.7rem;background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:filter .15s}.primary:hover:not(:disabled){filter:brightness(1.07)}.primary:disabled{opacity:.52;cursor:not-allowed}
 .text-link{font-size:.76rem;color:var(--accent-ink);font-weight:700;white-space:nowrap;background:none;border:0}.text-link:disabled{opacity:.55;cursor:not-allowed}.text-link:hover:not(:disabled){text-decoration:underline}.back{margin-top:.75rem}
 .auth-footer{display:flex;justify-content:center;gap:.35rem;align-items:center;font-size:.8rem;opacity:.95;margin-top:1.2rem;padding-top:1rem;border-top:1px solid var(--line-divider)}
 .auth-footer .text-link{font-size:.83rem}
 .mail-summary{display:flex;align-items:center;justify-content:space-between;gap:.5rem;border:1px solid var(--line-divider);border-radius:.65rem;padding:.65rem .8rem;margin-bottom:1rem;overflow-wrap:anywhere;background:var(--btn-regular-bg)}.mail-summary span{display:block;font-size:.72rem;opacity:.74}.mail-summary strong{font-size:.9rem;font-weight:650}
 .otp{font-size:1.25rem;letter-spacing:.43em;text-align:center;font-weight:750;font-variant-numeric:tabular-nums}
 .option{display:flex!important;gap:.5rem;align-items:center;margin:.75rem 0!important}.option input{accent-color:var(--action-bg);width:1rem;height:1rem}
 .field-hint,.small-note{display:block;font-size:.74rem;line-height:1.5;opacity:.74;margin:-.65rem 0 .85rem}.small-note{margin:.7rem 0}.verification{border:1px solid var(--line-divider);border-radius:.68rem;padding:.7rem;margin-bottom:1rem}.verification .field-hint{margin:0 0 .5rem}
 .account-hint{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin:-.55rem 0 .8rem;padding:.45rem .6rem;border-radius:.45rem;background:var(--btn-regular-bg);color:var(--text-90);font-size:.76rem;line-height:1.35}.account-hint .text-link{flex:none}.auth-success{position:absolute;right:0;top:3rem;z-index:60;width:max-content;max-width:min(18rem,85vw);padding:.55rem .75rem;border:1px solid var(--line-divider);border-radius:.55rem;background:var(--card-bg);color:var(--positive-ink);font-size:.78rem;box-shadow:0 8px 20px #17263e22}
 .password-hint{flex-wrap:wrap;justify-content:flex-start}.password-hint .text-link{margin-left:auto}
 .feedback,.notice{font-size:.78rem;line-height:1.45;border-radius:.55rem;padding:.6rem .7rem;margin-top:.75rem;overflow-wrap:anywhere}.feedback{background:color-mix(in oklab,#e66f6c 13%,var(--card-bg));border:1px solid color-mix(in oklab,#da6666 35%,var(--line-divider));color:var(--text-90)}.notice{background:var(--btn-regular-bg);color:var(--text-90)}
 @media(max-width:480px){.auth-dialog{width:calc(100vw - 24px);border-radius:1.2rem;max-height:calc(100dvh - 24px)}.auth-heading{padding:.85rem 1rem}.auth-body{padding:1.15rem 1.05rem 1rem}.auth-body h2{font-size:1.5rem}.field{font-size:16px}.auth-footer{margin-top:.9rem;padding-top:.8rem}}
 @media(prefers-reduced-motion:reduce){.auth-dialog{animation:none}}
</style>
