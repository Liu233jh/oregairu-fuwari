<script lang="ts">
 import {onMount} from 'svelte';
 import {publishActivityChange} from '../scripts/shared-read';
 import MemberAvatar from './MemberAvatar.svelte';
 import {url} from '../utils/url-utils';
 export let admin=false;
 type Status='pending'|'replied'|'resolved'|'withdrawn'|'spam';
 type Category='suggestion'|'help'|'correction'|'other';
 type Ticket={id:string;category:Category;title:string;status:Status;created_at:number;updated_at:number;nickname?:string;avatarUrl?:string;unread:boolean;lastIncoming:number};
 type Message={id:number;sender_role:'owner'|'admin';body:string;created_at:number};
 type User={id:number;nickname:string;role:string;avatarUrl?:string};
 type Summary={total:number;unread:number;pending:number};
 const categories:Record<Category,string>={suggestion:'站点建议',help:'想找人聊聊',correction:'资料纠错',other:'其他来信'};
 const states:Record<Status,string>={pending:'等待回复',replied:'已有回复',resolved:'已结案',withdrawn:'已撤回',spam:'已标记为不当来信'};
 const filters:Array<{value:'all'|Status;label:string}>=[{value:'all',label:'全部'},{value:'pending',label:'待处理'},{value:'replied',label:'已回复'},{value:'resolved',label:'已结案'},{value:'withdrawn',label:'已撤回'},{value:'spam',label:'已标记'}];
 let user:User|null=null, accountLoading=true, accountError='',listLoading=false,listError='',detailLoading=false,detailError='',tickets:Ticket[]=[],summary:Summary|null=null,page=1,hasMore=false,filter:'all'|Status='all';
 let selectedId='',selected:Ticket|null=null,messages:Message[]=[],nextBefore:number|null=null,olderLoading=false;
 let composing=false,category:Category='suggestion',title='',body='',reply='',busy=false,feedback='',formError='',fieldError='',confirmAction:'withdraw'|'spam'|'resolve'|''='';
 let accountEpoch=0,listEpoch=0,detailEpoch=0,mounted=false;
 const fmt=(stamp:number)=>new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(stamp*1000));
 const login=()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'));
 const path=(params:Record<string,string|number>={})=>'/api/commissions?'+new URLSearchParams({...Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)])),...(admin?{admin:'1'}:{})}).toString();
 function cleanAccount(){
  ++listEpoch;++detailEpoch;tickets=[];summary=null;selected=null;selectedId='';messages=[];nextBefore=null;page=1;hasMore=false;filter='all';composing=false;category='suggestion';title='';body='';reply='';feedback='';formError='';fieldError='';listError='';detailError='';confirmAction='';busy=false;listLoading=false;detailLoading=false;olderLoading=false;
 }
 async function responseJson(r:Response){try{return await r.json()}catch{return {error:'服务器返回了异常内容，请稍后重试。'}}}
 async function syncAccount(clear=false){
  const epoch=++accountEpoch;
  if(clear){cleanAccount();user=null;accountLoading=true}
  if(!user)accountLoading=true;accountError='';
  try{
   const r=await fetch('/api/me',{cache:'no-store'}),d=await responseJson(r);
   if(!mounted||epoch!==accountEpoch)return;
   if(!r.ok)throw Error(d.error||'账号状态暂时无法读取。');
   const next=d.user as User|null;
   if(!next||next.id!==user?.id||next.role!==user?.role)cleanAccount();
   user=next;accountLoading=false;
   if(user&&(!admin||user.role==='admin')){await loadList();if(selectedId)await loadDetail(selectedId,false);}
  }catch(e){
   if(!mounted||epoch!==accountEpoch)return;
   cleanAccount();user=null;accountLoading=false;accountError=e instanceof Error?e.message:'账号状态暂时无法读取。';
  }
 }
 async function loadList(nextPage=page){
  if(!user)return;
  const epoch=++listEpoch, id=user.id;
  listLoading=true;listError='';
  try{
   const [r,s]=await Promise.all([fetch(path({page:nextPage,status:filter}),{cache:'no-store'}),fetch(path({summary:1}),{cache:'no-store'})]);
   const [d,counts]=await Promise.all([responseJson(r),responseJson(s)]);
   if(!mounted||epoch!==listEpoch||id!==user?.id)return;
   if(r.status===401||s.status===401){void syncAccount(true);return}
   if(!r.ok)throw Error(d.error||'暂时无法读取委托。');
   if(!s.ok)throw Error(counts.error||'暂时无法读取委托统计。');
   tickets=Array.isArray(d.tickets)?d.tickets:[];hasMore=d.hasMore===true;page=d.page;summary=counts;
  }catch(e){if(mounted&&epoch===listEpoch){tickets=[];summary=null;listError=e instanceof Error?e.message:'读取失败，请重试。'}}
  finally{if(mounted&&epoch===listEpoch)listLoading=false}
 }
 async function loadDetail(id:string,clear=true){
  if(!user)return;
  const epoch=++detailEpoch,uid=user.id;
  if(clear){selected=null;messages=[];nextBefore=null;reply='';feedback='';formError='';fieldError='';confirmAction='';}
  selectedId=id;composing=false;detailLoading=true;detailError='';
  try{
   const r=await fetch(path({id}),{cache:'no-store'}),d=await responseJson(r);
   if(!mounted||epoch!==detailEpoch||uid!==user?.id)return;
   if(r.status===401){void syncAccount(true);return}
   if(!r.ok)throw Error(d.error||'暂时无法读取委托。');
   selected=d.ticket;messages=d.messages||[];nextBefore=d.nextBefore??null;
   if(clear&&window.innerWidth<780)requestAnimationFrame(()=>document.getElementById('commission-thread')?.scrollIntoView({block:'start',behavior:'auto'}));
   if(selected?.unread){void markRead(id,uid,epoch);}
  }catch(e){if(mounted&&epoch===detailEpoch){selected=null;messages=[];detailError=e instanceof Error?e.message:'读取失败，请重试。'}}
  finally{if(mounted&&epoch===detailEpoch)detailLoading=false}
 }
 async function markRead(id:string,uid:number,epoch:number){
  const incoming=messages.filter(m=>m.sender_role===(admin?'owner':'admin'));
  if(!incoming.length)return;
  try{
   const r=await fetch('/api/commissions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'read',id,through:Math.max(...incoming.map(m=>m.id)),admin,userId:uid})});
   if(!mounted||epoch!==detailEpoch||uid!==user?.id)return;
   if(r.status===401||r.status===409){void syncAccount();return;}
   if(!r.ok)return;
   if(selected)selected={...selected,unread:false};tickets=tickets.map(t=>t.id===id?{...t,unread:false}:t);if(summary)summary={...summary,unread:Math.max(0,summary.unread-1)};publishActivityChange();
  }catch{/* a later reopen will retry the marker */}
 }
 async function older(){
  if(!selected||nextBefore===null||olderLoading||!user)return;
  const epoch=detailEpoch,uid=user.id,id=selected.id;
  olderLoading=true;detailError='';
  try{
   const r=await fetch(path({id,before:nextBefore}),{cache:'no-store'}),d=await responseJson(r);
   if(!mounted||epoch!==detailEpoch||uid!==user?.id)return;
   if(r.status===401){void syncAccount(true);return}
   if(!r.ok)throw Error(d.error||'较早来信暂时无法读取。');
   const currentIds=new Set(messages.map(m=>m.id));messages=[...d.messages.filter((m:Message)=>!currentIds.has(m.id)),...messages];nextBefore=d.nextBefore??null;
  }catch(e){if(mounted&&epoch===detailEpoch)detailError=e instanceof Error?e.message:'加载失败，请重试。'}
  finally{if(mounted&&epoch===detailEpoch)olderLoading=false}
 }
 function openComposer(){
  ++detailEpoch;selected=null;selectedId='';messages=[];nextBefore=null;detailLoading=false;detailError='';formError='';fieldError='';feedback='';confirmAction='';composing=true;
  if(window.innerWidth<780)requestAnimationFrame(()=>document.getElementById('commission-thread')?.scrollIntoView({block:'start',behavior:'auto'}));
 }
 async function mutate(action:string,extra:Record<string,unknown>,message:string){
  if(!user||busy)return;
  const uid=user.id, epoch=accountEpoch, selection=selectedId;
  busy=true;formError='';fieldError='';feedback='';confirmAction='';
  try{
   const r=await fetch('/api/commissions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,admin,...extra,userId:uid})}),d=await responseJson(r);
   if(!mounted||uid!==user?.id||epoch!==accountEpoch)return;
   if(r.status===401||r.status===409&&d.reason==='identity_changed'){void syncAccount(true);return}
   if(!r.ok){formError=d.error||'操作失败，请重试。';fieldError=d.field||'';return;}
   feedback=message;publishActivityChange();
   if(action==='create'){title='';body='';category='suggestion';filter='all';page=1;await loadDetail(d.id,true);}
   else{if(action==='reply')reply='';if(selection)await loadDetail(selection,false);}
   await loadList();if(uid===user?.id&&epoch===accountEpoch)feedback=message;
  }catch{if(mounted&&uid===user?.id&&epoch===accountEpoch)formError='网络异常，未能确认是否发送成功。请刷新委托列表确认后再试。'}
  finally{if(mounted&&uid===user?.id&&epoch===accountEpoch)busy=false}
 }
 function sendLetter(){
  formError='';fieldError='';
  if(!title.trim()||title.trim().length>100){fieldError='title';formError='请填写 1–100 字的标题。';return}
  if(!body.trim()||body.trim().length>4000){fieldError='body';formError='请填写 1–4000 字的正文。';return}
  void mutate('create',{category,title,body},'来信已送达委托箱，等站长来读。');
 }
 function sendReply(){
  if(!reply.trim()||reply.trim().length>4000){fieldError='reply';formError='请填写 1–4000 字的回复。';return}
  if(selected)void mutate('reply',{id:selected.id,body:reply},'回复已发送。');
 }
 function statusAction(status:Status,message:string){if(selected)void mutate('status',{id:selected.id,status},message)}
 function chooseFilter(value:'all'|Status){filter=value;page=1;void loadList();}
 onMount(()=>{
  mounted=true;void syncAccount();
  const auth=()=>void syncAccount(true);
  const profile=(event:Event)=>{const next=(event as CustomEvent).detail?.user;if(user&&next?.id===user.id)user={...user,nickname:next.nickname,avatarUrl:next.avatarUrl};};
  const visible=()=>{if(!document.hidden&&!busy)void syncAccount()};
  const activity=(event:Event)=>{if((event as CustomEvent).detail?.remote)visible()};
  window.addEventListener('oregairu:activity-changed',activity);
  window.addEventListener('oregairu:auth',auth);window.addEventListener('oregairu:profile',profile);document.addEventListener('visibilitychange',visible);
  return()=>{mounted=false;++accountEpoch;++listEpoch;++detailEpoch;window.removeEventListener('oregairu:activity-changed',activity);window.removeEventListener('oregairu:auth',auth);window.removeEventListener('oregairu:profile',profile);document.removeEventListener('visibilitychange',visible)};
 });
</script>

<section class="commission-shell" aria-labelledby="commission-title">
 <header class="envelope-cover">
  <div class="envelope-decoration" aria-hidden="true"><span>奉</span><i>AFTER<br/>SCHOOL</i></div>
  <div class="cover-copy"><p class="eyebrow">{admin?'CLUB MAILROOM / STAFF':'PRIVATE LETTERS / 02'}</p>
   <h1 id="commission-title">{admin?'站长 · 委托管理':'奉仕部委托箱'}</h1>
   <p>{admin?'把一封封来信认真读完，给每位来访者一个回应。':'有些话不必说给所有人听。写下一封信，投进放学后的部室。'}</p>
   <div class="privacy-mark"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg> 仅委托本人和站长可见 · 不公开邮箱或来信内容</div>
  </div>
 </header>
 {#if accountLoading}
  <div class="letter-empty" role="status">正在打开委托箱…</div>
 {:else if accountError}
  <div class="letter-empty"><p role="alert">{accountError}</p><button class="primary" on:click={()=>syncAccount(true)}>重新读取账号</button></div>
 {:else if !user||(admin&&user.role!=='admin')}
  <div class="letter-empty">
   <span class="empty-symbol" aria-hidden="true">✉</span>
   <h2>{admin?'站长专用来信台':'一封信，只留给你和站长。'}</h2>
   <p>{admin?'仅站长账号可以查看处理台。':'请先登录或注册并验证邮箱，就可以提交委托，并在这里查看站长回复。'}</p>
   {#if !user}<button class="primary" on:click={login}>登录 / 注册</button>{:else}<a class="primary" href={url('/commissions/')}>返回我的委托</a>{/if}
  </div>
 {:else}
  <div class="mail-summary">
   <div><strong>{summary?.total??'—'}</strong><span>{admin?'收到的委托':'我的委托'}</span></div>
   <div><strong>{summary?.pending??'—'}</strong><span>待站长回复</span></div>
   <div><strong class:alert-count={!!summary?.unread}>{summary?.unread??'—'}</strong><span>{admin?'未读来信':'未读回复'}</span></div>
   <div class="mail-actions">
    {#if !admin}<button class="primary" disabled={busy} on:click={openComposer}>✎ 写下新委托</button>
    {:else}<a class="secondary" href={url('/admin/panel/')}>返回站长后台 ↗</a>{/if}
    <button class="secondary" disabled={listLoading||busy} on:click={()=>{void loadList();if(selectedId)void loadDetail(selectedId,false);}}>刷新</button>
   </div>
  </div>
  <div class="mail-workbench" class:compact-inbox={!composing&&!selected&&!detailLoading&&!detailError&&!tickets.length&&!listLoading&&!listError}>
   <aside class="mail-list" aria-labelledby="mail-list-title">
    <div class="list-heading"><span class="eyebrow">INBOX / {admin?'ALL LETTERS':'MY LETTERS'}</span><h2 id="mail-list-title">{admin?'委托收件台':'我的来信'}</h2></div>
    <label class="filter-label">状态筛选 <select bind:value={filter} disabled={busy} on:change={()=>chooseFilter(filter)}>{#each filters as f}<option value={f.value}>{f.label}</option>{/each}</select></label>
    {#if listLoading}<p class="list-empty" role="status">正在读取…</p>
    {:else if listError}<p class="list-empty" role="alert">{listError}</p><button class="secondary retry" on:click={()=>loadList()}>重试</button>
    {:else if !tickets.length}<p class="list-empty">{filter==='all'?(admin?'目前还没有收到委托。':'一封来信也没有。不妨先写下想说的话。'):'这里没有对应状态的委托。'}</p>
    {:else}
     {#each tickets as ticket (ticket.id)}
      <button class="mail-row" class:chosen={selectedId===ticket.id} disabled={busy} aria-current={selectedId===ticket.id?'true':undefined} on:click={()=>loadDetail(ticket.id)}>
       <span class="row-line"><span>{categories[ticket.category]}</span>{#if ticket.unread}<span class="unread-dot">未读</span>{/if}<time>{fmt(ticket.updated_at)}</time></span>
       <strong>{ticket.title}</strong>
       <span class="row-line"><span class="status-chip {ticket.status}">{states[ticket.status]}</span>{#if admin&&ticket.nickname}<span class="nickname"><MemberAvatar avatarUrl={ticket.avatarUrl} nickname={ticket.nickname} size="1.2rem"/>{ticket.nickname}</span>{/if}</span>
      </button>
     {/each}
     {#if page>1||hasMore}<div class="pagination"><button disabled={page===1||busy} class="secondary" on:click={()=>loadList(page-1)}>上一页</button><span>第 {page} 页</span><button disabled={!hasMore||busy} class="secondary" on:click={()=>loadList(page+1)}>下一页</button></div>{/if}
    {/if}
   </aside>
   <section class="mail-desk" id="commission-thread" aria-label={composing?'撰写委托':'来信详情'}>
    {#if composing&&!admin}
     <div class="desk-heading"><p class="eyebrow">NEW LETTER</p><h2>致站长的一封信</h2><p>不必拘泥格式，认真写下你的想法就好。请不要填写密码、联系方式或真实身份等敏感信息。</p></div>
     <form on:submit|preventDefault={sendLetter}>
      <fieldset disabled={busy}>
       <label>来信类型<select bind:value={category}>{#each Object.entries(categories) as [value,label]}<option {value}>{label}</option>{/each}</select></label>
       {#if category==='help'}<p class="field-note">这里是粉丝站站长的非正式交流信箱，并非即时或专业求助服务；紧急情况请联系当地救助机构或可信赖的人。</p>{/if}
       <label>标题 <small>{title.length}/100</small><input bind:value={title} maxlength="100" required aria-invalid={fieldError==='title'} placeholder="想谈谈什么？"/></label>
       <label>来信正文 <small>{body.length}/4000</small><textarea bind:value={body} maxlength="4000" rows="8" required aria-invalid={fieldError==='body'} placeholder="今天，我想对奉仕部说……"></textarea></label>
      </fieldset>
      <div class="send-footer"><span>私密来信 · 仅你和站长可读</span><button type="submit" class="primary" disabled={busy}>{busy?'正在投递…':'投进委托箱 →'}</button></div>
     </form>
    {:else if detailLoading}
     <div class="desk-empty" role="status">正在展开信件…</div>
    {:else if detailError&&!selected}
     <div class="desk-empty"><p role="alert">{detailError}</p><button class="secondary" on:click={()=>loadDetail(selectedId)}>重新打开信件</button></div>
    {:else if selected}
     <div class="desk-heading"><div class="letter-meta"><p class="eyebrow">{categories[selected.category]} · {fmt(selected.created_at)}</p><span class="status-chip {selected.status}">{states[selected.status]}</span></div><h2>{selected.title}</h2>{#if admin}<p class="sender-profile"><MemberAvatar avatarUrl={selected.avatarUrl} nickname={selected.nickname} size="1.9rem"/>来信者：{selected.nickname||'奉仕部访客'}</p>{:else}<p>这封信只留给你和站长。</p>{/if}</div>
     {#if nextBefore!==null}<button class="secondary previous" disabled={olderLoading} on:click={older}>{olderLoading?'加载中…':'查看较早来信 ↑'}</button>{/if}
     {#if detailError}<p class="inline-error" role="alert">{detailError}</p>{/if}
     <div class="thread" aria-label="通信记录">
      {#each messages as m (m.id)}
       <article class="letter-message" class:staff-note={m.sender_role==='admin'}>
        <header><MemberAvatar avatarUrl={m.sender_role==='admin'?(admin?user.avatarUrl:'/avatars/club.webp'):(admin?selected.avatarUrl:user.avatarUrl)} nickname={m.sender_role==='admin'?'站长':admin?selected.nickname:user.nickname} size="1.65rem"/><strong>{m.sender_role==='admin'?'站长':admin?'委托人':'我'}</strong><time>{fmt(m.created_at)}</time></header>
        <p>{m.body}</p>
       </article>
      {/each}
     </div>
     {#if selected.status==='pending'||selected.status==='replied'}
      <form class="reply-form" on:submit|preventDefault={sendReply}><label>{admin?'给来信者回复':'补充想法'}<small>{reply.length}/4000</small><textarea rows="4" bind:value={reply} maxlength="4000" required disabled={busy} aria-invalid={fieldError==='reply'} placeholder={admin?'认真写下你的回复。':'还有什么想说的……'}></textarea></label><div class="send-footer"><span>{admin?'发送后对方会看到未读回复提醒。':'发送后，委托会重新进入等待回复状态。'}</span><button class="primary" type="submit" disabled={busy}>{busy?'发送中…':'发送回复'}</button></div></form>
      <div class="thread-actions">
       <button class="secondary" disabled={busy} on:click={()=>confirmAction='resolve'}>标记已解决</button>
       {#if !admin&&selected.status==='pending'&&selected.lastIncoming===0}<button class="secondary danger" disabled={busy} on:click={()=>confirmAction='withdraw'}>撤回未处理来信</button>{/if}
       {#if admin}<button class="secondary danger" disabled={busy} on:click={()=>confirmAction='spam'}>标记不当来信</button>{/if}
      </div>
     {:else if selected.status==='resolved'}
      <div class="closed-note"><strong>这封委托已结案。</strong><p>如果还有没说完的话，可以重新打开。</p><button class="secondary" disabled={busy} on:click={()=>statusAction('pending','委托已重新打开。')}>重新打开</button>{#if admin}<button class="secondary danger" disabled={busy} on:click={()=>confirmAction='spam'}>标记不当来信</button>{/if}</div>
     {:else if selected.status==='spam'}
      <div class="closed-note"><strong>这封委托已被标记为不当来信。</strong><p>当前不能继续回复，内容仍保留在私密委托记录中。</p>{#if admin}<button class="secondary" disabled={busy} on:click={()=>statusAction('pending','标记已解除，委托重新打开。')}>解除标记并打开</button>{/if}</div>
     {:else}
      <div class="closed-note"><strong>这封委托已撤回。</strong><p>来信已停止处理。如有新想法，可以重新投递一封信。</p>{#if !admin}<button class="secondary" disabled={busy} on:click={openComposer}>写新委托</button>{/if}</div>
     {/if}
     {#if confirmAction}
      <div class="confirm-box" role="group" aria-label="确认操作">
       <strong>{confirmAction==='withdraw'?'确认撤回这封来信？':confirmAction==='spam'?'确认标记为不当来信？':'确认已解决这封委托？'}</strong>
       <p>{confirmAction==='withdraw'?'撤回后该委托会停止处理，不能继续补充。':confirmAction==='spam'?'会立即关闭回复，仅本人和站长仍可查看记录。':'结束本次通信，后续如需要还可以重新打开。'}</p>
       <div><button class="secondary" on:click={()=>confirmAction=''}>取消</button><button class="primary" on:click={()=>{if(!selected)return;if(confirmAction==='withdraw')void mutate('withdraw',{id:selected.id},'来信已撤回。');else if(confirmAction==='spam')statusAction('spam','已标记不当来信。');else statusAction('resolved','委托已结案。');}}>确认</button></div>
      </div>
     {/if}
    {:else}
     <div class="desk-empty"><div class="desk-illustration" aria-hidden="true"><span>奉</span></div><h2>{admin?'等待被阅读的来信':'把话留在这里吧。'}</h2><p>{admin?'选择左侧委托查看通信记录。':'选择一封旧信，或写下新的委托。每封信都有独立的通信记录。'}</p>{#if !admin}<button class="primary" on:click={openComposer}>写一封信</button>{/if}</div>
    {/if}
    {#if formError}<p class="inline-error" role="alert">{formError}</p>{/if}
    {#if feedback}<p class="inline-success" role="status">{feedback}</p>{/if}
   </section>
  </div>
 {/if}
 <footer class="mail-footer"><a href={url('/club/')}>← 返回奉仕部</a>{#if !admin}<a href={url('/guestbook/')}>想和大家交流？去公开留言簿 ↗</a>{#if user?.role==='admin'}<a href={url('/admin/commissions/')}>站长委托处理台 ↗</a>{/if}{/if}<span>非官方粉丝站 · 部室通信</span></footer>
</section>
<style>
 .commission-shell{--ink:var(--accent-ink);--paper:color-mix(in oklab,var(--card-bg) 96%,#f4deb7);--edge:color-mix(in oklab,var(--line-divider) 75%,var(--primary));min-width:0}
 .envelope-cover{position:relative;display:flex;overflow:hidden;isolation:isolate;align-items:center;gap:clamp(1rem,3vw,3rem);padding:clamp(1.3rem,4vw,2.3rem);border:1px solid #6e9bc149;border-radius:1.2rem;background:linear-gradient(110deg,#203e59,#476d89 75%,#5f778c);color:#f4f8fa;box-shadow:inset 0 1px 1px #ffffff36}
 .envelope-cover:after{content:'';position:absolute;inset:0;z-index:-1;background:repeating-linear-gradient(135deg,transparent 0 18px,#f4e4c106 18px 19px);pointer-events:none}
 .envelope-decoration{position:relative;flex:none;width:clamp(5rem,13vw,10rem);aspect-ratio:4/3;display:grid;place-content:center;border-radius:.6rem;background:#f2dfb7;color:#463320;transform:rotate(-7deg);border:1px solid #fef3d7;box-shadow:0 1rem 1.5rem #0c203956,inset 0 0 0 5px #dfc79f}
 .envelope-decoration:before{content:'';position:absolute;inset:0;background:linear-gradient(29deg,transparent 49.5%,#c0a776 50%,transparent 50.5%),linear-gradient(-29deg,transparent 49.5%,#c0a776 50%,transparent 50.5%);clip-path:polygon(0 0,100% 0,100% 61%,50% 73%,0 61%)}
 .envelope-decoration span{position:relative;z-index:1;display:grid;place-content:center;width:2.2rem;height:2.2rem;background:#ae776d;color:#fff4e8;border:2px solid #edc6b8;border-radius:50%;font-weight:800;box-shadow:0 2px 5px #5e3d3960}
 .envelope-decoration i{position:absolute;bottom:.3rem;right:.4rem;font-size:.47rem;letter-spacing:.1em;line-height:1.15;font-style:normal;text-align:right;opacity:.68}
 .cover-copy{min-width:0}.eyebrow{font-size:.65rem;letter-spacing:.16em;font-weight:800;color:var(--ink);margin:0 0 .25rem}.cover-copy .eyebrow{color:#e5caa0}
 .cover-copy h1{font-size:clamp(1.6rem,4vw,3rem);font-weight:800;line-height:1.15;margin:.35rem 0 .6rem}
 .cover-copy p:not(.eyebrow){line-height:1.6;font-size:.92rem;color:#e2edfa}
 .privacy-mark{display:inline-flex;align-items:center;gap:.4rem;margin-top:.75rem;color:#f1e4c8;font-size:.7rem;font-weight:700;line-height:1.5}
 .privacy-mark svg{flex:none}
 .mail-summary{display:grid;grid-template-columns:repeat(3, minmax(0,1fr)) minmax(0,auto);align-items:center;gap:.6rem;padding:1rem .1rem .9rem}
 .mail-summary>div:not(.mail-actions){display:flex;align-items:baseline;justify-content:center;gap:.45rem;padding:.45rem;border-right:1px solid var(--edge)}
 .mail-summary>div:nth-child(3){border-right:0}.mail-summary strong{font-size:1.5rem;line-height:1;font-weight:800;color:var(--ink)}.mail-summary strong.alert-count{color:#cb6e58}.mail-summary span{font-size:.73rem}
 .mail-actions{display:flex;align-items:center;justify-content:flex-end;gap:.5rem;flex-wrap:wrap}
 .primary,.secondary{display:inline-flex;align-items:center;justify-content:center;padding:.55rem .85rem;border:1px solid transparent;border-radius:.55rem;font-size:.82rem;font-weight:700;line-height:1.4;transition:background .15s;white-space:normal}
 .primary{background:var(--action-bg);color:var(--action-fg)}.primary:not(:disabled):hover{filter:brightness(.94)}
 .secondary{background:var(--btn-regular-bg);color:var(--ink);border-color:var(--edge)}.secondary:not(:disabled):hover{background:var(--btn-regular-bg-hover,var(--btn-regular-bg))}
 button:disabled{opacity:.55;cursor:not-allowed}.danger{color:var(--ink);border-color:#b55d5750}
 .mail-workbench{display:grid;grid-template-columns:minmax(15rem,.82fr) minmax(0,1.65fr);align-items:start;border:1px solid var(--edge);border-radius:1rem;overflow:hidden;background:var(--card-bg);min-width:0;box-shadow:0 .25rem 1rem #34536c08}
 .mail-list{padding:1rem .85rem;min-width:0;background:color-mix(in oklab,var(--card-bg) 92%,var(--primary));align-self:stretch;border-right:1px solid var(--edge)}
 .list-heading h2,.desk-heading h2,.letter-empty h2,.desk-empty h2{font-size:1.3rem;font-weight:800;overflow-wrap:anywhere;line-height:1.4}
 .filter-label{display:flex;align-items:center;gap:.5rem;justify-content:space-between;font-size:.73rem;margin:.7rem 0 .5rem;font-weight:700}
 .filter-label select{max-width:65%;font-size:.78rem;padding:.35rem .45rem}
 select,input,textarea{border:1px solid var(--edge);border-radius:.5rem;background:var(--card-bg);color:inherit;padding:.6rem .65rem;font:inherit;min-width:0;width:100%}
 textarea{resize:vertical;line-height:1.6;overflow-wrap:anywhere}textarea:focus,input:focus,select:focus{outline:2px solid var(--primary);outline-offset:1px}
 [aria-invalid="true"]{border-color:#c66d5c;outline:1px solid #c66d5c}
 .mail-row{text-align:left;display:block;width:100%;padding:.75rem .6rem;border-bottom:1px solid var(--edge);border-left:3px solid transparent;border-radius:.35rem;min-width:0}
 .mail-row:hover,.mail-row.chosen{background:var(--card-bg);border-left-color:var(--primary)}.mail-row.chosen{box-shadow:0 1px 3px #233b4e10}
 .mail-row strong{display:block;font-size:.93rem;margin:.3rem 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .row-line{display:flex;align-items:center;gap:.35rem;min-width:0;font-size:.68rem;color:var(--ink)}.row-line time{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap;opacity:.85}.row-line .nickname{margin-left:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 .unread-dot{font-weight:bold;color:#b64e3d}.unread-dot:before{content:'● ';font-size:.55rem}.status-chip{display:inline-flex;align-items:center;border:1px solid var(--edge);border-radius:999px;font-weight:700;font-size:.66rem;padding:.17rem .45rem;background:var(--btn-regular-bg);color:var(--ink);white-space:nowrap}.status-chip.pending{background:color-mix(in oklab,var(--card-bg) 87%,#e2b362);color:color-mix(in oklab,var(--ink) 46%,#ae6b24)}.status-chip.resolved{background:color-mix(in oklab,var(--card-bg) 87%,#76bc9c);color:color-mix(in oklab,var(--ink) 52%,#4b926d)}.status-chip.withdrawn,.status-chip.spam{opacity:.8}
 .pagination{display:flex;align-items:center;justify-content:space-between;gap:.3rem;padding-top:.7rem;font-size:.72rem}.pagination .secondary{font-size:.7rem;padding:.4rem}
 .list-empty{font-size:.82rem;opacity:.7;line-height:1.6;padding:.9rem .15rem}.retry{margin-top:.2rem}
 /* The empty inbox should not require a full-height letter reader. Keep the desk spacious only when a letter or composer is actually present. */
 .compact-inbox .mail-desk{min-height:0}.compact-inbox .desk-empty{min-height:0;padding:1rem .7rem;gap:.5rem}
 .mail-desk{min-width:0;padding:clamp(1rem,3vw,1.7rem);scroll-margin-top:5.5rem;min-height:24rem;background:linear-gradient(125deg,var(--paper),var(--card-bg) 45%)}
 .desk-heading{padding-bottom:.8rem;border-bottom:1px dashed var(--edge);margin-bottom:1.1rem}.desk-heading>p:not(.eyebrow){font-size:.83rem;line-height:1.65;opacity:.75;margin-top:.45rem}
 .letter-meta{display:flex;gap:.6rem;align-items:center;justify-content:space-between;flex-wrap:wrap}.letter-meta .eyebrow{margin:0}
 .desk-heading h2{margin-top:.3rem}
 form fieldset{border:0;margin:0;padding:0;min-width:0}
 form label{display:block;font-weight:700;font-size:.8rem;line-height:1.8;margin:.7rem 0}form label>input,form label>select,form label>textarea{display:block;margin-top:.3rem;font-size:.87rem;font-weight:400}
 form small{float:right;font-weight:400;opacity:.68;font-variant-numeric:tabular-nums}.field-note{font-size:.74rem;line-height:1.6;opacity:.8}
 .send-footer{display:flex;align-items:center;justify-content:space-between;gap:.75rem;margin-top:.65rem}.send-footer span{font-size:.72rem;line-height:1.5;opacity:.75}.send-footer .primary{flex:none}
 .thread{display:flex;flex-direction:column;gap:.8rem;min-width:0}
 .letter-message{position:relative;padding:.85rem 1rem;background:var(--card-bg);border:1px solid var(--edge);border-left:3px solid #d5b77e;border-radius:.65rem;min-width:0}.letter-message.staff-note{border-left-color:var(--primary);background:color-mix(in oklab,var(--card-bg) 96%,var(--primary))}
 .letter-message header{display:flex;align-items:center;gap:.45rem;font-size:.78rem}.letter-message time{margin-left:auto;font-size:.7rem;opacity:.66}
 .sender-profile{display:flex;align-items:center;gap:.45rem}.nickname{display:flex;align-items:center;gap:.25rem}
 .letter-message p{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.88rem;line-height:1.8;margin:.65rem 0 .15rem}
 .previous{margin:0 0 .7rem;width:100%}
 .reply-form{padding-top:1rem;margin-top:1rem;border-top:1px dashed var(--edge)}
 .thread-actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem}
 .closed-note,.confirm-box{border:1px dashed var(--edge);padding:.8rem;border-radius:.6rem;margin-top:1rem;font-size:.85rem}.closed-note p,.confirm-box p{font-size:.8rem;line-height:1.55;margin:.35rem 0 .6rem;opacity:.8}.closed-note button{margin-right:.3rem}.confirm-box>div{display:flex;gap:.5rem}
 .inline-error,.inline-success{padding:.6rem .8rem;border-radius:.5rem;font-size:.8rem;margin:.7rem 0 0;border:1px solid var(--edge);background:var(--btn-regular-bg);line-height:1.55;overflow-wrap:anywhere}.inline-error{border-color:#bf6c58;color:inherit}.inline-success{color:var(--ink)}
 .letter-empty,.desk-empty{display:flex;align-items:center;flex-direction:column;text-align:center;justify-content:center;gap:.65rem;padding:clamp(1.2rem,4vw,3rem);min-height:18rem;line-height:1.65}.letter-empty{margin-top:1rem;background:var(--card-bg);border:1px solid var(--edge);border-radius:1rem}
 .letter-empty p,.desk-empty p{font-size:.87rem;opacity:.75;max-width:24rem}.empty-symbol{color:var(--ink);font-size:2.4rem;line-height:1}.desk-illustration{width:4rem;aspect-ratio:1.3;display:grid;place-items:center;border-radius:.4rem;border:1px solid var(--edge);background:linear-gradient(30deg,transparent 49%,var(--edge) 50%,transparent 51%),linear-gradient(-30deg,transparent 49%,var(--edge) 50%,transparent 51%),var(--btn-regular-bg);transform:rotate(-5deg)}
 .desk-illustration span{border-radius:50%;background:var(--action-bg);color:var(--action-fg);font-size:.75rem;font-weight:700;width:1.35rem;height:1.35rem;display:grid;place-items:center}
 .mail-footer{display:flex;flex-wrap:wrap;gap:.65rem 1rem;font-size:.72rem;padding:.85rem .15rem;color:var(--ink)}.mail-footer a{font-weight:700}.mail-footer span{margin-left:auto;opacity:.75}
 :global(.dark) .envelope-cover{background:linear-gradient(110deg,#203348,#3b536e)}:global(.dark) .unread-dot,:global(.dark) .mail-summary strong.alert-count{color:#e1a392}
 :global(.dark) .status-chip.pending,:global(.dark) .status-chip.resolved{color:var(--ink)}
 @media(max-width:779px){.mail-workbench{grid-template-columns:1fr}.mail-list{border-right:0;border-bottom:1px solid var(--edge)}.mail-list .mail-row{padding:.65rem}.mail-desk{min-height:18rem}.mail-summary{grid-template-columns:repeat(3,minmax(0,1fr));gap:.3rem}.mail-summary>div:not(.mail-actions){flex-direction:column;align-items:center;gap:.2rem;padding:.35rem}.mail-actions{grid-column:1/-1;justify-content:stretch;margin-top:.5rem}.mail-actions .primary{flex:1}.mail-summary span{font-size:.68rem}.envelope-cover{gap:.85rem}.cover-copy p:not(.eyebrow){font-size:.79rem}.privacy-mark{font-size:.64rem}.envelope-decoration{width:3.45rem;aspect-ratio:1}.envelope-decoration span{width:1.6rem;height:1.6rem;font-size:.72rem}.envelope-decoration i{display:none}.mail-footer span{margin-left:0;width:100%}}
 @media(max-width:365px){.envelope-decoration{display:none}.mail-row strong{font-size:.86rem}.send-footer{align-items:flex-start;flex-direction:column}.send-footer .primary{width:100%}}
</style>
