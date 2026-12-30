<script>
 import {createEventDispatcher,onMount} from 'svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 export let actorId=null;
 const dispatch=createEventDispatcher();
 let opened=false,loading=false,busy=false,users=[],query='',searched='',cursor=null,next=null,history=[],mfaReady=false;
 let selected=null,reason='',confirmation='',code='',message='',error='',epoch=0,active=true;
 const reasons=[['spam','垃圾信息或广告'],['abuse','违反社区规范'],['request','用户本人申请'],['duplicate','重复或测试账号'],['other','其他管理原因']];
 const clear=()=>{selected=null;reason='';confirmation='';code='';};
 function reset(){++epoch;opened=false;loading=false;users=[];query='';searched='';cursor=null;next=null;history=[];mfaReady=false;clear();message='';error='';}
 async function load(before=null,term=searched){
  if(busy)return false;
  const token=++epoch;loading=true;error='';
  try{
   const params=new URLSearchParams();if(term)params.set('q',term);if(before!==null)params.set('before',String(before));
   const r=await fetch('/api/admin/users?'+params,{cache:'no-store'}),d=await r.json();
   if(!active||token!==epoch)return false;
   if(!r.ok||d.actorId!==actorId){users=[];mfaReady=false;next=null;throw Error(d.error||'登录身份已变化，请刷新后台。');}
   users=d.users;next=d.nextBefore;mfaReady=d.mfaReady;cursor=before;searched=term;return true;
  }catch(e){if(active&&token===epoch)error=e.message||'无法读取用户列表，请重试。';return false;}
  finally{if(active&&token===epoch)loading=false;}
 }
 export function open(){
  if(opened||busy)return;opened=true;void load();
 }
 async function toggle(){
  if(busy)return;
  if(opened){reset();return;}
  open();
 }
 async function search(){if(loading||busy)return;clear();if(await load(null,query.trim()))history=[];}
 async function pageForward(){
  if(!next||loading||busy)return;
  const old=cursor;clear();if(await load(next))history=[...history,old];
 }
 async function pageBack(){
  if(!history.length||loading||busy)return;
  clear();if(await load(history.at(-1)))history=history.slice(0,-1);
 }
 function choose(u){if(busy||loading||!mfaReady||u.protected)return;clear();selected=u;message='';error='';}
 async function remove(){
  if(!selected||busy||!mfaReady||confirmation!=='删除账号'||!reason||!/^\d{6}$/.test(code))return;
  const target=selected,uid=actorId,token=++epoch,payload={action:'delete',targetId:target.id,expectedEmail:target.email,expectedActorId:uid,reason,confirmation,code};
  code='';busy=true;message='';error='';
  try{
   const r=await fetch('/api/admin/users',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),d=await r.json();
   if(!active||epoch!==token||actorId!==uid)return;
   if(!r.ok)throw Error(d.error||'删除结果暂未确认，请刷新列表核对。');
   if(d.ok!==true||d.deleted!==true||d.targetId!==target.id||d.actorId!==uid)throw Error('删除结果暂未确认，请刷新列表核对。');
   users=users.filter(u=>u.id!==target.id);clear();message='账号已删除，原会话和关联资料已清理。该邮箱仍可重新注册。';
   dispatch('deleted',{targetId:target.id});
  }catch(e){if(active&&epoch===token)error=e.message||'删除结果暂未确认，请刷新列表核对。';}
  finally{busy=false;}
 }
 onMount(()=>{
  active=true;
  const auth=e=>{if(e.detail?.user?.id!==actorId||e.detail?.user?.role!=='admin')reset();};
  window.addEventListener('oregairu:auth',auth);
  return()=>{active=false;++epoch;window.removeEventListener('oregairu:auth',auth);clear();};
 });
</script>
<section class="user-manager" id="admin-users" tabindex="-1" aria-label="用户管理">
 <div class="heading">
  <div><h2>用户管理</h2><p>查找账号；删除后不封禁邮箱，用户可重新注册。</p></div>
  <button type="button" class="ghost" disabled={busy} on:click={toggle} aria-expanded={opened}>{opened?'收起':'打开用户管理'}</button>
 </div>
 {#if opened}
  <form class="search" on:submit|preventDefault={search}>
   <label class="sr-only" for="manage-user-search">搜索用户</label>
   <input id="manage-user-search" bind:value={query} maxlength="80" placeholder="搜索昵称、邮箱或用户 ID" disabled={busy}>
   <button class="primary" disabled={busy||loading}>搜索</button>
   <button type="button" class="ghost" disabled={busy||loading} on:click={()=>load(cursor)}>刷新列表</button>
  </form>
  {#if !mfaReady&&!loading&&!error}<p class="notice">删除用户需要站长二次验证。<a href="/me/security/">前往账号安全 ↗</a></p>{/if}
  {#if loading}<p class="muted" role="status">正在读取用户…</p>{/if}
  {#if message}<p class="notice" role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#each users as u (u.id)}
   <div class="row">
    <div class="identity"><MemberAvatar avatarUrl={u.avatarUrl} nickname={u.nickname} size="2.35rem"/><div><strong>{u.nickname}</strong><small>{u.email}</small><small>#{u.id} · {u.verified?'邮箱已验证':'邮箱未验证'} · {String(u.createdAt||'').slice(0,10)}</small></div></div>
    {#if u.protected}<span class="badge">受保护账号</span>
    {:else}<button type="button" class="ghost danger" disabled={busy||loading||!mfaReady} on:click={()=>choose(u)}>删除账号</button>{/if}
   </div>
   {#if selected?.id===u.id}
    <form class="confirmation" on:submit|preventDefault={remove}>
     <h3>确认永久删除 #{u.id}：{u.nickname}</h3><p>{u.email}</p>
     <p>将删除此账号、个人资料、评论、点赞、收藏、阅读进度、留言及私密委托，并结束所有登录会话。其他用户的回复不会随意删除。此操作不可撤销；同邮箱可重新注册为新账号。</p>
     <label for="manage-delete-reason">删除原因（仅记录管理分类）</label>
     <select id="manage-delete-reason" bind:value={reason} disabled={busy} required><option value="">请选择</option>{#each reasons as [value,label]}<option {value}>{label}</option>{/each}</select>
     <label for="manage-delete-confirmation">输入“删除账号”确认</label>
     <input id="manage-delete-confirmation" bind:value={confirmation} autocomplete="off" maxlength="12" disabled={busy} required>
     <label for="manage-delete-code">输入验证器的最新六位动态验证码</label>
     <input id="manage-delete-code" bind:value={code} autocomplete="one-time-code" inputmode="numeric" pattern={"[0-9]{6}"} maxlength="6" disabled={busy} required>
     <p class="muted">刚完成登录二次验证时，请等待验证器生成下一组验证码。</p>
     <div class="actions"><button class="delete" disabled={busy||confirmation!=='删除账号'||!reason||!/^\d{6}$/.test(code)}>{busy?'正在删除…':'永久删除此账号'}</button><button type="button" class="ghost" disabled={busy} on:click={clear}>取消</button></div>
    </form>
   {/if}
  {:else}
   {#if !loading&&!error}<p class="muted">没有符合条件的用户。</p>{/if}
  {/each}
  <div class="pagination"><button class="ghost" disabled={!history.length||busy||loading} on:click={pageBack}>上一页</button><span class="muted" aria-live="polite">第 {history.length+1} 页</span><button class="ghost" disabled={!next||busy||loading} on:click={pageForward}>下一页</button></div>
 {/if}
</section>
<style>
 .user-manager{margin-top:1.5rem;border-top:1px solid var(--line-divider);padding-top:1rem;display:grid;gap:.65rem;min-width:0}
 .heading,.row,.actions,.pagination,.search{display:flex;align-items:center;justify-content:space-between;gap:.65rem;flex-wrap:wrap}
 h2{font-size:1.1rem;font-weight:800}h3{font-weight:800;color:var(--accent-ink)}
 .heading p,.muted,.identity small,.confirmation p{color:var(--text-75);font-size:.8rem;line-height:1.65;overflow-wrap:anywhere}
 .row{border-bottom:1px solid var(--line-divider);padding:.55rem 0}
 .identity{display:flex;align-items:center;gap:.6rem;min-width:0;flex:1}.identity div{min-width:0}.identity strong,.identity small{display:block;overflow-wrap:anywhere}
 .search input{flex:1;min-width:min(14rem,100%)}input,select{min-height:44px;background:var(--btn-regular-bg);border:1px solid var(--line-divider);border-radius:var(--r-sm);padding:.55rem .7rem;color:var(--base-text);outline-color:var(--accent-ink)}
 .ghost,.primary,.delete{padding:.5rem .85rem;min-height:44px;border-radius:var(--r-sm);font-weight:700;font-size:.82rem}
 .ghost{background:var(--btn-regular-bg);color:var(--accent-ink)}.primary{background:var(--action-bg);color:var(--action-fg)}
 .danger,.error{color:var(--c-pink-dark)}.delete{background:#a6203d;color:white}.delete:hover{background:#8d1531}
 button:disabled{cursor:not-allowed;opacity:.5}.badge{background:var(--btn-regular-bg);padding:.4rem .6rem;border-radius:999px;font-size:.72rem;color:var(--accent-ink);font-weight:700}
 .confirmation{display:grid;gap:.55rem;border:1px solid var(--line-divider);padding:1rem;border-radius:var(--r-lg);background:var(--card-bg);min-width:0}
 .confirmation label{font-size:.84rem;font-weight:700}.confirmation input,.confirmation select{width:100%}.confirmation p:first-of-type{font-weight:700}.actions{justify-content:flex-start}
 .notice,.error{background:var(--btn-regular-bg);padding:.65rem;border-radius:var(--r-sm);font-size:.85rem}.notice a{font-weight:700;color:var(--accent-ink)}.pagination{justify-content:center}
</style>
