<script>
 let user=null,title='',slug='',description='',tags='',content='',msg='',articles=[],preview=false;
 async function load(){user=(await(await fetch('/api/me')).json()).user;const d=await(await fetch('/api/admin/posts')).json();articles=d.articles||[];if(d.error)msg=d.error}
 async function save(status){const d=await(await fetch('/api/admin/posts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,title,description,tags,content,status})})).json();msg=d.error||('已保存：'+d.url);load()}
 function edit(a){({slug,title,description,tags,content}=a)}
 async function del(s){await fetch('/api/admin/posts',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({slug:s})});load()}
 load();
</script>
<section class="card-base p-6">
 <h1 class="text-2xl font-bold mb-2">在线编辑器</h1>
 {#if !user}<p>请先点右上角用站长邮箱登录。</p>{:else}<p class="opacity-70 mb-4">当前：{user.email}（仅管理员可发布）</p>{/if}
 <div class="grid gap-3">
  <input class="p-3 rounded bg-black/5 dark:bg-white/10" bind:value={title} placeholder="文章标题 *">
  <input class="p-3 rounded bg-black/5 dark:bg-white/10" bind:value={slug} placeholder="slug（可选，英文/拼音）">
  <input class="p-3 rounded bg-black/5 dark:bg-white/10" bind:value={description} placeholder="简介">
  <input class="p-3 rounded bg-black/5 dark:bg-white/10" bind:value={tags} placeholder="标签，逗号分隔">
  <textarea class="p-3 rounded bg-black/5 dark:bg-white/10 min-h-[50vh] font-mono" bind:value={content} placeholder="正文（支持 Markdown 标题/段落，纯文本安全渲染）"></textarea>
  <div class="flex gap-3"><button class="px-5 py-2 rounded bg-[var(--primary)] text-white font-bold" on:click={()=>save('published')}>发布文章</button>
  <button class="px-5 py-2 rounded bg-black/10 dark:bg-white/10" on:click={()=>save('draft')}>存草稿</button>
  <button class="px-5 py-2 rounded bg-black/10 dark:bg-white/10" on:click={()=>preview=!preview}>预览</button></div>
  {#if msg}<p>{msg}</p>{/if}
  {#if preview}<article class="prose dark:prose-invert"><h2>{title}</h2>{#each content.split(/\n\n+/) as p}<p>{p}</p>{/each}</article>{/if}
 </div>
 <h2 class="font-bold mt-8 mb-3">已发布/草稿</h2>
 {#each articles as a}<div class="flex justify-between py-2 border-b border-black/10"><span>{a.title} <small>({a.status})</small></span><span><button on:click={()=>edit(a)}>编辑</button> <button on:click={()=>del(a.slug)}>删除</button></span></div>{/each}
</section>
