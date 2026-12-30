<script>
 import {onMount,tick} from "svelte";
 import {publishWritingChange,listenWritingChange} from '../scripts/article-change';
 import {publishActivityChange} from '../scripts/shared-read';
 import OnlineArticleBody from './OnlineArticleBody.svelte';
 const empty=()=>({slug:'',title:'',description:'',tags:'',content:''});
 const idForDraft=()=>crypto.randomUUID().replaceAll('-','');
 const displayTime=t=>!t?'':new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short'}).format(new Date(Number(t)*1000));
 const signature=v=>JSON.stringify([v.slug,v.title,v.description,v.tags,v.content]);
 const normalize=v=>({slug:String(v?.slug||''),title:String(v?.title||''),description:String(v?.description||''),tags:String(v?.tags||''),content:String(v?.content||'')});
 let alive=false,loadEpoch=0,generation=0,historyEpoch=0,identity=null,autosaveSerial=0;
 let listFilter='all',deepLinkDone=false,entryStatus='',entrySlug='';
 let loading=true,loadError='',draftListError='',user=null,articles=[],drafts=[],maxDrafts=30;
 let title='',slug='',description='',tags='',content='',originalSlug='',articleId=null,baseRevision=null,articleStatus='';
 let workspaceId='',workspaceRevision=0,savedSignature=signature(empty()),savedAt=0,manualBaseline=signature(empty()),syncState='idle',syncError='',syncing=false,syncPromise=null;
 let delayTimer,deadlineTimer;
 let msg='',errorMsg='',preview=false,busy=false,articlesReady=false,heading;
 let historyOpen=false,historyLoading=false,historyError='',versions=[],versionDetail=null,versionLoading=false;
 $: form={slug,title,description,tags,content};
 $: contentSignature=signature(form);
 $: dirty=contentSignature!==savedSignature;
 $: articleDirty=contentSignature!==manualBaseline;
 $: visibleArticles=articles.filter(a=>listFilter==='all'||a.status===listFilter);
 $: currentArticle=articleId?articles.find(a=>a.id===articleId):null;
 $: baseOutdated=!!(articlesReady&&articleId&&(!currentArticle||currentArticle.revision!==baseRevision));
 $: if(alive&&user?.role==='admin'&&dirty&&!busy) schedule(contentSignature);
 function stopTimers(){clearTimeout(delayTimer);clearTimeout(deadlineTimer);delayTimer=deadlineTimer=undefined;}
 function newBlank(){
  setEditor(empty(),{articleId:null,baseRevision:null,baseSlug:'',status:'',workspaceId:'',workspaceRevision:0,savedAt:0,covered:true});
 }
 function setEditor(data,options){
  stopTimers();++generation;++historyEpoch;syncPromise=null;syncing=false;
  ({slug,title,description,tags,content}=normalize(data));
  articleId=options.articleId??null;baseRevision=options.baseRevision??null;originalSlug=options.baseSlug||'';articleStatus=options.status||'';
  workspaceId=options.workspaceId||'';workspaceRevision=options.workspaceRevision||0;savedAt=options.savedAt||0;
  const current=signature(normalize(data));savedSignature=options.covered===false?null:current;
  manualBaseline=options.manualBaseline??current;
  syncState=workspaceRevision?'saved':options.covered===false?'idle':'idle';
  syncError='';msg='';errorMsg='';preview=false;historyOpen=false;versions=[];versionDetail=null;historyError='';historyLoading=false;versionLoading=false;
 }
 async function api(path,method='GET',data,keepalive=false){
  const r=await fetch(path,{method,cache:'no-store',...(method==='GET'?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(data),keepalive})});
  const d=await r.json().catch(()=>({error:'服务暂时返回异常内容。'}));
  return {r,d};
 }
 function resetPrivate(){
  ++loadEpoch;newBlank();articles=[];drafts=[];articlesReady=false;draftListError='';busy=false;
 }
 async function load(){
  const token=++loadEpoch;loadError='';draftListError='';
  if(!user)loading=true;
  try{
   const {r,d}=await api('/api/me');
   if(!alive||token!==loadEpoch)return;
   if(!r.ok)throw Error(d.error||'无法读取登录状态');
   const next=d.user??null;
   if(!next||next.role!=='admin'||identity!==next.id){
    // A true identity change invalidates all in-memory copies. Do not expose
    // a departing administrator's unsaved text to the next session.
    newBlank();articles=[];drafts=[];articlesReady=false;
    identity=next?.id??null;
   }
   user=next;loading=false;
   if(next?.role!=='admin')return;
   const uid=next.id,serial=autosaveSerial;
   const [posts,recovery]=await Promise.all([api('/api/admin/posts'),api('/api/admin/writing-drafts')]);
   if(!alive||token!==loadEpoch||uid!==user?.id)return;
   if(posts.r.ok){articles=Array.isArray(posts.d.articles)?posts.d.articles:[];articlesReady=true;
    if(!deepLinkDone){
     deepLinkDone=true;
     if(entrySlug){const a=articles.find(row=>row.slug===entrySlug);if(a){setEditor(a,{articleId:a.id,baseRevision:a.revision,baseSlug:a.slug,status:a.status,covered:true});await focusEditor();}else errorMsg='所选文章已不存在。';}
     else if(entryStatus){listFilter=entryStatus;await tick();document.getElementById('saved-articles')?.scrollIntoView({block:'start',behavior:'auto'});}
    }
   }
   else{articlesReady=false;loadError=posts.d.error||'暂时无法读取文章';}
   if(recovery.r.ok){
    const rows=Array.isArray(recovery.d.drafts)?recovery.d.drafts:[];
    const local=serial!==autosaveSerial?drafts.find(row=>row.id===workspaceId):null;
    const remote=local?rows.find(row=>row.id===local.id):null;
    drafts=local&&(!remote||remote.revision<local.revision)?[local,...rows.filter(row=>row.id!==local.id)]:rows;maxDrafts=recovery.d.max||30;
   }
   else draftListError=recovery.d.error||'恢复稿暂时无法读取。';
   if(posts.r.status===403||recovery.r.status===403){
    // Avoid treating an MFA-expired response as a confirmed administrator.
    const state=await api('/api/me');
    if(!alive||token!==loadEpoch)return;
    if(state.r.ok&&state.d.user?.role!=='admin'){resetPrivate();user=state.d.user??null;identity=user?.id??null;}
   }
  }catch{if(alive&&token===loadEpoch){loadError='暂时无法连接站长编辑器，请重试。';draftListError='恢复稿状态未能确认。';}}
  finally{if(alive&&token===loadEpoch)loading=false;}
 }
 function schedule(_signature){
  if(!alive||user?.role!=='admin'||busy||syncing||contentSignature===savedSignature||syncState==='conflict'||syncState==='blocked')return;
  clearTimeout(delayTimer);delayTimer=setTimeout(()=>{void flush();},850);
  if(!deadlineTimer)deadlineTimer=setTimeout(()=>{void flush();},4500);
  if(syncState!=='error')syncState='pending';
 }
 function snapshot(){return normalize({slug,title,description,tags,content});}
 function upsertDraft(s,d){
  const entry={id:workspaceId,revision:d.revision,base_article_id:articleId,base_article_revision:baseRevision,base_slug:originalSlug||null,slug:s.slug,title:s.title,content_length:s.content.length,updated_at:d.updated_at};
  ++autosaveSerial;drafts=[entry,...drafts.filter(x=>x.id!==entry.id)].slice(0,maxDrafts);
 }
 async function flush({keepalive=false,retry=false}={}){
  stopTimers();
  if(user?.role!=='admin')return false;
  if(syncPromise)return syncPromise;
  const s=snapshot(),sig=signature(s);
  if(sig===savedSignature)return true;
  if(!retry&&['blocked','conflict'].includes(syncState))return false;
  if(!workspaceId)workspaceId=idForDraft();
  const token=generation,uid=user.id,wid=workspaceId,expected=workspaceRevision;
  const payload={expectedUserId:uid,id:wid,expectedDraftRevision:expected,baseArticleId:articleId,baseArticleRevision:baseRevision,baseSlug:originalSlug||null,...s};
  // Browser keepalive requests have a ~64 KiB quota; never promise that a
  // larger, still-unsynced draft can be recovered after an abrupt tab close.
  if(keepalive&&new TextEncoder().encode(JSON.stringify(payload)).length>58000)return false;
  syncing=true;syncState='saving';syncError='';
  const job=(async()=>{
   try{
    const {r,d}=await api('/api/admin/writing-drafts','POST',payload,keepalive);
    if(!alive||token!==generation||uid!==user?.id||workspaceId!==wid)return false;
    if(!r.ok||d.ok!==true||!Number.isSafeInteger(d.revision)){
     syncError=d.error||'恢复稿未能完成同步。';
     syncState=d.reason==='workspace_conflict'?'conflict':(d.reason==='workspace_limit'||r.status===403||d.reason==='account_changed')?'blocked':'error';
     return false;
    }
    workspaceRevision=d.revision;savedSignature=sig;savedAt=d.updated_at;syncState='saved';upsertDraft(s,d);publishWritingChange('draft');return true;
   }catch{
    if(alive&&token===generation&&uid===user?.id){syncError='恢复稿未同步，当前文字仍在本页。请检查网络后重试。';syncState='error';}
    return false;
   }
  })();
  syncPromise=job;
  job.finally(()=>{
   if(token!==generation||workspaceId!==wid)return;
   syncing=false;syncPromise=null;
   if(alive&&user?.id===uid&&!busy&&syncState==='saved'&&signature(snapshot())!==savedSignature)schedule();
  });
  return job;
 }
 async function flushAll(retry=false){
  // Inputs are disabled by the caller while moving/saving. A previous
  // in-flight autosave may cover an earlier snapshot; save the final one too.
  if(syncPromise)await syncPromise;
  if(signature(snapshot())===savedSignature)return true;
  return !!await flush({retry});
 }
 async function beforeSwitch(action){
  if(busy||user?.role!=='admin')return;
  const uid=user.id,token=generation;
  busy=true;errorMsg='';
  try{
   const covered=await flushAll();
   if(!alive||token!==generation||uid!==user?.id)return;
   if(!covered&&signature(snapshot())!==savedSignature&&!confirm('当前文字尚未同步到恢复稿。现在切换将丢失未同步的改动，确定继续吗？'))return;
   await action();
  }finally{if(alive)busy=false;}
 }
 function beginNew(){return beforeSwitch(async()=>{newBlank();await focusEditor();});}
 function edit(a){
  return beforeSwitch(async()=>{
   const live=articles.find(x=>x.id===a.id);
   if(!live){errorMsg='文章已不存在，请刷新。';return;}
   setEditor(live,{articleId:live.id,baseRevision:live.revision,baseSlug:live.slug,status:live.status,covered:true});await focusEditor();
  });
 }
 async function focusEditor(){await tick();heading?.scrollIntoView({block:'start',behavior:'smooth'});}
 function recover(row){
  return beforeSwitch(async()=>{
   const uid=user.id,token=generation;
   try{
    const {r,d}=await api('/api/admin/writing-drafts?id='+encodeURIComponent(row.id));
    if(!alive||token!==generation||uid!==user?.id)return;
    if(!r.ok||!d.draft){errorMsg=d.error||'恢复稿已不存在。';return;}
    const draft=d.draft,a=articles.find(x=>x.id===draft.base_article_id);
    setEditor(draft,{articleId:draft.base_article_id,baseRevision:draft.base_article_revision,baseSlug:draft.base_slug||'',status:a?.status||'',workspaceId:draft.id,workspaceRevision:draft.revision,savedAt:draft.updated_at,covered:true,manualBaseline:a?signature(normalize(a)):signature(empty())});
    msg='已打开最近的服务器恢复稿。未修改或发布任何站内文章。';await focusEditor();
   }catch{if(alive&&token===generation)errorMsg='恢复稿读取失败，原文字仍保留。';}
  });
 }
 async function deleteRecovery(row){
  if(busy||!user||!confirm('确定删除这份恢复稿？这不会删除或修改任何已保存的文章。'))return;
  const token=generation,uid=user.id;
  busy=true;errorMsg='';
  try{
   // Never let an earlier request rewrite a just-deleted workspace.
   if(row.id===workspaceId&&syncPromise)await syncPromise;
   if(!alive||token!==generation||uid!==user?.id)return;
   const expected=row.revision;
   const {r,d}=await api('/api/admin/writing-drafts','DELETE',{expectedUserId:uid,id:row.id,expectedDraftRevision:expected});
   if(!alive||token!==generation||uid!==user?.id)return;
   if(!r.ok){errorMsg=d.error||'恢复稿版本已变化，未删除。';await load();return;}
   drafts=drafts.filter(x=>x.id!==row.id);
   if(row.id===workspaceId){workspaceId='';workspaceRevision=0;savedAt=0;savedSignature=signature(snapshot())===manualBaseline?manualBaseline:null;syncState='blocked';syncError='这份恢复稿已删除。本页文字仍在，可重新创建恢复副本。';}
   msg='恢复稿已删除。';publishWritingChange('draft');
  }catch{if(alive&&token===generation)errorMsg='未确认删除成功，请刷新恢复稿列表。';}
  finally{if(alive)busy=false;}
 }
 function forkRecovery(){
  if(busy||!user||syncing)return;
  if(!confirm('把本页当前文字另存为独立的恢复副本？不会覆盖另一设备的原恢复稿，也不会发布文章。'))return;
  workspaceId=idForDraft();workspaceRevision=0;savedSignature=null;savedAt=0;syncState='pending';syncError='';msg='';
  void flush({retry:true});
 }
 function asNewArticle(){
  if(busy||!articleId)return;
  if(!confirm('把当前文字复制为新文章？旧的已保存文章与恢复稿均保留。请为新稿填写不同的链接。'))return;
  const current=snapshot();
  return beforeSwitch(async()=>{setEditor({...current,slug:''},{articleId:null,baseRevision:null,baseSlug:'',status:'',covered:false,manualBaseline:signature(empty())});msg='已复制为独立新稿，请确认新标题和链接。';await focusEditor();});
 }
 async function save(status){
  if(!title.trim()||!content.trim()){errorMsg='标题和正文都要填。';return;}
  if(busy||user?.role!=='admin')return;
  if(status==='draft'&&articleStatus==='published'&&!confirm('转为草稿会暂时下架这篇公开文章，确定继续吗？'))return;
  if(baseOutdated){errorMsg='文章服务器版本已变化。先保留当前恢复稿，再打开最新版本或另存为新文章。';return;}
  busy=true;errorMsg='';msg='';const uid=user.id,token=generation;
  try{
   if(!await flushAll(true)){
    if(alive&&token===generation)errorMsg='恢复稿还未同步，暂缓保存或发布；请先重试备份或另存副本。';
    return;
   }
   if(!alive||token!==generation||uid!==user?.id)return;
   const s=snapshot(),oldId=workspaceId,oldVersion=workspaceRevision;
   const {r,d}=await api('/api/admin/posts','POST',{...s,expectedUserId:uid,status,originalSlug,...(articleId?{expectedArticleId:articleId,expectedRevision:baseRevision}:{})});
   if(!alive||token!==generation||uid!==user?.id)return;
   if(!r.ok||!d.ok){errorMsg=d.error||'未确认保存成功，恢复稿已保留。';if(r.status===409)await load();return;}
   // Confirmed server result is painted immediately, before cleanup/revalidation.
   // Never display a public success before the server commits the exact revision.
   ++loadEpoch;
   const previous=articles.find(a=>a.id===d.id);
   const entry={...previous,...s,id:d.id,slug:d.slug,title:s.title.trim(),status:d.status,revision:d.revision,created_at:previous?.created_at||new Date().toISOString()};
   articles=[entry,...articles.filter(a=>a.id!==entry.id)];
   setEditor(entry,{articleId:d.id,baseRevision:d.revision,baseSlug:d.slug,status:d.status,covered:true});
   const savedGeneration=generation;
   msg=(status==='draft'?'草稿已保存':'已发布：'+d.url)+' · 版本 '+d.revision;
   publishWritingChange('article');publishActivityChange();
   let retained=false;
   if(oldId&&oldVersion){
    try{const cleaned=await api('/api/admin/writing-drafts','DELETE',{expectedUserId:uid,id:oldId,expectedDraftRevision:oldVersion});retained=!cleaned.r.ok;}
    catch{retained=true;}
    if(!alive||savedGeneration!==generation||uid!==user?.id)return;
    if(!retained){drafts=drafts.filter(row=>row.id!==oldId||row.revision!==oldVersion);publishWritingChange('draft');}
    else msg+='；旧恢复稿仍保留，请核对。';
   }
   await load();
  }catch{if(alive&&uid===user?.id)errorMsg='未确认文章保存结果。恢复稿仍保留，请刷新文章列表核对。';}
  finally{if(alive)busy=false;}
 }
 async function del(a){
  if(busy||!user||!confirm('确定删除这篇文章？公开链接和该文章的版本历史将失效；独立恢复稿会保留。'))return;
  const uid=user.id,token=generation;
  busy=true;errorMsg='';
  try{
   if(articleId===a.id&&!await flushAll()&&signature(snapshot())!==savedSignature){errorMsg='当前文字尚未同步，暂缓删除，请先备份。';return}
   const {r,d}=await api('/api/admin/posts','DELETE',{expectedUserId:uid,slug:a.slug,expectedArticleId:a.id,expectedRevision:a.revision});
   if(!alive||token!==generation||uid!==user?.id)return;
   if(!r.ok){errorMsg=d.error||'删除失败，当前文字仍保留。';await load();return;}
   ++loadEpoch;articles=articles.filter(row=>row.id!==a.id);if(articleId===a.id)newBlank();
   msg='文章已删除，独立恢复稿仍保留。';publishWritingChange('article');publishActivityChange();await load();
  }catch{if(alive&&uid===user?.id)errorMsg='未确认删除结果，请刷新核对。';}
  finally{if(alive)busy=false;}
 }
 async function showHistory(){
  if(!articleId||busy)return;
  historyOpen=!historyOpen;versionLoading=false;if(!historyOpen){++historyEpoch;return;}
  const token=++historyEpoch,id=articleId,uid=user.id;
  historyLoading=true;historyError='';versions=[];versionDetail=null;
  try{
   const {r,d}=await api('/api/admin/article-versions?articleId='+id);
   if(!alive||token!==historyEpoch||id!==articleId||uid!==user?.id)return;
   if(!r.ok)throw Error(d.error||'不能读取历史版本');
   versions=d.versions||[];
  }catch(e){if(alive&&token===historyEpoch)historyError=e.message||'历史读取失败。';}
  finally{if(alive&&token===historyEpoch)historyLoading=false;}
 }
 async function seeVersion(revision){
  const token=++historyEpoch,id=articleId,uid=user.id;
  versionLoading=true;historyError='';versionDetail=null;
  try{
   const {r,d}=await api('/api/admin/article-versions?articleId='+id+'&revision='+revision);
   if(!alive||token!==historyEpoch||id!==articleId||uid!==user?.id)return;
   if(!r.ok)throw Error(d.error||'无法读取历史版本');
   versionDetail=d.version;
  }catch(e){if(alive&&token===historyEpoch)historyError=e.message||'版本读取失败。';}
  finally{if(alive&&token===historyEpoch)versionLoading=false;}
 }
 function restoreVersion(){
  if(!versionDetail||busy)return;
  if(!confirm('将版本 '+versionDetail.revision+' 复制到编辑器？当前编辑的恢复稿会尽力保留；站内文章保持不变，只有你之后手动保存或发布才会产生新版本。'))return;
  const v=versionDetail,id=articleId,revision=baseRevision,link=originalSlug,status=articleStatus,baseline=manualBaseline;
  return beforeSwitch(async()=>{setEditor({...v,slug:link},{articleId:id,baseRevision:revision,baseSlug:link,status,covered:false,manualBaseline:baseline});msg='已在编辑器恢复版本 '+v.revision+' 的文字。请检查后手动保存或发布。';await focusEditor();});
 }
 onMount(()=>{
  alive=true;const params=new URLSearchParams(location.search);const wanted=params.get('status');entryStatus=['all','published','draft'].includes(wanted)?wanted:'';entrySlug=params.get('edit')||'';void load();
  const auth=e=>{
   const next=e.detail?.user??null;
   if(!next||next.role!=='admin'||next.id!==identity){resetPrivate();user=next;identity=next?.id??null;}
   if(next?.role==='admin')void load();else loading=false;
  };
  const visible=()=>{if(document.hidden){void flush({keepalive:true});}else if(!busy){void load();}};
  const unload=e=>{if(user?.role==='admin'&&signature(snapshot())!==savedSignature){e.preventDefault();e.returnValue='';}};
  const hide=()=>{void flush({keepalive:true});};
  // Swup link navigation does not necessarily trigger beforeunload. Confirm
  // only if the current textarea contains unsynchronized text; a successful
  // autosave needs no prompt. Browser back/power loss still cannot guarantee
  // transmission of text that has never reached the server.
  const leaving=e=>{
   if(user?.role!=='admin'||signature(snapshot())===savedSignature)return;
   const a=e.target instanceof Element?e.target.closest('a[href]'):null;
   if(!a||a.target==='_blank'||a.hasAttribute('download')||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.getAttribute('href')?.startsWith('#'))return;
   if(!confirm('当前文字尚未同步，离开后可能丢失最近的改动。确认离开？')){e.preventDefault();e.stopImmediatePropagation();return;}
   void flush({keepalive:true});
  };
  let refreshTimer;
  const external=remote=>{if(!remote||document.hidden||user?.role!=='admin')return;clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{if(!busy)void load()},150);};
  const unArticle=listenWritingChange('article',external),unDraft=listenWritingChange('draft',external);
  window.addEventListener('oregairu:auth',auth);document.addEventListener('visibilitychange',visible);window.addEventListener('beforeunload',unload);window.addEventListener('pagehide',hide);document.addEventListener('click',leaving,true);
  return()=>{clearTimeout(refreshTimer);unArticle();unDraft();if(alive)void flush({keepalive:true});alive=false;++loadEpoch;++generation;++historyEpoch;stopTimers();window.removeEventListener('oregairu:auth',auth);document.removeEventListener('visibilitychange',visible);window.removeEventListener('beforeunload',unload);window.removeEventListener('pagehide',hide);document.removeEventListener('click',leaving,true);};
 });
</script>

{#if loading}<section class="card-base p-8 text-center">正在核对登录状态…</section>
{:else if loadError&&!user}<section class="card-base p-8 text-center"><p role="alert">{loadError}</p><button class="primary mt-4" on:click={load}>重试</button></section>
{:else if !user||user.role!=='admin'}
<section class="card-base p-10 text-center" style="border-radius:var(--radius-large)">
 <p class="text-4xl mb-3">❄</p>
 <h1 class="text-xl font-bold">站长专用入口</h1>
 <p class="opacity-60 mt-2">{user?(user.adminMfaRequired?'请先完成管理员二次验证。':'当前账号没有站长权限。请在导航栏退出后换用授权邮箱。'):'请使用本站已获站长权限的账号登录。正式站与体验服账号相互独立；新注册账号须经服务端授权后才能进入后台。'}</p>
 {#if user?.adminMfaRequired}<div class="gate-actions"><a class="primary" href="/me/security/">完成站长二次验证</a></div>{/if}
 {#if !user}<div class="gate-actions"><button class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录站长账号</button><button class="ghost" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login',{detail:{mode:'register'}}))}>首次注册</button></div>{/if}
 <a href="/" style="display:inline-block;margin-top:1rem;font-weight:700;color:var(--primary)">← 回首页</a>
</section>
{:else}
<section class="card-base p-5 md:p-8 editor-shell" style="border-radius:var(--radius-large)">
 <header class="flex items-center justify-between flex-wrap gap-3">
  <h1 class="text-2xl md:text-3xl font-bold" bind:this={heading}>✎ 在线编辑器</h1>
  <div class="flex flex-wrap gap-2"><a class="ghost" href="/me/security/">账号安全</a><a class="ghost" href="/admin/panel/">❄ 站长后台</a></div>
 </header>
 <p class="opacity-60 mt-1 mb-4">当前：{user.email} · 管理员</p>
 <aside class="writing-status" aria-label="写作与恢复状态">
  <div><strong>{articleId?'编辑文章 · 版本 '+baseRevision:'独立新稿'}</strong><span>{articleStatus==='published'?'已发布文章保持现状，直到你手动保存或发布。':'恢复稿不会变成公开文章。'}</span></div>
  <div class="sync-side" aria-live="polite">
   {#if syncing}<span>正在备份…</span>
   {:else if dirty}<span class="sync-warning">{syncState==='conflict'?'恢复稿版本冲突':syncState==='error'||syncState==='blocked'?'尚未同步':'等待自动保存…'}</span>
   {:else if workspaceRevision}<span>✓ 恢复稿已同步 · {displayTime(savedAt)}</span>
   {:else}<span>✓ 当前文字无待同步改动</span>{/if}
   {#if dirty&&!syncing&&syncState!=='conflict'}<button class="ghost small" disabled={busy} on:click={()=>flush({retry:true})}>立即备份</button>{/if}
  </div>
 </aside>
 {#if syncError}<div class="notice danger-note" role="alert"><p>{syncError}</p>{#if syncState==='conflict'||syncState==='blocked'}<button class="ghost small" disabled={busy||syncing} on:click={forkRecovery}>另存独立恢复副本</button>{/if}</div>{/if}
 {#if baseOutdated}<div class="notice danger-note" role="alert"><p>服务器上的文章版本已变化，不能直接覆盖。可保留当前文字后打开最新版本，或复制为新稿。</p><div>{#if currentArticle}<button class="ghost small" disabled={busy} on:click={()=>edit(currentArticle)}>打开最新版本（{currentArticle.revision}）</button>{/if}<button class="ghost small" disabled={busy} on:click={asNewArticle}>复制为新文章</button></div></div>{/if}
 <div class="grid gap-3">
  <input class="field big" bind:value={title} maxlength="200" aria-label="文章标题" placeholder="文章标题 *" disabled={busy}>
  <div class="grid md:grid-cols-2 gap-3">
   <input class="field" bind:value={slug} maxlength="120" aria-label="文章链接 slug" readonly={!!originalSlug} placeholder="slug（可选，英文/拼音）" disabled={busy}>
   <input class="field" bind:value={tags} maxlength="500" aria-label="标签" placeholder="标签，逗号分隔" disabled={busy}>
  </div>
  <input class="field" bind:value={description} maxlength="500" aria-label="文章简介" placeholder="简介（一句话概括）" disabled={busy}>
  <textarea class="field mono" bind:value={content} maxlength="100000" aria-label="Markdown 正文" disabled={busy} placeholder={"正文…\n\n## 小标题\n段落之间空一行"}></textarea>
  <p class="format-help">支持 Markdown 标题、加粗、列表、引用、表格、代码和安全链接。图片仅嵌入本站静态图片；原始 HTML 不执行。预览与读者正文使用同一渲染器。</p>
  <div class="flex flex-wrap gap-2 items-center">
   <button class="primary" disabled={busy||baseOutdated} on:click={()=>save('published')}>{busy?'处理中…':articleStatus==='published'?'更新已发布文章':'发布文章'}</button>
   <button class="ghost" disabled={busy||baseOutdated} on:click={()=>save('draft')}>{articleStatus==='published'?'转为草稿（下架）':'存草稿'}</button>
   <button class="ghost" aria-pressed={preview} on:click={()=>preview=!preview}>{preview?'收起预览':'预览'}</button>
   <button class="ghost" disabled={busy} on:click={beginNew}>新建一篇</button>
   {#if articleStatus==='published'&&originalSlug}<a class="ghost" href={'/articles/?slug='+encodeURIComponent(originalSlug)} target="_blank" rel="noopener">查看已发布文章 ↗</a>{/if}
   {#if articleId}<button class="ghost" aria-expanded={historyOpen} disabled={busy} on:click={showHistory}>{historyOpen?'收起版本历史':'版本历史'}</button>{/if}
   <span class="text-xs opacity-60 ml-auto">{content.length} 字{articleDirty?' · 未手动保存':''}</span>
  </div>
  {#if msg}<p class="msg" role="status">{msg}</p>{/if}
  {#if errorMsg}<p class="error-msg" role="alert">{errorMsg}</p>{/if}
  {#if preview}
   <article class="preview">
    <header><span>读者视图预览 · 尚未公开</span><h2>{title.trim()||'（无标题）'}</h2>{#if description}<p class="opacity-70">{description}</p>{/if}<div class="preview-tags">{#each String(tags||'').split(',').map(t=>t.trim()).filter(Boolean) as tag}<span>{tag}</span>{/each}</div></header>
    <OnlineArticleBody {content}/>
   </article>
  {/if}
  {#if historyOpen}
   <section class="history" aria-label="文章版本历史">
    <div class="section-head"><strong>版本历史</strong><span>最近 50 个内容变化的手动保存版本；恢复稿不计入历史。</span></div>
    {#if historyLoading}<p role="status" class="muted">正在读取历史版本…</p>
    {:else if !versions.length}<p class="muted">暂无版本。</p>{/if}
    {#each versions as v (v.revision)}
     <button class="version-row" type="button" disabled={versionLoading||busy} on:click={()=>seeVersion(v.revision)}><span><b>版本 {v.revision} · {v.title||'（无标题）'}</b><small>{displayTime(v.saved_at)} · {v.source==='baseline'?'首次历史基线':v.source==='created'?'首次保存':'手动保存'} · {v.status==='published'?'发布':'草稿'}</small></span><span>查看 ↗</span></button>
    {/each}
    {#if versionLoading}<p role="status" class="muted">正在读取该版本…</p>{/if}
    {#if historyError}<p class="error-msg" role="alert">{historyError}</p>{/if}
    {#if versionDetail}<div class="version-detail"><strong>版本 {versionDetail.revision}：{versionDetail.title||'（无标题）'}</strong><p class="muted">{versionDetail.description||'无简介'} · {displayTime(versionDetail.saved_at)}</p><pre>{versionDetail.content}</pre><button class="primary" disabled={busy} on:click={restoreVersion}>将此版本复制到编辑器…</button><p class="format-help">恢复只加载文字，不改变文章的公开状态；须再次手动保存或发布。</p></div>{/if}
   </section>
  {/if}
 </div>
 <section class="recovery-list" aria-label="服务器恢复稿">
  <div class="section-head"><div><p class="kicker">RECOVERY / 私有恢复稿</p><h2 class="font-bold text-lg">最近编辑备份 <span class="text-sm font-normal opacity-60">{drafts.length}/{maxDrafts}</span></h2></div><button class="ghost small" on:click={load} disabled={busy}>刷新</button></div>
  <p class="format-help">仅当前站长账号可读取。输入暂停后约一秒自动备份到服务器，不会发布、不会覆盖其他设备的版本。意外关闭后可从这里恢复已同步的文字；网络中断、尚未同步的改动无法保证找回。本站不会在设备本地持久保存未公开正文。</p>
  {#if draftListError}<p class="error-msg" role="alert">{draftListError}</p>{/if}
  {#each drafts as a (a.id)}
   <div class="row recovery-row"><span class="min-w-0"><b class="truncate block">{a.title||'（未命名恢复稿）'}</b><small>{a.base_slug?'文章 '+a.base_slug+' · 基线 v'+a.base_article_revision:'独立新稿'} · {displayTime(a.updated_at)} · {a.content_length||0} 字</small></span><span class="row-actions">{#if a.id===workspaceId}<span class="badge">正在编辑</span>{/if}<button class="ghost small" disabled={busy} on:click={()=>recover(a)}>恢复</button><button class="ghost small danger" disabled={busy} on:click={()=>deleteRecovery(a)}>删除备份</button></span></div>
  {/each}
  {#if !drafts.length&&!draftListError}<p class="muted">还没有自动保存的恢复稿。开始写作后会出现在这里。</p>{/if}
 </section>
 <section aria-label="已保存文章" id="saved-articles" style="scroll-margin-top:6rem">
  <div class="section-head mt-8 mb-3"><h2 class="font-bold text-lg">已发布 / 草稿 <span class="text-sm font-normal opacity-60">{visibleArticles.length} 篇</span></h2><a class="ghost small" href="/admin/panel/">← 站长后台</a></div>
  <div class="flex flex-wrap gap-2 mb-3" aria-label="筛选文章状态">{#each [['all','全部'],['published','已发布'],['draft','草稿']] as [key,label]}<button type="button" class={listFilter===key?'primary':'ghost'} aria-pressed={listFilter===key} on:click={()=>listFilter=key}>{label}</button>{/each}</div>
  {#each visibleArticles as a (a.id)}
   <div class="row">
    <span class="min-w-0"><b class="truncate block">{a.title}</b><small>{a.slug} · v{a.revision}</small></span>
    <span class="row-actions"><span class="badge" class:draft={a.status!=='published'}>{a.status==='published'?'已发布':'草稿'}</span><button class="ghost small" disabled={busy} on:click={()=>edit(a)}>编辑</button><button class="ghost small danger" disabled={busy} on:click={()=>del(a)}>删除</button></span>
   </div>
  {/each}
  {#if loadError}<p class="error-msg" role="alert">{loadError} <button class="ghost small" on:click={load}>重试</button></p>{:else if !visibleArticles.length}<p class="opacity-50 py-4 text-center">{listFilter==='draft'?'还没有草稿':listFilter==='published'?'还没有已发布文章':'还没有在线文章，写第一篇吧'}</p>{/if}
 </section>
</section>
{/if}
<style>
 .editor-shell{min-width:0}
 .gate-actions{display:flex;justify-content:center;gap:.6rem;flex-wrap:wrap;margin-top:1rem}
 .field{padding:.75rem .95rem;border-radius:var(--r-sm);background:var(--btn-regular-bg);outline:2px solid transparent;transition:.15s;width:100%;min-width:0}.field:focus{outline-color:var(--accent-ink)}.field:disabled{opacity:.78}
 .field.big{font-size:1.15rem;font-weight:800}
 .field.mono{min-height:46vh;font-family:ui-monospace,monospace;line-height:1.8;resize:vertical}
 .primary{padding:.65rem 1.4rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:.15s}
 .primary:hover:not(:disabled){filter:brightness(1.08)} .primary:active{transform:scale(.97)}
 .ghost{padding:.65rem 1.1rem;border-radius:var(--r-sm);font-weight:700;background:var(--btn-regular-bg);transition:.15s}.ghost:hover:not(:disabled){color:var(--accent-ink)}
 .ghost.small{padding:.35rem .8rem;font-size:.85rem}.ghost.danger:hover:not(:disabled){color:var(--c-pink-dark)}button:disabled{opacity:.6;cursor:not-allowed}
 .msg,.error-msg{font-size:.85rem;line-height:1.6;overflow-wrap:anywhere;padding:.55rem .7rem;border-radius:.45rem;background:var(--btn-regular-bg);color:var(--accent-ink)}
 .error-msg,.danger-note{border:1px solid color-mix(in oklab,#c86d75 65%,var(--line-divider));color:var(--text-90)}
 .preview{padding:clamp(.85rem,3vw,1.5rem);border-radius:var(--r-lg);border:1px dashed var(--line-divider);line-height:1.9;min-width:0;max-width:min(100%,72ch);margin:auto;width:100%}
 .preview header{padding-bottom:.7rem;border-bottom:1px solid var(--line-divider);margin-bottom:1rem}.preview header>span,.preview-tags span{color:var(--accent-ink);font-size:.7rem;font-weight:750}.preview header h2{font-size:clamp(1.6rem,3vw,2.35rem);font-weight:850;line-height:1.3;margin:.4rem 0}.preview-tags{display:flex;flex-wrap:wrap;gap:.3rem}.preview-tags span{padding:.15rem .4rem;background:var(--btn-regular-bg);border-radius:.3rem}
 .row{display:flex;justify-content:space-between;align-items:center;gap:.75rem;padding:.8rem .4rem;border-bottom:1px solid var(--line-divider);min-width:0}.row small{font-size:.73rem;color:var(--text-75);overflow-wrap:anywhere}.row-actions{display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;flex:none}
 .badge{font-size:.7rem;font-weight:800;padding:.2rem .6rem;border-radius:9999px;color:var(--action-fg);background:var(--action-bg);white-space:nowrap}.badge.draft{background:var(--btn-regular-bg);color:var(--text-90)}
 .writing-status,.section-head{display:flex;align-items:center;justify-content:space-between;gap:.65rem;flex-wrap:wrap;min-width:0}
 .writing-status{margin-bottom:.75rem;padding:.72rem .85rem;border:1px solid var(--line-divider);border-radius:.6rem;background:color-mix(in oklab,var(--primary) 4%,var(--card-bg))}
 .writing-status>div:first-child{display:grid;gap:.12rem;min-width:0}.writing-status strong{font-size:.82rem}.writing-status span{font-size:.72rem;color:var(--text-75);line-height:1.55}.sync-side{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}.sync-side .sync-warning{color:var(--accent-ink);font-weight:750}
 .notice{padding:.65rem .8rem;border-radius:.5rem;margin:.65rem 0;line-height:1.55;font-size:.82rem}.notice p{margin-bottom:.35rem}.notice div{display:flex;gap:.35rem;flex-wrap:wrap}
 .format-help,.muted{font-size:.76rem;color:var(--text-75);line-height:1.65}.muted{padding:.6rem 0}
 .recovery-list{margin-top:1.35rem;padding:.85rem 0 .2rem;border-top:1px solid var(--line-divider)}
 .kicker{font-size:.65rem;letter-spacing:.12em;color:var(--accent-ink);font-weight:800}.section-head>span{font-size:.72rem;color:var(--text-75)}
 .history{border:1px solid var(--line-divider);border-radius:.65rem;padding:.85rem;min-width:0}.version-row{display:flex;align-items:center;justify-content:space-between;gap:.55rem;width:100%;text-align:left;border-bottom:1px solid var(--line-divider);padding:.75rem .2rem;font-size:.85rem}.version-row span:first-child{min-width:0}.version-row b{display:block;overflow-wrap:anywhere}.version-row small{display:block;color:var(--text-75);font-size:.72rem}.version-row span:last-child{flex:none;color:var(--accent-ink)}
 .version-detail{padding:.8rem .65rem;margin-top:.6rem;background:var(--btn-regular-bg);border-radius:.5rem;min-width:0}.version-detail pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:18rem;overflow:auto;font-size:.86rem;line-height:1.6;padding:.65rem;background:var(--card-bg);border-radius:.35rem;margin:.5rem 0}
 @media(max-width:640px){.row{align-items:start;flex-direction:column;gap:.4rem}.row>span:first-child{width:100%}.row-actions{width:100%}.writing-status{align-items:stretch}.sync-side{justify-content:space-between;flex:1 1 100%}.preview{font-size:.95rem}.field.mono{min-height:38vh}}
</style>
