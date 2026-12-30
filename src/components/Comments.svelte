<script>
 import {onMount} from 'svelte';
 import MemberAvatar from './MemberAvatar.svelte';
 import {sharedRead} from '../scripts/shared-read';
 let loadEpoch=0;
 let previewSite=false;
 export let slug='';
 let user=null,comments=[];
 let text='',msg='',busy=false,loading=true;
 function openAuth(mode='password'){window.dispatchEvent(new CustomEvent('oregairu:open-login',{detail:{mode}}))}
 const fmt=t=>{if(!t)return'';const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));if(isNaN(d))return String(t).slice(0,16).replace('T',' ');const p=n=>String(n).padStart(2,'0');const now=new Date();const sameDay=d.toDateString()===now.toDateString();return (sameDay?'':`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} `)+`${p(d.getHours())}:${p(d.getMinutes())}`};
 async function load(fresh=false){const id=++loadEpoch;try{const [me,d]=await Promise.all([sharedRead("/api/me",fresh),sharedRead("/api/comments?slug="+encodeURIComponent(slug),fresh)]);if(id!==loadEpoch)return;user=me.user;comments=d.comments||[]}catch{}if(id===loadEpoch)loading=false}

 async function comment(){if(busy||!text.trim()){if(!text.trim())msg='先写点什么吧';return}busy=true;msg='';try{const d=await(await fetch('/api/comments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,content:text.trim()})})).json();msg=d.error||'';if(!d.error)text='';await load(true)}catch{msg='发表失败，稍后再试'}busy=false}
 async function del(c){if(busy||!confirm('删除这条评论？'))return;busy=true;try{await fetch('/api/comments',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:c.id})});await load(true)}catch{msg='删除失败'}busy=false}
 onMount(()=>{previewSite=window.location.hostname==='preview.oregairu.top';const onAuth=e=>{const next=e.detail?.user??null;if(user?.id!==next?.id){text='';msg=''}user=next;load(true)};const onProfile=e=>{const next=e.detail?.user;if(user&&next?.id===user.id){user={...user,nickname:next.nickname,avatarUrl:next.avatarUrl};comments=comments.map(c=>c.user_id===user.id?{...c,nickname:next.nickname,avatarUrl:next.avatarUrl}:c);load(true)}};const onVisible=()=>{if(!document.hidden)load()};window.addEventListener('oregairu:auth',onAuth);window.addEventListener('oregairu:profile',onProfile);document.addEventListener('visibilitychange',onVisible);load();return()=>{++loadEpoch;window.removeEventListener('oregairu:auth',onAuth);window.removeEventListener('oregairu:profile',onProfile);document.removeEventListener('visibilitychange',onVisible)}});

</script>
<section class="card-base p-5 md:p-7 mt-4" style="border-radius:var(--radius-large)" aria-label="评论区">
 <div class="flex items-center justify-between flex-wrap gap-3">
  <h2 class="text-xl font-bold leading-none">评论 <span class="text-sm font-normal opacity-50">{comments.length} 条</span></h2>

 </div>
 {#if user}
  <div class="row mt-5">
   <MemberAvatar avatarUrl={user.avatarUrl} nickname={user.nickname} size="2.6rem" eager={true}/>
   <div class="min-w-0">
    <textarea class="field" rows="3" bind:value={text} maxlength="500" placeholder="说说你的想法…（Ctrl+Enter 发表）" on:keydown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter')comment()}}></textarea>
    <div class="flex items-center justify-between gap-3 mt-2">
     <span class="text-xs opacity-50 tabular-nums">{text.length}/500</span>
     <button class="primary" disabled={busy||!text.trim()} on:click={comment}>{busy?'发表中…':'发表评论'}</button>
    </div>
   </div>
  </div>
 {:else}
  <div class="loginbox unified-login">
   <div><p class="font-bold leading-tight">登录后参与讨论</p>
    <p class="text-sm opacity-70 mt-2">登录后可以发表评论，与其他读者交流。{#if previewSite}体验服与正式服账号独立。{/if}</p></div>
   <div class="login-actions"><button type="button" class="primary" on:click={()=>openAuth()}>登录</button><button type="button" class="chip" on:click={()=>openAuth('register')}>注册账号</button></div>
  </div>
 {/if}
 {#if msg}<p class="msg" role="status">{msg}</p>{/if}
 <div class="mt-6 space-y-4">
  {#each comments as c (c.id)}
   <article class="row">
    <div class="avatar-small"><MemberAvatar avatarUrl={c.avatarUrl} nickname={c.nickname} size="2.2rem"/></div>
    <div class="bubble">
     <div class="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
      <b class="leading-tight break-all">{c.nickname||'访客'}</b>
      {#if c.created_at}<time class="text-xs opacity-45 tabular-nums">{fmt(c.created_at)}</time>{/if}
      {#if user&&(user.id===c.user_id||user.role==='admin')}<button class="del" disabled={busy} on:click={()=>del(c)}>删除</button>{/if}
     </div>
     <p class="mt-1 leading-7 whitespace-pre-wrap break-words">{c.content}</p>
    </div>
   </article>
  {/each}
  {#if loading}<p class="text-center opacity-50 py-6">加载评论中…</p>
  {:else if !comments.length}<p class="text-center opacity-50 py-6">还没有评论，来写第一条吧 ❄</p>{/if}
 </div>
</section>
<style>
 .unified-login{display:flex;align-items:center;justify-content:space-between;gap:.9rem;flex-wrap:wrap}
 .login-actions{display:flex;align-items:center;gap:.5rem;flex:none}
 .login-actions button{min-height:44px}
 @media(max-width:480px){.unified-login{align-items:stretch}.login-actions{width:100%}.login-actions button{flex:1}}
 .auth-modes{display:grid;grid-template-columns:1fr 1fr;gap:.35rem;margin-bottom:.7rem;font-size:.84rem}
 .auth-modes button{padding:.5rem;border:1px solid transparent;border-radius:.5rem;line-height:1.5}
 .auth-modes button.chosen{border-color:var(--accent-ink);color:var(--accent-ink);font-weight:700}

 .row{display:grid;grid-template-columns:2.6rem minmax(0,1fr);gap:.75rem;align-items:start}
 .formrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem;align-items:stretch}
 @media (max-width:480px){.formrow{grid-template-columns:minmax(0,1fr)}.formrow .primary{width:100%}}
 .chip{padding:.45rem .9rem;border-radius:9999px;font-weight:700;line-height:1;background:var(--btn-regular-bg);transition:.15s}
 .chip:hover{color:var(--accent-ink);transform:translateY(-1px)} .chip:active{transform:scale(.95)} .chip:disabled{opacity:.6}
 .chip.active{background:var(--action-bg);color:var(--action-fg)}
 .avatar-small{margin:.15rem auto 0}
 .field{box-sizing:border-box;width:100%;min-width:0;padding:.7rem .9rem;border-radius:var(--r-sm);background:var(--btn-regular-bg);outline:2px solid transparent;transition:.15s}
 .field:focus{outline-color:var(--accent-ink)}
 .field.code{letter-spacing:.35em;text-align:center;font-weight:700}
 textarea.field{resize:vertical;display:block}
 .primary{padding:.6rem 1.2rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800;line-height:1.4;white-space:nowrap;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.97)} .primary:disabled{opacity:.55}
 .loginbox{margin-top:1.2rem;padding:1.1rem;border-radius:var(--r-lg);background:var(--btn-regular-bg)}
 
 .bubble{min-width:0;padding:.8rem 1rem;border-radius:.35rem 1rem 1rem 1rem;background:var(--btn-regular-bg);overflow-wrap:anywhere}
 
 .del{margin-left:auto;font-size:.75rem;opacity:.45;transition:.15s}.del:hover{opacity:1;color:var(--c-pink-dark)}
 .retry-actions{display:flex;justify-content:space-between;gap:.65rem;margin-top:.5rem;font-size:.8rem;color:var(--accent-ink)}
 .retry-actions button:disabled{opacity:.5}
 .msg{font-size:.85rem;margin-top:.6rem;color:var(--accent-ink)}
</style>
