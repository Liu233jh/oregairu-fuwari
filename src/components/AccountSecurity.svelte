<script>
 import {onMount} from 'svelte';
 let data=null,user=null,loading=true,busy=false,error='',message='',password='',otp='',recovery='',useRecovery=false,pending=null,saved=false,active=true,epoch=0,replacementRequested=false,refreshQueued=false,publishingIdentity=false;
 const openLogin=()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'));
 function reauthenticate(){
  if(!user||busy)return;
  clearEnrollment();error='';message='';
  // Only open the dialog; sending mail remains an explicit button press.
  const handled=!window.dispatchEvent(new CustomEvent('oregairu:security-reauth',{cancelable:true,detail:{userId:user.id}}));
  if(!handled)error='邮箱验证窗口正在初始化，请稍后再试。';
 }
 const clearEnrollment=()=>{pending=null;saved=false;password='';otp='';recovery='';};
 function time(value){
  const d=typeof value==='number'?new Date(value*1000):new Date(String(value).replace(' ','T')+'Z');
  return Number.isNaN(d.getTime())?'未知':d.toLocaleString('zh-CN',{hour12:false});
 }
 const events={
  'session.password-login':'密码登录','session.email-login':'邮箱验证码登录','session.password-reset':'重置密码','session.logout':'退出会话','session.revoke-one':'结束其他会话','session.revoke-others':'结束全部其他会话',
  'mfa.enrollment-started':'开始绑定验证器','mfa.enrollment-denied':'绑定验证未通过','mfa.enrolled':'完成绑定/更新验证器','mfa.verified':'二次验证成功','mfa.verification-denied':'二次验证未通过','mfa.recovery-used':'使用一次性恢复码',
  'article.created':'创建在线文章','article.updated':'更新在线文章','article.deleted':'删除在线文章','comment.deleted':'管理员删除评论','user.deleted':'管理员删除账号',
  'guestbook.moderated':'管理留言','commission.moderated':'管理委托'
 };
 async function load(publish=false){
  const token=++epoch;loading=true;error='';
  try{
   // Both reads describe the current cookie; reject a crossed account switch.
   const [me,r]=await Promise.all([fetch('/api/me',{cache:'no-store'}),fetch('/api/auth/security',{cache:'no-store'})]);
   if(!me.ok)throw Error('登录状态读取失败。');
   const identity=(await me.json()).user;
   const d=identity?await r.json():null;
   if(!active||epoch!==token)return false;
   if(user?.id!==identity?.id){clearEnrollment();replacementRequested=false;message='';}
   user=identity;
   if(!user){data=null;return true;}
   if(!r.ok||d?.userId!==user.id){data=null;throw Error(d?.error||'安全状态暂未同步，请刷新核对。');}
   data=d;
   // A lost POST response can still have committed. Match the current
   // server-side binding version before discarding the pending enrollment.
   if(pending?.enrollmentId&&d.enrollmentVersion===pending.enrollmentId){
    clearEnrollment();replacementRequested=false;
    message=d.verified?'绑定成功，本设备已验证。':'绑定已完成，请验证本设备。';
   }
   if(publish){
    publishingIdentity=true;
    try{window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user}}));}
    finally{publishingIdentity=false;}
   }
   return true;
  }catch(e){if(active&&epoch===token){data=null;error=e.message||'安全服务暂不可用。';}return false;}
  finally{if(active&&epoch===token)loading=false}
 }
 async function mutate(payload,done){
  if(!user||busy)return;
  let token=epoch,uid=user.id;busy=true;error='';message='';
  try{
   const r=await fetch('/api/auth/security',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),d=await r.json();
   if(!active||epoch!==token||user?.id!==uid)return;
   if(!r.ok){
    if(payload.action==='begin-enroll'&&d.reason==='fresh_email_required'&&data){
     data={...data,emailReauth:false};error='邮箱验证已超过 10 分钟，请重新验证当前邮箱，不必退出。';
    }else error=d.error||'操作未完成，请重试。';
    return;
   }
   await done(d);
  }catch(e){if(active&&epoch===token)error='操作结果暂未确认，请刷新核对。'}
  finally{if(active){busy=false;if(refreshQueued){refreshQueued=false;void load();}}}
 }
 async function refreshIdentity(){
  // Do not show an old unbound/unauthorized badge after a successful POST.
  // A single authoritative refresh updates both the security page and navbar.
  await load(true);
 }
 async function begin(){
  const p=password;password='';
  await mutate({action:'begin-enroll',password:p},async d=>{pending=d;otp='';saved=false;message='请添加验证器，并先离线保存恢复码。现有二次验证仍未改变。';});
 }
 async function confirmBinding(){
  if(!pending||!saved||!/^\d{6}$/.test(otp))return;
  await mutate({action:'confirm-enroll',enrollmentId:pending?.enrollmentId,code:otp,savedRecoveryCodes:saved},async d=>{
   if(d.ok!==true||d.enrolled!==true||d.verified!==true||d.userId!==user?.id)throw Error('绑定结果需要核对');
   clearEnrollment();replacementRequested=false;message='管理员二次验证已绑定，本会话已验证。其他旧会话需要重新二次验证。';await refreshIdentity();
  });
 }
 async function verify(){
  const action=useRecovery?'recovery':'verify',code=useRecovery?recovery:otp;
  if(useRecovery?!code:!/^\d{6}$/.test(code))return;
  await mutate({action,code},async d=>{
   if(d.ok!==true||d.verified!==true||d.userId!==user?.id)throw Error('验证结果需要核对');
   otp='';recovery='';useRecovery=false;message=d.recoveryUsed?'一次性恢复码已使用，本会话已验证。请在安全环境内重新绑定验证器并保存新恢复码。':'本会话已完成管理员二次验证。';await refreshIdentity();
  });
 }
 async function revoke(id){
  if(!confirm(id?'结束此设备的登录会话？':'结束全部其他设备的登录会话？本设备不会退出。'))return;
  await mutate(id?{action:'revoke-one',deviceId:id}:{action:'revoke-others'},async d=>{message='已结束 '+d.revoked+' 个会话。';await load();});
 }
 onMount(()=>{
  active=true;
  const changed=e=>{
   if(publishingIdentity)return;
   const next=e.detail?.user??null;
   if(user?.id!==next?.id){clearEnrollment();replacementRequested=false;message='';data=null;user=next;void load();return;}
   if(busy){refreshQueued=true;return;}
   void load();
  };
  const visible=()=>{if(!document.hidden&&!pending){if(busy)refreshQueued=true;else void load();}};
  const reauthError=e=>{if(active)error=e.detail?.message||'暂时无法打开邮箱验证窗口，请稍后重试。';};
  document.addEventListener('visibilitychange',visible);window.addEventListener('oregairu:auth',changed);window.addEventListener('oregairu:security-reauth-error',reauthError);load();
  return()=>{active=false;++epoch;clearEnrollment();document.removeEventListener('visibilitychange',visible);window.removeEventListener('oregairu:auth',changed);window.removeEventListener('oregairu:security-reauth-error',reauthError);};
 });
</script>
<div class="security-page card-base">
 <header><span class="eyebrow">SERVICE CLUB / SECURITY</span><h1>账号安全与设备</h1><p>保护你的账号，管理已登录设备。每一次管理员权限验证都由服务端独立核对。</p><div class="actions"><a href="/me/">← 个人中心</a>{#if user}<button type="button" class="ghost" disabled={busy||loading} on:click={()=>load(true)}>刷新安全状态</button>{/if}</div></header>
 {#if message}<p class="notice" role="status">{message}</p>{/if}
 {#if loading}<p class="muted" role="status">正在核对安全状态…</p>
 {:else if !user}
  <p>请先登录后查看自己的设备和安全状态。</p><button class="primary" on:click={openLogin}>登录账号</button>
 {:else if data}
  {#if data.admin}
   <section aria-label="管理员二次验证">
    <div class="section-head"><div><h2>管理员二次验证</h2><p>身份验证器与邮箱/密码独立。绑定后，任何设备都须通过二次验证才能使用站长权限。未验证仍可进行普通部员操作。</p></div><div class="status-badges"><span class="badge" class:confirmed={data.enrolled}>{data.securityUnavailable?'绑定状态暂不可确认':data.enrolled?'已开启 · 已绑定':'尚未开启'}</span>{#if data.enrolled}<span class="badge" class:confirmed={data.verified}>{data.verified?'本设备已验证':'本设备待验证'}</span>{/if}</div></div>
    {#if data.securityUnavailable}<p class="error">当前管理员安全配置异常，请联系维护者。管理员权限已暂时限制。</p>
    {:else if !data.configured}<button type="button" class="primary" disabled>{data.enrolled?'更新验证器':'开启二次验证'}</button><p class="muted">{data.enrolled?'验证器密钥配置不可用，请联系维护者恢复。已绑定账户不会自动取消二次验证。':'服务端尚未配置验证器密钥。当前管理员权限不受影响，完成配置后才开放自愿绑定。'}</p>
    {:else if data.enrolled&&!data.verified}
     <p class="muted">已成功绑定身份验证器，无需重新绑定。当前设备的登录会话尚未完成二次验证，请输入最新动态码。</p>
     <form on:submit|preventDefault={verify}>
      {#if useRecovery}<label for="recovery">一次性恢复码</label><input id="recovery" bind:value={recovery} autocomplete="off" placeholder="输入离线保存的恢复码" maxlength="80" required>
      {:else}<label for="verify-otp">身份验证器上的 6 位动态验证码</label><input id="verify-otp" bind:value={otp} inputmode="numeric" autocomplete="one-time-code" placeholder="000000" maxlength="6" pattern={"[0-9]{6}"} required>{/if}
      <div class="actions"><button class="primary" disabled={busy||(useRecovery?!recovery:!/^\d{6}$/.test(otp))}>{busy?'正在验证…':'验证本设备'}</button><button type="button" class="ghost" on:click={()=>{useRecovery=!useRecovery;otp='';recovery='';error=''}}>{useRecovery?'改用验证器':'使用离线恢复码'}</button></div>
     </form>
     <p class="muted">已绑定管理员无法通过重置邮箱密码取消二次验证。请保管设备和恢复码。</p>
    {:else if pending}
     <div class="binding">
      <h3>1. 添加身份验证器</h3><p>在已有验证器 App 中手动添加时间型账号，复制下方密钥。请勿截屏上传或把密钥发给他人。</p><code class="secret">{pending.secret}</code>
      <h3>2. 离线保存一次性恢复码</h3><p>每个仅能使用一次。确认绑定后不会再次展示；不要与密码放在同一位置。</p>
      <ul class="recovery-grid">{#each pending.recoveryCodes as code}<li><code>{code}</code></li>{/each}</ul>
      <form on:submit|preventDefault={confirmBinding}>
       <label class="check"><input type="checkbox" bind:checked={saved} required>我已离线保存恢复码，确认绑定后开启独立二次验证。</label>
       <label for="enroll-otp">3. 输入验证器的 6 位验证码</label><input id="enroll-otp" bind:value={otp} inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern={"[0-9]{6}"} required>
       <div class="actions"><button class="primary" disabled={busy||!saved||!/^\d{6}$/.test(otp)}>确认绑定</button><button type="button" class="ghost" on:click={()=>{clearEnrollment();replacementRequested=false;}}>暂不绑定</button></div>
      </form>
     </div>
    {:else if data.enrolled&&data.verified&&!replacementRequested}
     <div class="verified-summary"><strong>✓ 二次验证已开启</strong><p>本设备已完成验证，可正常使用站长后台。其他设备登录时须分别验证，不用重复绑定。</p><p>本设备验证有效期最长 12 小时。剩余恢复码：{data.recoveryRemaining??'—'} 个。</p><div class="actions"><a class="primary" href="/admin/panel/">进入站长后台 ↗</a><button type="button" class="ghost" disabled={busy} on:click={()=>{replacementRequested=true;message='';}}>更换验证器</button></div></div>
    {:else}
     {#if data.enrolled}<p class="muted">本设备二次验证有效期最长 12 小时。剩余恢复码：{data.recoveryRemaining??'—'} 个。</p><a class="inline-link" href="/admin/panel/">打开站长后台 ↗</a>{/if}
     {#if replacementRequested}<button type="button" class="ghost" disabled={busy} on:click={()=>{replacementRequested=false;clearEnrollment();}}>取消更换，保留现有绑定</button>{/if}
     <p class="muted">{data.enrolled?'换新验证器会重新生成恢复码，旧绑定仅在确认新验证码后失效。':'这是可选的渐进式保护，不会自动绑定或锁定现有站长账号。请准备验证器 App 及独立的恢复码保存位置。'}</p>
     <div class="setup-steps" aria-label="二次验证开启流程">
      <span class:current={!data.emailReauth}>1 · {data.emailReauth?'邮箱已验证':'验证邮箱'}</span><span class:current={data.emailReauth}>2 · 确认密码</span><span>3 · 绑定验证器</span>
     </div>
     {#if data.emailReauth}
      <form on:submit|preventDefault={begin}>
       <label for="security-password">再次确认站长密码</label><input id="security-password" type="password" bind:value={password} autocomplete="current-password" maxlength="256" required>
       <button class="primary" disabled={busy||!password}>{data.enrolled?'重新绑定验证器':'开启二次验证'}</button>
      </form>
     {:else}
      <div class="actions"><button type="button" class="primary" disabled={busy} on:click={reauthenticate}>{data.enrolled?'更新验证器 · 先验证邮箱':'开启二次验证'}</button></div>
      <p class="muted">先验证当前账号邮箱，无需退出。验证成功将建立新的登录会话，随后留在本页，10 分钟内确认站长密码并绑定验证器。已绑定的管理员还需先完成新会话的二次验证。原会话不会因此被撤销，之后可在设备列表中管理。忘记密码可先从原密码重置入口设置密码，再回到本页验证邮箱。</p>
     {/if}
    {/if}
   </section>
  {/if}
  {#if data.deviceManagement}
   <section aria-label="登录设备">
    <div class="section-head"><div><h2>登录设备</h2><p>当前账号有 {data.total} 个有效会话。设备标签来自简化的浏览器信息，不记录原始设备指纹或 IP。</p></div><button class="ghost danger" disabled={busy||data.total<2} on:click={()=>revoke(null)}>结束其他设备</button></div>
    {#each data.devices as device (device.id)}
     <div class="row"><div><b>{device.label}{#if device.current} <span class="badge">本设备</span>{/if}</b><p class="muted">登录：{time(device.createdAt)}　到期：{time(device.expiresAt)}</p></div>{#if !device.current}<button class="ghost danger" disabled={busy} on:click={()=>revoke(device.id)}>结束会话</button>{/if}</div>
    {/each}
    {#if data.total>data.devices.length}<p class="muted">仅显示最近100个会话；“结束其他设备”覆盖全部。</p>{/if}
   </section>
  {/if}
  {#if data.admin&&data.verified}
   <section aria-label="管理员审计记录"><h2>最近安全记录</h2><p class="muted">最多展示近 50 条本站长的安全和管理事件，不显示密码、验证码、会话令牌或私人正文。</p>
    {#each data.audit as item (item.id)}<div class="row"><div><b>{events[item.event]||item.event}</b>{#if item.target}<p class="muted">{item.target}</p>{/if}</div><small>{time(item.createdAt)}</small></div>{:else}<p class="muted">暂时没有记录。</p>{/each}
   </section>
  {/if}
 {/if}
 {#if error}<p class="error" role="alert">{error}</p><button class="ghost" disabled={busy} on:click={()=>load(true)}>刷新状态</button>{/if}
</div>
<style>
 .security-page{padding:clamp(1rem,3vw,2.2rem);border-radius:var(--radius-large);display:grid;gap:1rem;max-width:100%;min-width:0}
 header{display:grid;gap:.5rem;margin-bottom:.5rem}h1{font-weight:900;font-size:clamp(1.65rem,4vw,2.2rem)}h2{font-weight:800;font-size:1.22rem}h3{font-weight:750;margin-top:.8rem}
 .eyebrow{color:var(--accent-ink);font-size:.72rem;font-weight:800;letter-spacing:.13em}
 header p,.section-head p,.muted{color:var(--text-75);font-size:.84rem;line-height:1.7}
 header a,.inline-link{color:var(--accent-ink);font-weight:750;max-width:max-content}
 section{border-top:1px solid var(--line-divider);padding-top:1rem;display:grid;gap:.7rem;min-width:0}
 .section-head,.row{display:flex;align-items:center;justify-content:space-between;gap:.7rem;flex-wrap:wrap}
 .section-head>div{flex:1;min-width:min(15rem,100%)}
 .badge{background:var(--btn-regular-bg);color:var(--accent-ink);padding:.3rem .65rem;border-radius:999px;font-size:.72rem;white-space:nowrap;display:inline-block;font-weight:700}
 form{display:grid;gap:.65rem;max-width:35rem}
 label{font-weight:700;font-size:.85rem}
 input:not([type=checkbox]){border:1px solid var(--line-divider);background:var(--btn-regular-bg);border-radius:var(--r-sm);padding:.75rem;width:100%;outline-color:var(--accent-ink)}
 .check{display:flex;align-items:flex-start;gap:.55rem;line-height:1.65}
 .primary,.ghost{min-height:44px;border-radius:var(--r-sm);font-weight:750;padding:.6rem 1rem;max-width:max-content}
 .primary{color:var(--action-fg);background:var(--action-bg)}.ghost{background:var(--btn-regular-bg);color:var(--accent-ink)}
 .primary:disabled,.ghost:disabled{opacity:.5;cursor:not-allowed}.danger{color:var(--accent-ink)}
.status-badges{display:flex;gap:.4rem;flex-wrap:wrap}.confirmed{color:var(--positive-ink);background:var(--btn-regular-bg)}.verified-summary{display:grid;gap:.6rem;border:1px solid var(--line-divider);padding:.85rem;border-radius:var(--r-sm);background:var(--card-bg)}.verified-summary strong{color:var(--positive-ink);font-size:1rem}.verified-summary p{color:var(--text-75);font-size:.84rem;line-height:1.65}.verified-summary a.primary{display:inline-flex;align-items:center}
 .setup-steps{display:flex;flex-wrap:wrap;gap:.45rem;font-size:.77rem;color:var(--text-75)}.setup-steps span{padding:.35rem .65rem;border-radius:999px;background:var(--btn-regular-bg)}.setup-steps .current{color:var(--action-fg);background:var(--action-bg);font-weight:750}
 .actions{display:flex;gap:.6rem;flex-wrap:wrap}.binding{display:grid;gap:.55rem;padding:.8rem;background:var(--btn-regular-bg);border-radius:var(--r-sm);min-width:0}
 .secret,.recovery-grid code{overflow-wrap:anywhere;font-family:ui-monospace,monospace;user-select:all;color:var(--base-text)}
 .secret{display:block;padding:.7rem;background:var(--card-bg);border-radius:var(--r-sm)}
 .recovery-grid{display:grid;gap:.35rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));font-size:.75rem;list-style:none;padding:0}
 .recovery-grid li{padding:.5rem;background:var(--card-bg);border-radius:var(--r-sm)}
 .row{border-bottom:1px solid var(--line-divider);padding:.75rem 0}
 .row small{font-size:.75rem;color:var(--text-75)}
 .error,.notice{padding:.7rem;border-radius:var(--r-sm);background:var(--btn-regular-bg);font-size:.88rem;color:var(--accent-ink)}
</style>
