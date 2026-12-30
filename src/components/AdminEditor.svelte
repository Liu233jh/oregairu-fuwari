<script>
 import {onMount} from "svelte";
 let epoch=0;
 let loading=true,loadError='',user=null,title='',slug='',originalSlug='',description='',tags='',content='',msg='',articles=[],preview=false,busy=false;
 async function load(){const id=++epoch;loadError='';try{const r=await fetch('/api/me',{cache:'no-store'});if(!r.ok)throw Error('无法读取登录状态');const u=(await r.json()).user;if(id!==epoch)return;user=u;if(user?.role!=='admin'){articles=[];clear();preview=false;return}const response=await fetch('/api/admin/posts',{cache:'no-store'}),d=await response.json();if(id!==epoch)return;if(!response.ok||d.error){loadError=d.error||'暂时无法读取文章';return}articles=d.articles||[]}catch{if(id===epoch)loadError='暂时无法连接站长编辑器，请重试。'}finally{if(id===epoch)loading=false}}
 async function save(status){if(!title.trim()||!content.trim()){msg='标题和正文都要填';return}busy=true;try{const d=await(await fetch('/api/admin/posts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,title,description,tags,content,status,originalSlug})})).json();msg=d.error||(status==='draft'?'草稿已保存':'已发布：'+d.url);if(!d.error&&d.slug){slug=d.slug;originalSlug=d.slug;}await load()}catch{msg='保存失败'}busy=false}
 function edit(a){({slug,title,description,tags,content}=a);originalSlug=a.slug;window.scrollTo({top:0,behavior:'smooth'})}
 function clear(){title=slug=originalSlug=description=tags=content='';msg=''}
 async function del(s){if(!confirm('确定删除这篇？删除后公开链接失效，请确认已备份正文。'))return;try{const r=await fetch('/api/admin/posts',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({slug:s})});const d=await r.json();if(!r.ok){msg=d.error||'删除失败';return}if(originalSlug===s)clear();msg='已删除';await load()}catch{msg='删除失败'}}
 onMount(()=>{const auth=e=>{++epoch;user=e.detail?.user??null;if(user?.role==='admin')load();else{articles=[];clear();preview=false}};const visible=()=>{if(!document.hidden)load()};window.addEventListener('oregairu:auth',auth);document.addEventListener('visibilitychange',visible);load();return()=>{++epoch;window.removeEventListener('oregairu:auth',auth);document.removeEventListener('visibilitychange',visible)}})
</script>
{#if loading}<section class="card-base p-8 text-center">正在核对登录状态…</section>
{:else if loadError&&!user}<section class="card-base p-8 text-center"><p role="alert">{loadError}</p><button class="primary mt-4" on:click={load}>重试</button></section>
{:else if !user||user.role!=='admin'}
<section class="card-base p-10 text-center" style="border-radius:var(--radius-large)">
 <p class="text-4xl mb-3">❄</p>
 <h1 class="text-xl font-bold">站长专用入口</h1>
 <p class="opacity-60 mt-2">{user?(user.adminMfaRequired?'请先完成管理员二次验证。':'当前账号没有站长权限。请在导航栏退出后换用授权邮箱。'):'使用站长授权邮箱登录。若首次使用体验服，请先独立注册；验证邮箱后自动识别站长权限。'}</p>
 {#if user?.adminMfaRequired}<div class="gate-actions"><a class="primary" href="/me/security/">完成站长二次验证</a></div>{/if}
  {#if !user}<div class="gate-actions"><button class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录站长账号</button><button class="ghost" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login',{detail:{mode:'register'}}))}>首次注册</button></div>{/if}
 <a href="/" style="display:inline-block;margin-top:1rem;font-weight:700;color:var(--primary)">← 回首页</a>
</section>
{:else}
<section class="card-base p-5 md:p-8" style="border-radius:var(--radius-large)">
 <div class="flex items-center justify-between flex-wrap gap-3">
  <h1 class="text-2xl md:text-3xl font-bold">✎ 在线编辑器</h1>
  <div class="flex flex-wrap gap-2"><a class="ghost" href="/me/security/">账号安全</a><a class="ghost" href="/admin/panel/">❄ 站长后台</a></div>
 </div>
 <p class="opacity-60 mt-1 mb-6">当前：{user.email} · 管理员</p>
 <div class="grid gap-3">
  <input class="field big" bind:value={title} placeholder="文章标题 *">
  <div class="grid md:grid-cols-2 gap-3">
   <input class="field" bind:value={slug} readonly={!!originalSlug} placeholder="slug（可选，英文/拼音）">
   <input class="field" bind:value={tags} placeholder="标签，逗号分隔">
  </div>
  <input class="field" bind:value={description} placeholder="简介（一句话概括）">
  <textarea class="field mono" bind:value={content} placeholder={"正文…\n\n## 小标题\n段落之间空一行"}></textarea>
  <div class="flex flex-wrap gap-2 items-center">
   <button class="primary" disabled={busy} on:click={()=>save('published')}>{busy?'处理中…':'发布文章'}</button>
   <button class="ghost" disabled={busy} on:click={()=>save('draft')}>存草稿</button>
   <button class="ghost" on:click={()=>preview=!preview}>{preview?'收起预览':'预览'}</button>
   <button class="ghost" on:click={clear}>新建一篇</button>
   <span class="text-xs opacity-50 ml-auto">{content.length} 字</span>
  </div>
  {#if msg}<p class="msg">{msg}</p>{/if}
  {#if preview}<article class="preview"><h2>{title||'（无标题）'}</h2>{#if description}<p class="opacity-60">{description}</p>{/if}{#each content.split(/\n\n+/) as p}{#if p.startsWith('## ')}<h3>{p.slice(3)}</h3>{:else}<p>{p}</p>{/if}{/each}</article>{/if}
 </div>
 <h2 class="font-bold text-lg mt-10 mb-3">已发布 / 草稿 <span class="text-sm font-normal opacity-50">{articles.length} 篇</span></h2>
 {#each articles as a}
  <div class="row">
   <span class="min-w-0"><b class="truncate block">{a.title}</b><small class="opacity-50">{a.slug}</small></span>
   <span class="flex items-center gap-2 flex-none">
    <span class="badge" class:draft={a.status!=='published'}>{a.status==='published'?'已发布':'草稿'}</span>
    <button class="ghost small" on:click={()=>edit(a)}>编辑</button>
    <button class="ghost small danger" on:click={()=>del(a.slug)}>删除</button>
   </span>
  </div>
 {/each}
 {#if loadError}<p class="msg" role="alert">{loadError} <button class="ghost small" on:click={load}>重试</button></p>{:else if !articles.length}<p class="opacity-50 py-4 text-center">还没有在线文章，写第一篇吧</p>{/if}
</section>
{/if}
<style>
 .gate-actions{display:flex;justify-content:center;gap:.6rem;flex-wrap:wrap;margin-top:1rem}
 .field{padding:.75rem .95rem;border-radius:var(--r-sm);background:var(--btn-regular-bg);outline:2px solid transparent;transition:.15s;width:100%}
 .field:focus{outline-color:var(--accent-ink)}
 .field.big{font-size:1.15rem;font-weight:800}
 .field.mono{min-height:46vh;font-family:ui-monospace,monospace;line-height:1.8;resize:vertical}
 .primary{padding:.65rem 1.4rem;border-radius:var(--r-sm);background:var(--action-bg);color:var(--action-fg);font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.97)} .primary:disabled{opacity:.6}
 .ghost{padding:.65rem 1.1rem;border-radius:var(--r-sm);font-weight:700;background:var(--btn-regular-bg);transition:.15s}
 .ghost:hover{color:var(--accent-ink)}
 .ghost.small{padding:.35rem .8rem;font-size:.85rem} .ghost.danger:hover{color:var(--c-pink-dark)}
 .msg{color:var(--accent-ink);font-size:.9rem}
 .preview{padding:1.4rem;border-radius:var(--r-lg);border:1px dashed var(--line-divider);line-height:1.9}
 
 .preview h2{font-size:1.6rem;font-weight:800;margin-bottom:.5rem} .preview h3{font-size:1.25rem;font-weight:800;margin:1rem 0 .4rem} .preview p{margin-bottom:.8rem;white-space:pre-wrap}
 .row{display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:.8rem .4rem;border-bottom:1px solid var(--line-divider)}
 
 .badge{font-size:.72rem;font-weight:800;padding:.2rem .6rem;border-radius:9999px;color:var(--action-fg);background:var(--action-bg)}
 .badge.draft{background:var(--btn-regular-bg);color:var(--base-text)}
</style>
