<script>
 import { onMount } from 'svelte';
 import { url } from '../utils/url-utils';
 import Comments from './Comments.svelte';
 import LikeButton from './LikeButton.svelte';
 export let staticPosts=[];
 let articles=[],article=null,loading=true,error='',slug='',keyword='',filter='all';
 let rows=[];
 const tagList=t=>Array.isArray(t)?t:String(t||'').split(',').filter(Boolean);
 $: rows=[...staticPosts.map(a=>({...a,kind:'static'})),...articles.map(a=>({...a,kind:'online',href:url('/articles/?slug='+encodeURIComponent(a.slug))}))].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
 $: filtered=rows.filter(a=>(filter==='all'||a.kind===filter)&&[a.title,a.description,a.category,...tagList(a.tags)].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()));
 onMount(async()=>{slug=new URLSearchParams(location.search).get('slug')||'';
 try{
  const r=await fetch(url('/api/articles'+(slug?'?slug='+encodeURIComponent(slug):'')));
  if(!r.ok)throw new Error('not available');
  const d=await r.json();if(slug)article=d.article;else articles=d.articles||[];
 }catch{error=slug?'该文章不存在或暂时不可访问。':'在线文章暂时无法加载，已收录的专栏仍可阅读。'}finally{loading=false}});
</script>
{#if slug}
 {#if loading}<section class="card-base p-8 text-center">正在加载文章…</section>
 {:else if article}
 <article class="card-base p-6 md:p-10" style="border-radius:var(--radius-large)">
  <a class="exhibit-link" href={url('/articles/')} data-no-swup>← 返回春学专栏</a>
  <h1 class="text-3xl md:text-4xl font-bold mt-3 mb-3 leading-snug">{article.title}</h1>
  {#if article.description}<p class="opacity-70 mb-2">{article.description}</p>{/if}
  <div class="flex flex-wrap gap-2 mb-6">{#each tagList(article.tags) as t}<span class="tag">{t.trim()}</span>{/each}</div>
  <div class="body">{#each article.content.split(/\n\n+/) as p}{#if p.startsWith('## ')||p.startsWith('# ')}<h2>{p.replace(/^#+\s/,'')}</h2>{:else}<p>{p}</p>{/if}{/each}</div>
 </article>
 <LikeButton slug={'article:'+article.slug} />
 <Comments slug={'article:'+article.slug} />
 {:else}<section class="card-base p-8"><h1 class="text-xl font-bold">{error}</h1><a class="exhibit-link" href={url('/articles/')} data-no-swup>← 返回专栏</a></section>{/if}
{:else}
 <header class="exhibit-intro">
  <p class="exhibit-kicker">04 / THE JOURNAL</p>
  <h1 class="exhibit-title">春学专栏</h1>
  <p class="exhibit-lead">你读到的每一篇文章，都属于同一座档案馆：作品解析、角色研究与站长新文，在这里统一浏览。</p>
 </header>
 <div class="journal-controls">
  <label><span class="sr-only">搜索专栏</span><input type="search" placeholder="搜索标题、标签或简介" bind:value={keyword}/></label>
  <div class="filters" aria-label="文章来源">{#each [{k:'all',name:'全部'},{k:'static',name:'馆藏文章'},{k:'online',name:'站长新文'}] as tab}<button aria-pressed={filter===tab.k} on:click={()=>filter=tab.k}>{tab.name}</button>{/each}</div>
 </div>
 {#if error}<p class="notice">{error}</p>{/if}
 <div class="journal-meta"><span>{filtered.length} 篇文章{loading?' · 正在加载在线新文…':''}</span><a class="exhibit-link" href={url('/archive/')}>传统归档 →</a></div>
 {#each filtered as a (a.kind+':'+a.slug)}
  <a class="entry" href={a.href} data-no-swup={a.kind==='online'?'true':undefined}>
   <div class="entry-meta"><span>{a.category||'站长新文'}</span><span>{String(a.created_at).slice(0,10)}</span></div>
   <h2>{a.title}</h2>
   {#if a.description}<p>{a.description}</p>{/if}
   <div class="flex flex-wrap gap-2 mt-3">{#each tagList(a.tags) as t}<span class="tag">{t.trim()}</span>{/each}</div>
  </a>
 {/each}
 {#if !filtered.length&&!loading}<div class="notice">暂时没有符合条件的文章。</div>{/if}
{/if}
<style>
 .journal-controls{margin:1.5rem 0 1rem;display:flex;gap:.8rem;align-items:center;flex-wrap:wrap}
 .journal-controls label{flex:1;min-width:12rem}
 .journal-controls input{width:100%;padding:.85rem 1rem;border:1px solid var(--line-divider);border-radius:.7rem;background:var(--card-bg)}
 .filters{display:flex;gap:.3rem;flex-wrap:wrap}
 .filters button{padding:.65rem .85rem;border:1px solid var(--line-divider);border-radius:.6rem;background:var(--card-bg);font-size:.85rem;font-weight:600}
 .filters button[aria-pressed=true]{border-color:var(--primary);color:var(--primary)}
 .journal-meta{display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;font-size:.8rem;opacity:.85}
 .notice{padding:1rem;margin:.7rem 0;background:var(--card-bg);border-radius:.7rem;opacity:.8}
 .entry{display:block;padding:1.3rem 1.4rem;border:1px solid var(--line-divider);background:var(--card-bg);border-radius:.8rem;margin-bottom:.7rem;transition:border-color .18s}
 .entry:hover{border-color:var(--primary)}
 .entry h2{font-weight:800;font-size:1.22rem;line-height:1.5;margin:.4rem 0}
 .entry p{font-size:.9rem;opacity:.75;line-height:1.7}
 .entry-meta{display:flex;justify-content:space-between;color:var(--primary);font-size:.75rem;font-weight:600}
 .tag{font-size:.75rem;padding:.2rem .65rem;border-radius:9999px;background:var(--btn-regular-bg);color:var(--primary)}
 @media(min-width:1024px){.journal-controls{margin:.8rem 0 .65rem}.journal-meta{margin-bottom:.5rem}.entry{padding:.95rem 1.15rem;margin-bottom:.55rem}}
 .body p{line-height:2;margin-bottom:1.1rem;white-space:pre-wrap}
 .body h2{font-size:1.5rem;font-weight:800;margin:1.8rem 0 .8rem}
</style>
