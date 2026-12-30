<script>
 import {onMount,tick} from 'svelte';
 import {url} from '../utils/url-utils';
 export let user;
 let opened=false,sent=false,busy=false,error='',notice='',code='',confirmation='',retryAt=0,now=Date.now(),epoch=0,alive=false,entry,codeField;
 const phrase='注销账号';
 $: restricted=user?.role==='admin'||user?.adminEligible===true||user?.adminMfaRequired===true;
 $: if(restricted&&opened)reset(false);
 $: retrySeconds=Math.max(0,Math.ceil((retryAt-now)/1000));
 $: normalizedCode=String(code).normalize('NFKC').replace(/[\s-]+/g,'');
 $: ready=sent&&confirmation===phrase&&/^\d{6}$/.test(normalizedCode);
 function reset(focus=true){++epoch;opened=false;sent=false;busy=false;error='';notice='';code='';confirmation='';retryAt=0;if(focus)tick().then(()=>entry?.focus())}
 async function call(action){
  if(busy||restricted||!user?.id)return;
  const id=user.id,token=epoch;
  busy=true;error='';notice='';
  try{
   const r=await fetch('/api/me/delete-account',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,expectedUserId:id,...(action==='confirm'?{code:normalizedCode,confirmation}:{})})});
   const data=await r.json().catch(()=>({error:'服务器返回了异常内容。'}));
   if(!alive||epoch!==token||user?.id!==id)return;
   if(!r.ok){
    error=data.error||'操作暂不可用，请稍后重试。';
    if(Number.isInteger(data.remaining)&&data.remaining>0)error+='（剩余 '+data.remaining+' 次）';
    if(Number.isFinite(data.retryAfter)&&data.retryAfter>0){now=Date.now();retryAt=now+data.retryAfter*1000;}
    if(r.status===401){error='登录状态已失效，未能确认注销结果。请刷新确认当前账号。';}
    return;
   }
   if(action==='request'&&data.ok){
    sent=true;code='';now=Date.now();retryAt=now+(Number(data.retryAfter)||90)*1000;
    notice=data.delivery==='unconfirmed'?'发信状态暂未确认。如果收到邮件可直接输入。':'注销专用验证码已发送，10 分钟内有效。';
    await tick();codeField?.focus();
   }else if(action==='confirm'&&data.deleted===true){
    reset(false);window.dispatchEvent(new CustomEvent('oregairu:account-deleted'));
    window.dispatchEvent(new CustomEvent('oregairu:auth',{detail:{user:null}}));
   }else error='服务器未确认此次操作成功，请刷新检查当前账号。';
  }catch{if(alive&&epoch===token)error='网络连接异常，未能确认结果。请先刷新检查登录状态，再决定是否重新操作。'}
  finally{if(alive&&epoch===token)busy=false;}
 }
 function submit(){if(ready&&!busy)void call('confirm')}
 onMount(()=>{alive=true;const timer=setInterval(()=>{now=Date.now()},1000);return()=>{alive=false;++epoch;clearInterval(timer)}});
</script>

<section class="account-privacy card-base" aria-labelledby="account-privacy-title">
 <div class="privacy-heading">
  <div><p>03 / ACCOUNT PRIVACY</p><h2 id="account-privacy-title">账号与隐私</h2><p class="description">了解本站如何处理你的资料，管理自己的账号。</p></div>
  <div class="privacy-links"><a href={url('/privacy/')}>隐私政策 ↗</a><a href={url('/rules/')}>社区规范 ↗</a></div>
 </div>
 {#if restricted}
  <p class="admin-note">站长账号不能自助注销。请先联系站点维护者完成管理权交接与安全核对。</p>
 {:else if !opened}
  <button type="button" class="delete-toggle" bind:this={entry} aria-expanded="false" on:click={()=>opened=true}>注销我的账号…</button>
 {:else}
  <div class="deletion-panel">
   <div class="danger-heading"><span aria-hidden="true">!</span><div><h3>永久注销当前账号</h3><p>请先确认以下影响。此操作不能撤销。</p></div></div>
   <ul>
    <li>当前站点的账号、昵称、头像、登录密码及全部登录会话将删除。</li>
    <li>你发布的评论、留言和回复，你的点赞、收藏、举报及私密委托记录将删除；归属于其他用户的孤立回复会保留内容但停止公开展示。</li>
    <li>正式服与体验服相互独立，只注销当前登录环境。设备上的追番进度等本地偏好不会自动清除。</li>
    <li>已被他人保存或转发的公开内容、历史邮件、安全记录及服务商备份可能仍存在，详见隐私政策。</li>
   </ul>
   <p class="account-target">当前账号：<strong>{user.nickname}</strong> <span>{user.email}</span></p>
   {#if !sent}
    <p class="plain-hint">第一步：向本账号的已验证邮箱发送专用验证码。只发送验证码不会注销账号。</p>
    <div class="action-row"><button type="button" class="secondary" disabled={busy} on:click={()=>reset()}>暂不注销</button><button type="button" class="secondary" disabled={busy||retrySeconds>0} on:click={()=>call('request')}>{busy?'发送中…':retrySeconds>0?retrySeconds+' 秒后重试':'获取注销验证码'}</button></div>
   {:else}
    <form on:submit|preventDefault={submit} novalidate>
     <label for="delete-code">第二步：输入邮箱中的注销专用验证码</label>
     <div class="code-row"><input id="delete-code" type="text" inputmode="numeric" autocomplete="one-time-code" bind:this={codeField} bind:value={code} maxlength="24" placeholder="6 位验证码" disabled={busy}/><button type="button" class="secondary" disabled={busy||retrySeconds>0} on:click={()=>call('request')}>{retrySeconds>0?retrySeconds+' 秒后重发':'重新发送'}</button></div>
     <label for="delete-phrase">第三步：输入「{phrase}」确认不可恢复的操作</label>
     <input id="delete-phrase" type="text" autocomplete="off" maxlength="8" bind:value={confirmation} placeholder={phrase} disabled={busy}/>
     <p class="plain-hint">请勿将验证码转告任何人。确认后本站会删除上述数据，并退出所有设备。验证码错误、过期或更换登录会话均不能注销。</p>
     <div class="action-row"><button type="button" class="secondary" disabled={busy} on:click={()=>reset()}>取消</button><button type="submit" class="destructive" disabled={!ready||busy}>{busy?'正在核验并处理…':'确认永久注销'}</button></div>
    </form>
   {/if}
   {#if notice}<p class="notice" role="status">{notice}</p>{/if}
   {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
 {/if}
</section>
<style>
 .account-privacy{padding:clamp(.9rem,2.1vw,1.4rem);min-width:0;border:1px solid var(--line-divider)}
 .privacy-heading{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:start;gap:.55rem 1rem}
 .privacy-heading p:first-child{font-size:.65rem;letter-spacing:.11em;font-weight:800;color:var(--accent-ink)}
 .privacy-heading h2{font-size:1.2rem;font-weight:850;line-height:1.5}
 .description,.admin-note{color:var(--text-75);font-size:.78rem;line-height:1.6}
 .privacy-links{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap}
 .privacy-links a{font-size:.78rem;color:var(--accent-ink);font-weight:700;padding:.3rem .2rem}
 .admin-note{margin-top:.75rem;border-top:1px solid var(--line-divider);padding-top:.75rem}
 .delete-toggle{margin-top:.8rem;font-weight:700;font-size:.78rem;color:#a94b54;text-decoration:underline;text-underline-offset:.22em;min-height:36px}
 .deletion-panel{margin-top:.8rem;border:1px solid color-mix(in oklab,#bd6a72 55%,var(--line-divider));border-radius:.65rem;background:color-mix(in oklab,#c9636c 3%,var(--card-bg));padding:clamp(.8rem,2vw,1.1rem)}
 .danger-heading{display:flex;align-items:center;gap:.6rem;margin-bottom:.75rem}
 .danger-heading span{background:#a83343;color:white;width:1.75rem;height:1.75rem;border-radius:50%;display:grid;place-items:center;font-weight:850;flex:none}
 .danger-heading h3{font-size:1.1rem;font-weight:850;color:var(--text-90)}.danger-heading p,.plain-hint{font-size:.78rem;line-height:1.65;color:var(--text-75)}
 .deletion-panel ul{list-style:disc;padding-left:1.3rem;font-size:.86rem;line-height:1.7;color:var(--text-90);margin:.45rem 0 .8rem}.deletion-panel li{margin:.25rem 0}
 .account-target{border-top:1px solid var(--line-divider);padding-top:.7rem;margin:.7rem 0;font-size:.82rem;font-weight:700;line-height:1.6;overflow-wrap:anywhere}.account-target span{font-size:.75rem;font-weight:400;color:var(--text-75)}
 form label{display:block;margin:.65rem 0 .32rem;font-size:.83rem;font-weight:750;line-height:1.6}
 input{background:var(--card-bg);border:1px solid var(--line-divider);border-radius:.55rem;font-size:1rem;width:100%;padding:.6rem .65rem;min-width:0;color:inherit}
 input:focus{outline:2px solid var(--primary);outline-offset:1px}
 .code-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.45rem;align-items:stretch}.code-row .secondary{white-space:nowrap}
 form .plain-hint{margin:.55rem 0}
 .action-row{display:flex;justify-content:flex-end;gap:.55rem;flex-wrap:wrap;margin-top:.75rem}
 .secondary,.destructive{font-size:.82rem;font-weight:750;line-height:1.4;min-height:44px;border-radius:.5rem;padding:.58rem .85rem;border:1px solid var(--line-divider)}
 .secondary{background:var(--btn-regular-bg);color:var(--accent-ink)}
 .destructive{background:#a83343;color:white;border-color:transparent}.destructive:hover:not(:disabled){background:#892837}
 button:disabled{opacity:.5;cursor:not-allowed}.notice,.error{font-size:.8rem;padding:.5rem .65rem;margin:.65rem 0 0;border:1px solid var(--line-divider);border-radius:.5rem;line-height:1.6;overflow-wrap:anywhere}.notice{background:var(--card-bg)}.error{border-color:#bd6a72}
 :global(.dark) .delete-toggle{color:#f2a0aa}
 @media(max-width:420px){.action-row button{flex:1}.code-row .secondary{padding:.45rem .55rem}.privacy-links{width:100%}}
</style>
