<script>
 import {onMount} from 'svelte';
 import {publishActivityChange} from '../scripts/shared-read';
 import MemberAvatar from './MemberAvatar.svelte';
 export let heroImage='';
 const reasonOptions=[['spam','垃圾广告 / 刷屏'],['abuse','攻击或不友善言论'],['privacy','泄露个人隐私'],['spoiler','恶意剧透'],['other','其他']];
 const reasonLabels=Object.fromEntries(reasonOptions);
 let entries=[], viewer=null, view='public', page=1, hasMore=false, loading=true, failed='', feedback='', busy=false, epoch=0;
 let identityEpoch=0;
 let content='', replyId=null, replyText='', reportId=null, reportReason='spam', threads={};
 const openAuth=(mode='password')=>window.dispatchEvent(new CustomEvent('oregairu:open-login',{detail:{mode}}));
 const fmt=t=>{const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));return isNaN(d)?String(t||''):d.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})};
 const statusLabel={visible:'公开',hidden:'已隐藏',deleted:'已删除'};
 async function getData(query=''){
  const r=await fetch('/api/guestbook'+query,{cache:'no-store'});
  const d=await r.json();if(!r.ok)throw new Error(d.error||'读取失败');return d;
 }
 async function load(preserve=false){
  const token=++epoch;loading=!preserve;failed='';
  try{
   const d=await getData('?view='+view+'&page='+page);
   if(token!==epoch)return;
   if(viewer?.id!==d.viewer?.id){++identityEpoch;busy=false;content='';replyText='';replyId=null;reportId=null;threads={};}entries=d.entries||[];viewer=d.viewer;hasMore=!!d.hasMore;
  }catch(e){if(token===epoch){if(!preserve){entries=[];hasMore=false;}failed=e.message||'暂时无法读取留言'}}
  finally{if(token===epoch)loading=false}
 }
 function choose(next,keepFeedback=false){
  view=next;page=1;entries=[];threads={};replyId=null;replyText='';reportId=null;
  if(!keepFeedback)feedback='';
  const url=new URL(window.location.href);if(next==='public')url.searchParams.delete('view');else url.searchParams.set('view',next);
  history.replaceState(history.state,'',url);load();
 }
 function move(n){if(loading||busy||n<1)return;page=n;threads={};replyId=null;reportId=null;load()}
 async function loadThread(id,p=1){
  const token=epoch,stamp=Symbol();threads={...threads,[id]:{...threads[id],page:p,loading:true,error:'',stamp}};
  try{
   const d=await getData('?thread='+id+'&page='+p);if(epoch!==token||threads[id]?.stamp!==stamp)return;
   threads={...threads,[id]:{items:d.entries||[],page:p,hasMore:d.hasMore,loading:false,error:'',stamp}};
  }catch(e){if(epoch===token&&threads[id]?.stamp===stamp)threads={...threads,[id]:{items:[],page:p,loading:false,error:e.message||'无法读取回复',stamp}}}
 }
 function toggleThread(entry){
  if(threads[entry.id]){const next={...threads};delete next[entry.id];threads=next;if(replyId===entry.id){replyId=null;replyText=''}}
  else loadThread(entry.id);
 }
 function startReply(entry){if(!viewer){openAuth();return}replyId=entry.id;replyText='';if(!threads[entry.id])loadThread(entry.id)}
 function startReport(entry){if(!viewer){openAuth();return}reportId=entry.id;reportReason='spam';feedback=''}
 async function write(action, payload,success,refreshThread=null){
  if(busy)return false;
  if(!viewer){openAuth();return false}
  const uid=viewer.id, generation=identityEpoch;const before=entries,oldThreads=threads;
  const patch=list=>action==='delete'?list.filter(e=>e.id!==payload.id):list.map(e=>e.id===payload.id&&action==='like'?{...e,liked:payload.value,likes:Math.max(0,e.likes+(payload.value?1:-1))}:e);
  if(action==='like'||action==='delete'){entries=patch(entries);threads=Object.fromEntries(Object.entries(threads).map(([id,t])=>[id,{...t,items:patch(t.items||[])}]));}
  busy=true;feedback='';
  try{
   const r=await fetch('/api/guestbook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,...payload,userId:uid})});
   const d=await r.json();
   if(generation!==identityEpoch||uid!==viewer?.id)return false;
   if(!r.ok){entries=before;threads=oldThreads;feedback=d.error||'操作失败，稍后再试';if(r.status===401||r.status===409)void load(true);return false}
   feedback=success;publishActivityChange();
   await load(true);
   if(refreshThread&&view==='public'&&entries.some(e=>e.id===refreshThread))await loadThread(refreshThread,threads[refreshThread]?.page||1);
   return generation===identityEpoch&&uid===viewer?.id;
  }catch{if(generation===identityEpoch){entries=before;threads=oldThreads;feedback='网络异常，操作未确认，正在核对；请检查后再操作。';void load(true);}return false}
  finally{if(generation===identityEpoch)busy=false}
 }
 async function publish(){
  if(!content.trim())return;
  if(await write('create',{content},'留言已放入部室笔记簿。')){
   content='';if(view!=='public'||page!==1)choose('public',true);
  }
 }
 async function reply(parent){
  if(!replyText.trim())return;
  if(await write('create',{content:replyText,parent_id:parent},'回复已发表。',parent)){replyText='';replyId=null}
 }
 function like(e){return write('like',{id:e.id,value:!e.liked},e.liked?'已取消点赞。':'已点赞。',e.parent_id)}
 async function report(e){
  if(await write('report',{id:e.id,reason:reportReason},'已提交举报，站长将会处理。',e.parent_id))reportId=null;
 }
 async function remove(e){
  if(!confirm(e.parent_id?'删除这条回复？':'删除这条留言？其回复也将不再公开显示。'))return;
  await write('delete',{id:e.id},'已删除。',e.parent_id)
 }
 function moderate(e,action,value){
  const labels={hide:'已隐藏留言。',restore:'已恢复留言。',pin:value?'已置顶。':'已取消置顶。',feature:value?'已设为精选。':'已取消精选。',resolve:'已处理举报。'};
  return write(action,{id:e.id,...(typeof value==='boolean'?{value}:{})},labels[action],e.parent_id)
 }
 onMount(()=>{
  let destroyed=false;
  const initial=async()=>{
   const token=++epoch;
   try{
    const d=await getData();if(destroyed||token!==epoch)return;
    viewer=d.viewer;entries=d.entries||[];hasMore=!!d.hasMore;loading=false;
    const requested=new URL(window.location.href).searchParams.get('view');
    if(requested==='mine'&&viewer||['reports','moderation'].includes(requested)&&viewer?.admin)choose(requested);
   }catch(e){if(!destroyed&&token===epoch){failed=e.message||'暂时无法读取留言';loading=false}}
  };
  const auth=e=>{++identityEpoch;busy=false;if(!viewer||viewer.id===undefined||viewer.id!==e.detail?.user?.id){content='';replyText='';}++epoch;viewer=null;entries=[];threads={};replyId=null;reportId=null;view='public';page=1;loading=true;failed='';initial()};
  const profile=async()=>{if(destroyed||busy)return;const expanded=Object.entries(threads).map(([id,thread])=>[Number(id),thread.page||1]);await load(true);if(destroyed)return;for(const [id,p] of expanded){if(threads[id]&&entries.some(e=>e.id===id))void loadThread(id,p);}};
  const activity=()=>{if(!busy&&!document.hidden)void profile()};
  document.addEventListener('visibilitychange',activity);window.addEventListener('oregairu:activity-changed',activity);
  window.addEventListener('oregairu:auth',auth);window.addEventListener('oregairu:profile',profile);initial();return()=>{destroyed=true;++epoch;++identityEpoch;document.removeEventListener('visibilitychange',activity);window.removeEventListener('oregairu:activity-changed',activity);window.removeEventListener('oregairu:auth',auth);window.removeEventListener('oregairu:profile',profile)}
 })
</script>

<div class="gb">
 <a class="crumb" href="/club/">← 返回奉仕部</a>
 <header class="hero" style={heroImage?'--cover-image:url("'+heroImage+'")':''}>
  <div class="hero-copy">
   <span class="eyebrow">AFTER SCHOOL / PUBLIC NOTEBOOK</span>
   <h1>部室留言簿<span>。</span></h1>
   <p>放学后，留一点心里话在这里。</p>
   <div class="hero-links">
    <a href="#notebook" data-no-swup>翻阅留言 ↓</a>
    <a class="soft" href="/commissions/">想悄悄给站长写信？ ↗</a>
   </div>
  </div>
  <div class="stamp" aria-hidden="true"><em>奉仕部</em><span>OPEN<br>NOTEBOOK</span></div>
 </header>
 <section id="notebook" class="notebook" aria-label="公开留言簿">
  <header class="notebook-head">
   <div><span class="eyebrow">01 / CLUB NOTES</span><h2>大家留下的文字</h2><p>读后感、讨论或只是一句问候，都欢迎。</p></div>
   <span class="public-tag"><span aria-hidden="true">◉</span> 所有人可见</span>
  </header>
  <div class="compose">
   {#if viewer}
    <form on:submit|preventDefault={publish}>
     <label for="gb-compose">在笔记簿里写下一页</label>
     <textarea id="gb-compose" rows="4" maxlength="1200" bind:value={content} placeholder="今天想聊聊什么？" on:keydown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();publish()}}}></textarea>
     <div class="compose-footer"><span>公开 · 请勿留下联系方式、密码或私人信息。 <strong>{content.length}/1200</strong></span><button class="primary" type="submit" disabled={busy||!content.trim()}>写入留言簿 ↗</button></div>
    </form>
   {:else if !loading}
    <div class="guest-intro"><div><h3>这页也属于你。</h3><p>登录后可留言、回复、点赞、举报。含隐私的求助请使用委托箱。</p></div><div class="guest-buttons"><button class="primary" on:click={()=>openAuth()}>登录</button><button class="chip" on:click={()=>openAuth('register')}>注册</button></div></div>
   {:else}<p class="muted">正在打开笔记簿…</p>{/if}
  </div>
  <div class="board-head">
   <div class="tabs" aria-label="留言筛选">
    <button class:chosen={view==='public'} aria-pressed={view==='public'} on:click={()=>choose('public')}>全部留言</button>
    {#if viewer}<button class:chosen={view==='mine'} aria-pressed={view==='mine'} on:click={()=>choose('mine')}>我的留言</button>{/if}
    {#if viewer?.admin}
     <button class:chosen={view==='moderation'} aria-pressed={view==='moderation'} on:click={()=>choose('moderation')}>站长管理</button>
     <button class:chosen={view==='reports'} aria-pressed={view==='reports'} on:click={()=>choose('reports')}>待处理举报</button>
    {/if}
   </div>
   <span class="page-label">{view==='public'?'置顶优先 · 最新在前':view==='mine'?'仅你可查看的个人记录':'管理员视图'}</span>
  </div>
  {#if feedback}<p class="feedback" aria-live="polite">{feedback}</p>{/if}
  {#if failed}<div class="blank"><p>{failed}</p><button class="chip" on:click={load}>重试</button></div>
  {:else if loading}<p class="blank" role="status">正在翻阅留言…</p>
  {:else if entries.length===0}<div class="blank"><span class="blank-icon" aria-hidden="true">✎</span><h3>{view==='reports'?'暂时没有待处理举报':view==='mine'?'还没有写下留言':'笔记簿等待被写满。'}</h3><p>{view==='public'?'不必写得完美，留下第一句就好。':'新的内容会出现在这里。'}</p></div>
  {:else}
   <div class="notes">
    {#each entries as e (e.id)}
     <article class="note" class:featured={e.featured} id={'gb-entry-'+e.id}>
      <div class="note-id" aria-hidden="true"><span>NOTE</span><b>{String(e.id).padStart(3,'0')}</b></div>
      <div class="note-main">
       <div class="note-meta"><MemberAvatar avatarUrl={e.avatarUrl} nickname={e.nickname} size="1.85rem"/><strong>{e.nickname}</strong><time datetime={e.created_at}>{fmt(e.created_at)}</time>
        {#if e.pinned}<span class="badge">置顶</span>{/if}{#if e.featured}<span class="badge special">精选</span>{/if}
        {#if e.status&&view!=='public'}<span class="badge">{statusLabel[e.status]||e.status}</span>{/if}
        {#if e.parent_id}<span class="badge">回复 #{e.parent_id}</span>{/if}
       </div>
       <p class="body">{e.content||'（原留言已删除）'}</p>
       {#if e.reportReasons?.length}<p class="report-info">待处理 {e.reports} 条 · {e.reportReasons.map(r=>(reasonLabels[r.reason]||r.reason)+' × '+r.count).join(' · ')}</p>{/if}
       <div class="note-actions">
        {#if view==='public'}
         <button class:active={e.liked} aria-pressed={e.liked} disabled={busy} on:click={()=>viewer?like(e):openAuth()}>{e.liked?'♥ 已赞':'♡ 点赞'} <span>{e.likes}</span></button>
         <button disabled={busy} on:click={()=>toggleThread(e)} aria-expanded={!!threads[e.id]}>{threads[e.id]?'收起回复':'查看回复'} <span>{e.replies}</span></button>
         <button disabled={busy} on:click={()=>startReply(e)}>回复</button>
         {#if !e.owns}<button class="muted" disabled={busy||e.reported} on:click={()=>startReport(e)}>{e.reported?'已举报':'举报'}</button>{/if}
        {/if}
        {#if viewer&&e.owns&&e.status!=='deleted'}<button disabled={busy} class="quiet-danger" on:click={()=>remove(e)}>删除我的留言</button>{/if}
        {#if viewer?.admin}
         {#if e.status==='visible'||view==='public'}
          <button disabled={busy} on:click={()=>moderate(e,'hide')}>隐藏</button>
          {#if !e.parent_id}<button disabled={busy} on:click={()=>moderate(e,'pin',!e.pinned)}>{e.pinned?'取消置顶':'置顶'}</button><button disabled={busy} on:click={()=>moderate(e,'feature',!e.featured)}>{e.featured?'取消精选':'精选'}</button>{/if}
         {:else if e.status==='hidden'}<button disabled={busy} on:click={()=>moderate(e,'restore')}>恢复公开</button>{/if}
         {#if e.reports>0}<button disabled={busy} on:click={()=>moderate(e,'resolve')}>处理举报 ({e.reports})</button>{/if}
        {/if}
       </div>
       {#if reportId===e.id}
        <form class="report-form" on:submit|preventDefault={()=>report(e)}>
         <label for={'gb-report-'+e.id}>举报原因</label><select id={'gb-report-'+e.id} bind:value={reportReason}>{#each reasonOptions as reason}<option value={reason[0]}>{reason[1]}</option>{/each}</select>
         <button class="primary" disabled={busy} type="submit">提交</button><button class="chip" type="button" on:click={()=>reportId=null}>取消</button>
        </form>
       {/if}
       {#if view==='public'&&threads[e.id]}
        <div class="thread" aria-label={'留言 '+e.id+' 的回复'}>
         {#if threads[e.id].loading}<p class="muted">加载回复…</p>
         {:else if threads[e.id].error}<p class="muted">{threads[e.id].error}</p><button class="chip" on:click={()=>loadThread(e.id)}>重试</button>
         {:else}
          {#if !threads[e.id].items?.length}<p class="muted">还没有回复，聊聊你的看法吧。</p>{/if}
          {#each threads[e.id].items||[] as r (r.id)}
           <article class="reply">
            <div class="note-meta"><MemberAvatar avatarUrl={r.avatarUrl} nickname={r.nickname} size="1.55rem"/><strong>{r.nickname}</strong><time datetime={r.created_at}>{fmt(r.created_at)}</time></div>
            <p class="body">{r.content}</p>
            <div class="note-actions">
             <button class:active={r.liked} aria-pressed={r.liked} disabled={busy} on:click={()=>viewer?like(r):openAuth()}>{r.liked?'♥ 已赞':'♡ 点赞'} <span>{r.likes}</span></button>
             {#if !r.owns}<button disabled={busy||r.reported} on:click={()=>startReport(r)}>{r.reported?'已举报':'举报'}</button>{/if}
             {#if viewer&&r.owns}<button disabled={busy} on:click={()=>remove(r)}>删除我的回复</button>{/if}
             {#if viewer?.admin}<button disabled={busy} on:click={()=>moderate(r,'hide')}>隐藏</button>{#if r.reports>0}<button disabled={busy} on:click={()=>moderate(r,'resolve')}>处理举报 ({r.reports})</button>{/if}{/if}
            </div>
            {#if reportId===r.id}<form class="report-form" on:submit|preventDefault={()=>report(r)}><label for={'gb-report-'+r.id}>举报原因</label><select id={'gb-report-'+r.id} bind:value={reportReason}>{#each reasonOptions as reason}<option value={reason[0]}>{reason[1]}</option>{/each}</select><button class="primary" disabled={busy} type="submit">提交</button><button class="chip" type="button" on:click={()=>reportId=null}>取消</button></form>{/if}
           </article>
          {/each}
          {#if threads[e.id].page>1||threads[e.id].hasMore}<div class="pager"><button class="chip" disabled={threads[e.id].page===1} on:click={()=>loadThread(e.id,threads[e.id].page-1)}>前一页</button><span>回复第 {threads[e.id].page} 页</span><button class="chip" disabled={!threads[e.id].hasMore} on:click={()=>loadThread(e.id,threads[e.id].page+1)}>后一页</button></div>{/if}
         {/if}
         {#if replyId===e.id}
          <form on:submit|preventDefault={()=>reply(e.id)}><label for={'gb-reply-'+e.id}>回复这条留言</label><textarea id={'gb-reply-'+e.id} rows="3" maxlength="500" bind:value={replyText} placeholder="说说你的看法…"></textarea><div class="compose-footer"><span>{replyText.length}/500</span><div class="guest-buttons"><button class="primary" disabled={busy||!replyText.trim()} type="submit">发送回复</button><button class="chip" type="button" on:click={()=>replyId=null}>取消</button></div></div></form>
         {:else}<button class="chip reply-trigger" on:click={()=>startReply(e)}>写回复</button>{/if}
        </div>
       {/if}
      </div>
     </article>
    {/each}
   </div>
   <div class="pager"><button class="chip" disabled={busy||loading||page===1} on:click={()=>move(page-1)}>← 前一页</button><span>第 {page} 页</span><button class="chip" disabled={busy||loading||!hasMore} on:click={()=>move(page+1)}>后一页 →</button></div>
  {/if}
 </section>
 <aside class="privacy"><span aria-hidden="true">✉</span><div><h3>这本笔记簿是公开的。</h3><p>如果是只希望站长看到的建议、求助或纠错，请写进私人委托箱，不在这里公开。</p></div><a href="/commissions/">前往委托箱 ↗</a></aside>
</div>
<style>
 .gb{--paper:var(--card-bg);--line:var(--line-divider);--ink:var(--accent-ink,var(--primary));--soft:var(--btn-regular-bg);color:var(--text-90)}
 .crumb{display:inline-block;font-size:.8rem;font-weight:700;color:var(--ink);margin:0 0 .65rem}
 .hero{position:relative;display:flex;justify-content:space-between;align-items:end;gap:1.5rem;isolation:isolate;overflow:hidden;border-radius:1rem;min-height:15rem;padding:clamp(1.35rem,4vw,2.6rem);background:#233d56;color:white}
 .hero::before,.hero::after{content:'';position:absolute;inset:0;z-index:-1}.hero::before{background-image:var(--cover-image);background-size:cover;background-position:50% 55%;opacity:.85}.hero::after{background:linear-gradient(90deg,#112b42f5 0%,#183550c2 50%,#18324535)}
 .eyebrow{display:block;font-size:.68rem;font-weight:800;letter-spacing:.15em;color:var(--ink)}
 .hero .eyebrow{color:#b6d4e9}.hero h1{font-size:clamp(2rem,5vw,3.8rem);line-height:1.12;margin:.4rem 0 .6rem;font-weight:850;letter-spacing:-.045em}.hero h1 span{color:#a8d4f7}.hero p{font-size:.97rem;color:#e0edf4}
 .hero-links{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.2rem}.hero-links a{padding:.6rem .8rem;background:#e8f3fc;color:#1a4160;border-radius:.45rem;font-weight:750;font-size:.77rem}.hero-links .soft{color:#fff;background:#14293a8a;border:1px solid #a9d3eb65}
 .stamp{border:1px solid #e1eaf2aa;padding:.65rem .8rem;transform:rotate(-5deg);border-radius:.35rem;display:flex;flex-direction:column;align-items:center;text-align:center;color:#eff9ff;flex:none}.stamp em{font-style:normal;font-weight:800;font-size:.95rem}.stamp span{font-size:.49rem;font-weight:800;letter-spacing:.13em;margin-top:.3rem}
 .notebook{margin-top:1.3rem;border-radius:1rem;background:var(--paper);border:1px solid var(--line);padding:clamp(1rem,3vw,1.8rem);scroll-margin-top:5.5rem}
 .notebook-head{display:flex;justify-content:space-between;align-items:start;gap:.7rem}.notebook-head h2{font-size:clamp(1.3rem,3vw,1.8rem);line-height:1.3;font-weight:800;margin:.3rem 0}
 .notebook-head p,.guest-intro p{font-size:.83rem;opacity:.7;line-height:1.6}.public-tag{color:var(--ink);background:var(--soft);padding:.4rem .6rem;border-radius:99px;font-size:.67rem;flex:none;font-weight:750}.public-tag span{margin-right:.25rem}
 .compose{margin:1.2rem 0 1.4rem;padding:1rem;border-radius:.8rem;background:color-mix(in srgb,var(--soft) 76%,var(--paper));border:1px solid var(--line)}
 label{font-size:.82rem;font-weight:750;display:block;margin-bottom:.55rem}textarea,select{width:100%;background:var(--paper);border:1px solid var(--line);border-radius:.45rem;padding:.7rem .85rem;line-height:1.6;color:inherit;box-sizing:border-box;font-size:.88rem}textarea{resize:vertical;min-height:5rem}
 textarea:focus-visible,select:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
 .compose-footer,.guest-intro{display:flex;align-items:center;justify-content:space-between;gap:.65rem;margin-top:.6rem}.compose-footer>span{font-size:.68rem;opacity:.72;line-height:1.6}.guest-intro{margin-top:0}.guest-intro h3{font-weight:800;font-size:1rem;margin-bottom:.25rem}.guest-buttons{display:flex;gap:.45rem;flex:none}
 .primary,.chip{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border-radius:.5rem;padding:.42rem .85rem;font-size:.8rem;font-weight:750;line-height:1.35;white-space:nowrap}.primary{background:var(--action-bg,var(--primary));color:var(--action-fg,#fff)}.chip{background:var(--soft);color:var(--ink);border:1px solid var(--line)}button:disabled{opacity:.5;cursor:not-allowed}.primary:not(:disabled):hover,.chip:not(:disabled):hover{filter:brightness(1.06)}
 .board-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;border-bottom:1px solid var(--line);flex-wrap:wrap}.tabs{display:flex;flex-wrap:wrap;gap:.8rem}.tabs button{padding:.65rem 0;border-bottom:2px solid transparent;font-size:.79rem;font-weight:700;opacity:.72}.tabs button.chosen{color:var(--ink);border-color:var(--ink);opacity:1}.page-label{font-size:.65rem;color:var(--ink);margin-bottom:.45rem}
 .blank{min-height:10rem;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4rem;text-align:center;color:var(--text-75);font-size:.85rem}.blank h3{font-weight:800;font-size:1.03rem}.blank-icon{font-size:1.9rem;color:var(--ink)}.blank .chip{margin-top:.5rem}
 .note{display:grid;grid-template-columns:3.5rem minmax(0,1fr);gap:clamp(.65rem,2vw,1.3rem);padding:1.1rem 0;border-bottom:1px solid var(--line);scroll-margin-top:5rem}.note.featured{background:linear-gradient(90deg,color-mix(in srgb,var(--primary) 5%,transparent),transparent)}.note-id{font-size:.62rem;letter-spacing:.1em;font-weight:750;color:var(--ink);padding-top:.1rem;text-align:left}.note-id b{display:block;font-size:1.3rem;letter-spacing:0;font-variant-numeric:tabular-nums;font-weight:800}.note-main{min-width:0}
 .note-meta{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap;font-size:.82rem;line-height:1.4}.note-meta strong{overflow-wrap:anywhere}.note-meta time{font-size:.66rem;color:var(--text-50);font-variant-numeric:tabular-nums}
 .badge{padding:.16rem .4rem;background:var(--soft);border-radius:.25rem;font-size:.65rem;color:var(--ink);font-weight:750}.badge.special{background:#eadcb5;color:#694810}.body{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.78;margin:.5rem 0;font-size:.9rem}
 .note-actions{display:flex;gap:.2rem .7rem;flex-wrap:wrap;align-items:center;margin-top:.45rem}.note-actions button{font-size:.74rem;color:var(--ink);font-weight:650;min-height:34px;padding:.15rem 0}.note-actions button.active{color:#c65e89}.note-actions button:hover{text-decoration:underline}.note-actions button span{font-variant-numeric:tabular-nums}.quiet-danger{opacity:.78}.muted{font-size:.76rem;opacity:.68}.thread{border-left:2px solid var(--line);padding:.6rem 0 .1rem .85rem;margin:.65rem 0 .2rem}.reply{padding:.5rem 0;border-bottom:1px dashed var(--line)}.reply .body{font-size:.83rem}.reply-trigger{margin-top:.6rem}.thread form{margin-top:.8rem}
 .report-form{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;margin:.6rem 0;padding:.6rem;background:var(--soft);border-radius:.5rem}.report-form label{margin:0}.report-form select{width:auto;min-width:8rem;max-width:100%;flex:1}.report-info{font-size:.75rem;color:var(--ink)}.feedback{padding:.65rem .8rem;margin:.7rem 0;border-radius:.45rem;color:var(--ink);background:var(--soft);font-size:.8rem}.pager{display:flex;align-items:center;justify-content:center;gap:.7rem;margin-top:.8rem;font-size:.72rem}
 .privacy{display:flex;align-items:center;gap:.8rem;margin-top:1rem;padding:1rem;background:var(--paper);border:1px solid var(--line);border-radius:.8rem}.privacy>span{font-size:1.7rem;color:var(--ink);flex:none}.privacy h3{font-size:.89rem;font-weight:800}.privacy p{font-size:.76rem;opacity:.72;line-height:1.55}.privacy a{margin-left:auto;color:var(--ink);font-weight:750;flex:none;font-size:.78rem}
 @media(max-width:560px){.hero{min-height:12rem;align-items:end;padding:1.1rem}.stamp{display:none}.hero p{font-size:.85rem}.compose-footer,.guest-intro{align-items:stretch;flex-direction:column}.guest-buttons{width:100%}.guest-buttons button,.compose-footer>.primary{flex:1}.note{grid-template-columns:1fr;gap:.3rem}.note-id{display:none}.note-actions button{min-height:40px}.privacy{align-items:start;flex-wrap:wrap}.privacy>div{flex:1;min-width:0}.privacy a{width:100%;text-align:right}.report-form select{min-width:100%}}
</style>
