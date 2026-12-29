<script>
 import Comments from './Comments.svelte';
 let articles=[],article=null;
 async function load(){const slug=new URLSearchParams(location.search).get('slug');
  if(slug){article=(await(await fetch('/api/articles?slug='+encodeURIComponent(slug))).json()).article}
  else articles=(await(await fetch('/api/articles')).json()).articles||[]}
 load();
</script>
{#if article}
 <article class="card-base p-6 md:p-9"><h1 class="text-3xl font-bold mb-3">{article.title}</h1>
 <p class="opacity-70 mb-6">{article.description||''} {article.tags||''}</p>
 {#each article.content.split(/\n\n+/) as p}{#if p.startsWith('## ')}<h2 class="text-2xl font-bold mt-6 mb-3">{p.slice(3)}</h2>{:else if p.startsWith('# ')}<h2 class="text-2xl font-bold mt-6 mb-3">{p.slice(2)}</h2>{:else}<p class="leading-8 mb-4">{p}</p>{/if}{/each}
 </article>
 <Comments slug={'article:'+article.slug} />
{:else}
 <section class="card-base p-6"><h1 class="text-2xl font-bold mb-4">站长新文章</h1>
 {#each articles as a}<a class="block py-3 border-b border-black/10" href={'/articles/?slug='+encodeURIComponent(a.slug)}><b>{a.title}</b><p class="opacity-70">{a.description||''}</p></a>{/each}
 {#if !articles.length}<p>暂无在线发布的文章。</p>{/if}</section>
{/if}
