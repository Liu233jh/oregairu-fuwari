<script>
 import Comments from './Comments.svelte';
 import LikeButton from './LikeButton.svelte';
 let articles=[],article=null,loading=true;
 async function load(){try{const slug=new URLSearchParams(location.search).get('slug');
  if(slug){article=(await(await fetch('/api/articles?slug='+encodeURIComponent(slug))).json()).article}
  else articles=(await(await fetch('/api/articles')).json()).articles||[]}catch{}loading=false}
 load();
</script>
{#if loading}
 <section class="card-base p-10 text-center opacity-60" style="border-radius:1.25rem">加载中… ❄</section>
{:else if article}
 <article class="card-base p-6 md:p-10" style="border-radius:1.25rem">
  <a class="back" href="/articles/">← 返回列表</a>
  <h1 class="text-3xl md:text-4xl font-bold mt-3 mb-3 leading-snug">{article.title}</h1>
  {#if article.description}<p class="opacity-60 mb-2">{article.description}</p>{/if}
  {#if article.tags}<div class="flex flex-wrap gap-2 mb-6">{#each String(article.tags).split(',') as t}<span class="tag">{t.trim()}</span>{/each}</div>{/if}
  <div class="body">
  {#each article.content.split(/\n\n+/) as p}{#if p.startsWith('## ')||p.startsWith('# ')}<h2>{p.replace(/^#+\s/,'')}</h2>{:else}<p>{p}</p>{/if}{/each}
  </div>
 </article>
 <LikeButton slug={'article:'+article.slug} />
 <Comments slug={'article:'+article.slug} />
{:else}
 <section class="card-base p-5 md:p-8" style="border-radius:1.25rem">
  <h1 class="text-2xl md:text-3xl font-bold mb-1">站长新文章</h1>
  <p class="opacity-60 mb-5">在线编辑器发布的文章会出现在这里</p>
  {#each articles as a}
   <a class="card" href={'/articles/?slug='+encodeURIComponent(a.slug)}>
    <b class="text-lg">{a.title}</b>
    {#if a.description}<p class="opacity-60 mt-1">{a.description}</p>{/if}
    {#if a.tags}<div class="flex flex-wrap gap-2 mt-2">{#each String(a.tags).split(',') as t}<span class="tag">{t.trim()}</span>{/each}</div>{/if}
   </a>
  {/each}
  {#if !articles.length}<p class="text-center opacity-50 py-10">暂无在线发布的文章 ❄</p>{/if}
 </section>
{/if}
<style>
 .back{font-weight:700;color:var(--primary)}
 .tag{font-size:.75rem;font-weight:700;padding:.2rem .65rem;border-radius:9999px;background:rgb(0 0 0/.05);color:var(--primary)}
 :global(.dark) .tag{background:rgb(255 255 255/.09)}
 .body p{line-height:2;margin-bottom:1.1rem;white-space:pre-wrap}
 .body h2{font-size:1.5rem;font-weight:800;margin:1.8rem 0 .8rem}
 .card{display:block;padding:1.1rem 1.2rem;border-radius:1rem;margin-bottom:.8rem;background:rgb(0 0 0/.03);transition:.18s}
 :global(.dark) .card{background:rgb(255 255 255/.05)}
 .card:hover{transform:translateY(-2px);box-shadow:0 10px 28px rgb(0 0 0/.10)}
</style>
