<script>
 import {articleSpoilerRequirement} from '../scripts/spoiler-policy';
 import {listenWritingChange} from '../scripts/article-change';
 import { onMount } from 'svelte';
 import { url } from '../utils/url-utils';
 import {articleDate,articleSortTime} from '../scripts/article-date';
 import Comments from './Comments.svelte';
 import ArticleActions from './LikeButton.svelte';
 import ReadingTools from './ReadingTools.svelte';
 let OnlineArticleBody=null;
 export let staticPosts=[];
 export let journalImage="",featureImage="";
 let articles=[],article=null,loading=true,error='',slug='',keyword='',filter='all';
 let rows=[];
 const tagList=t=>Array.isArray(t)?t:String(t||'').split(',').filter(Boolean);
 $: rows=[...staticPosts.map(a=>({...a,kind:'static'})),...articles.map(a=>({...a,kind:'online',href:url('/articles/?slug='+encodeURIComponent(a.slug))}))].sort((a,b)=>articleSortTime(b.created_at)-articleSortTime(a.created_at));
 $: filtered=rows.filter(a=>(filter==='all'||a.kind===filter)&&[a.title,a.description,a.category,...tagList(a.tags)].join(' ').toLowerCase().includes(keyword.trim().toLowerCase()));
 $: featured=filter==='all'&&!keyword.trim()?(filtered.find(a=>a.kind==='static'&&a.slug==='core-concepts')||filtered[0]||null):null;
 $: readingList=featured?filtered.filter(a=>a.kind!==featured.kind||a.slug!==featured.slug):filtered;
 const categories={导读:'guide',角色:'character',剧情:'story',深度解析:'analysis',评价:'review',技术:'technical'};
 const topic=a=>categories[a.category]||'other';
 onMount(()=>{
  slug=new URLSearchParams(location.search).get('slug')||'';
  let alive=true,epoch=0,controller,etag='',revision='',inFlight=false;
  const refresh=async()=>{
   const id=++epoch;controller?.abort();controller=new AbortController();inFlight=true;
   try{
    const r=await fetch(url('/api/articles?'+new URLSearchParams({...slug?{slug}:{},...revision?{revision}:{}})),{cache:'no-store',signal:controller.signal,headers:etag?{'If-None-Match':etag}:{}});
    if(!alive||id!==epoch)return;
    if(r.status===304){error='';return;}
    if(slug&&r.status===404){etag='';revision='';article=null;error='该文章不存在或已下架。';return;}
    if(!r.ok)throw Error('not available');
    const d=await r.json();if(!alive||id!==epoch)return;
    if(d.unchanged){error='';return;}
    if(slug){
     if(!d.article)throw Error('invalid article');
     const Body=OnlineArticleBody||(await import('./OnlineArticleBody.svelte')).default;
     if(!alive||id!==epoch)return;OnlineArticleBody=Body;article=d.article;
    }else{if(!Array.isArray(d.articles))throw Error('invalid article list');articles=d.articles;}
    etag=r.headers.get('etag')||'';revision=typeof d.revision==='string'?d.revision:'';error='';
   }catch{if(alive&&id===epoch)error=slug?'在线文章暂时无法更新，请稍后重试。':'在线文章暂时无法更新，已收录的专栏仍可阅读。';}
   finally{if(alive&&id===epoch){loading=false;inFlight=false;}}
  };
  const stop=listenWritingChange('article',()=>void refresh());
  const visible=()=>{if(!document.hidden)void refresh()};
  const timer=setInterval(()=>{if(!document.hidden&&!inFlight)void refresh()},15000);
  document.addEventListener('visibilitychange',visible);void refresh();
  return()=>{alive=false;++epoch;clearInterval(timer);controller?.abort();stop();document.removeEventListener('visibilitychange',visible)};
 });
</script>
{#if slug}
 {#if loading}<section class="card-base p-8 text-center">正在加载文章…</section>
 {:else if article}
 <div class="spoiler-tools"><button type="button" data-spoiler-toggle aria-pressed="false">无剧透模式：关闭</button><a href="/works/">调整进度 ↗</a></div>
 <div data-spoiler-rule={JSON.stringify(articleSpoilerRequirement(article.slug,"online"))} data-spoiler-main="true">
 <div data-spoiler-content>
 <article class="card-base p-6 md:p-10" data-reader-shell style="border-radius:var(--radius-large)">
  <a class="exhibit-link" href={url('/articles/')} data-no-swup>← 返回春学专栏</a>
  <h1 class="text-3xl md:text-4xl font-bold mt-3 mb-3 leading-snug">{article.title}</h1>
  {#if article.description}<p class="opacity-70 mb-2">{article.description}</p>{/if}
  <div class="flex flex-wrap gap-2 mb-6">{#each tagList(article.tags) as t}<span class="tag">{t.trim()}</span>{/each}</div>
  <ReadingTools />
  <div class="body" data-reader-content><svelte:component this={OnlineArticleBody} content={article.content}/></div>
 </article>
 <ArticleActions slug={'article:'+article.slug} />
 <Comments slug={'article:'+article.slug} />
 </div><div data-spoiler-placeholder class="spoiler-note">在线新文没有明确的剧透范围，暂时隐藏。 <button type="button" data-spoiler-reveal>仅查看此文</button> <a href="/articles/">返回专栏</a></div></div>
 {:else}<section class="card-base p-8"><h1 class="text-xl font-bold">{error}</h1><a class="exhibit-link" href={url('/articles/')} data-no-swup>← 返回专栏</a></section>{/if}
{:else}
 <div class="journal-page">
  <header class="journal-masthead">
   {#if journalImage}<img class="masthead-image" src={journalImage} alt="" loading="eager"/>{/if}
   <div class="masthead-copy">
    <p class="journal-kicker">04 / THE JOURNAL <span>春学专栏</span></p>
    <h1>春学志<span>。</span></h1>
    <p>作品解读、人物研究与站长新文。<br class="masthead-break"/>把关于春物的思考，留在这里。</p>
   </div>
   <span class="masthead-mark" aria-hidden="true">OREGAIRU<br/>FAN ARCHIVE / JOURNAL</span>
  </header>

  <div class="spoiler-tools"><button type="button" data-spoiler-toggle aria-pressed="false">无剧透模式：关闭</button><a href="/works/">调整进度 ↗</a></div>
  <div class="journal-toolbar">
   <div class="journal-controls">
    <div class="filters" aria-label="文章来源">{#each [{k:'all',name:'全部'},{k:'static',name:'馆藏文章'},{k:'online',name:'站长新文'}] as tab}<button type="button" aria-pressed={filter===tab.k} on:click={()=>filter=tab.k}>{tab.name}</button>{/each}</div>
    <label class="journal-search"><span class="sr-only">搜索专栏</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg><input type="search" placeholder="搜索标题、标签或简介" bind:value={keyword}/></label>
   </div>
   <div class="journal-meta"><span aria-live="polite">{filtered.length} 篇文章{loading?' · 正在加载在线新文…':''}</span><a class="exhibit-link" href={url('/archive/')}>馆藏索引 →</a></div>
  </div>
  {#if error}<p class="notice">{error}</p>{/if}

  {#if featured}
   <section class="journal-feature" aria-label="编辑推荐">
    <div class="feature-art">
     {#if featureImage}<img src={featureImage} alt="" loading="lazy"/>{/if}
     <div class="feature-mark"><span>EDITOR’S PICK</span><strong>本期推荐</strong><small>READING SELECTION</small></div>
    </div>
    <a class="feature-story" href={featured.href} data-no-swup={featured.kind==='online'?'true':undefined} data-spoiler-rule={JSON.stringify(articleSpoilerRequirement(featured.slug,featured.kind))} data-spoiler-safe={String(articleSpoilerRequirement(featured.slug,featured.kind).kind==="safe")}><div data-spoiler-content>
     <div class="entry-meta"><span class="entry-category" data-topic={topic(featured)}>{featured.category||'站长新文'}</span><span>{articleDate(featured.created_at)}</span></div>
     <h2>{featured.title}</h2>
     {#if featured.description}<p>{featured.description}</p>{/if}
     <div class="feature-bottom"><div class="entry-tags">{#each tagList(featured.tags) as t}<span class="tag">{t.trim()}</span>{/each}</div><span class="read-link">阅读全文 ↗</span></div>
    </div><div data-spoiler-placeholder>含未读剧情 · 打开后可确认阅读 ↗</div></a>
   </section>
  {/if}
  {#if readingList.length}
   <div class="list-heading"><div><span>{featured?'ON THE SHELF':'SEARCH & FILTER'}</span><h2>{featured?'更多文章':keyword.trim()?'搜索结果':filter==='static'?'馆藏文章':filter==='online'?'站长新文':'全部文章'}</h2></div><small>{readingList.length} / ARTICLES</small></div>
   <div class="journal-list">
    {#each readingList as a (a.kind+':'+a.slug)}
     <a class="entry" href={a.href} data-no-swup={a.kind==='online'?'true':undefined} data-spoiler-rule={JSON.stringify(articleSpoilerRequirement(a.slug,a.kind))} data-spoiler-safe={String(articleSpoilerRequirement(a.slug,a.kind).kind==="safe")}><div data-spoiler-content>
      <div class="entry-meta"><span class="entry-category" data-topic={topic(a)}>{a.category||(a.kind==='online'?'站长新文':'馆藏文章')}</span><span class="entry-date">{articleDate(a.created_at)}</span></div>
      <h3>{a.title}</h3>
      {#if a.description}<p>{a.description}</p>{/if}
      <div class="entry-bottom"><div class="entry-tags">{#each tagList(a.tags) as t}<span class="tag">{t.trim()}</span>{/each}</div><span class="entry-arrow" aria-hidden="true">↗</span></div>
     </div><div data-spoiler-placeholder>含未读剧情 · 打开后可确认阅读 ↗</div></a>
    {/each}
   </div>
  {/if}
  {#if !filtered.length&&!loading}<div class="notice">暂时没有符合条件的文章。</div>{/if}
 </div>
{/if}
<style>
 .journal-page{--journal-line:color-mix(in oklab,var(--primary) 16%,var(--line-divider));--journal-ink:#416e95}
 :global(.dark) .journal-page{--journal-ink:#a2d3f5}
 .journal-masthead{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;min-height:12.7rem;border-radius:1rem;background:#263345;color:#fff;padding:1.5rem clamp(1.25rem,4vw,2.8rem)}
 .masthead-image{position:absolute;inset:0 0 0 auto;width:62%;height:100%;object-fit:cover;object-position:55% 46%;z-index:-2}
 .journal-masthead::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#18283b 2%,#203248 36%,#26374bba 57%,#26374b13 100%);z-index:-1}
 .masthead-copy{max-width:31rem}
 .journal-kicker{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;color:#c5dff4;font-size:.66rem;font-weight:800;letter-spacing:.15em}
 .journal-kicker span{font-size:.72rem;font-weight:550;letter-spacing:.1em;border-left:1px solid #c5dff480;padding-left:.8rem}
 .journal-masthead h1{font-size:clamp(2.4rem,5.2vw,4.1rem);line-height:1.13;font-weight:850;margin:.45rem 0 .55rem;letter-spacing:.025em}
 .journal-masthead h1 span{color:#97c8f0}
 .masthead-copy>p:last-child{font-size:.84rem;line-height:1.7;color:#edf5fb}
 .masthead-mark{position:absolute;right:1rem;bottom:1rem;text-align:right;color:#fff;font-size:.55rem;font-weight:750;letter-spacing:.13em;line-height:1.7;background:#15233896;padding:.35rem .5rem;border-radius:.25rem}
 .journal-toolbar{margin:1rem 0 .7rem;border-bottom:1px solid var(--journal-line)}
 .journal-controls{display:flex;align-items:center;justify-content:space-between;gap:.8rem}
 .journal-search{display:flex;align-items:center;gap:.55rem;flex:0 1 22rem;min-width:11rem;padding:.12rem .8rem;border-radius:.55rem;border:1px solid var(--journal-line);background:var(--card-bg)}
 .journal-search svg{width:1.05rem;height:1.05rem;flex:none;color:var(--journal-ink)}
 .journal-search input{width:100%;min-width:0;padding:.65rem 0;background:transparent;outline:none;font-size:.85rem}
 .journal-search:focus-within{outline:2px solid var(--primary);outline-offset:1px}
 .filters{display:flex;gap:.3rem;flex-wrap:wrap}
 .filters button{min-height:2.4rem;padding:.55rem .9rem;border:1px solid transparent;border-radius:.5rem;font-size:.82rem;font-weight:700;color:inherit}
 .filters button[aria-pressed=true]{background:var(--card-bg);border-color:var(--journal-line);color:var(--journal-ink);box-shadow:inset 0 -2px 0 var(--primary)}
 .filters button:hover{background:var(--card-bg)}
 .journal-meta{display:flex;justify-content:space-between;align-items:center;padding:.65rem 0;font-size:.76rem;opacity:.85;gap:.6rem}
 .notice{padding:1rem;margin:.7rem 0;background:var(--card-bg);border:1px solid var(--journal-line);border-radius:.65rem;font-size:.85rem;opacity:.9}
 .journal-feature{display:grid;grid-template-columns:minmax(0,.75fr) minmax(0,1.65fr);min-height:12rem;border:1px solid var(--journal-line);border-radius:.85rem;overflow:hidden;background:var(--card-bg)}
 .feature-art{position:relative;isolation:isolate;display:flex;align-items:flex-end;min-height:11rem;background:#2a3548;padding:1.15rem;color:#fff;overflow:hidden}
 .feature-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;z-index:-2}
 .feature-art:after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,#152437e8,#20324b48 66%,#20324b1a);z-index:-1}
 .feature-mark{display:flex;flex-direction:column;gap:.3rem}
 .feature-mark span,.feature-mark small{font-size:.59rem;letter-spacing:.12em;font-weight:750;color:#d3e8f9}
 .feature-mark strong{font-size:1.4rem;font-weight:800;letter-spacing:.05em}
 .feature-story{display:flex;flex-direction:column;min-width:0;padding:1.15rem 1.4rem;color:inherit}
 .feature-story h2{font-size:clamp(1.3rem,2.7vw,1.95rem);font-weight:800;line-height:1.35;margin:.65rem 0 .45rem}
 .feature-story>p{font-size:.86rem;line-height:1.7;opacity:.82;margin-bottom:.8rem}
 .feature-bottom{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:.6rem}
 .read-link{font-size:.8rem;font-weight:750;white-space:nowrap;color:var(--journal-ink)}
 .feature-story:hover h2,.entry:hover h3{color:var(--journal-ink)}
 .list-heading{display:flex;justify-content:space-between;align-items:end;gap:.5rem;margin:1.05rem 0 .55rem}
 .list-heading span,.list-heading small{font-size:.62rem;letter-spacing:.13em;font-weight:800;color:var(--journal-ink)}
 .list-heading h2{font-weight:800;font-size:1.3rem;line-height:1.3;margin-top:.15rem}
 .journal-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.55rem .8rem}
 .entry{display:flex;flex-direction:column;min-width:0;padding:.85rem 1rem;border:1px solid var(--journal-line);border-radius:.65rem;background:color-mix(in oklab,var(--card-bg) 86%,transparent);transition:border-color .18s}
 .entry:hover,.journal-feature:focus-within{border-color:var(--primary)}
 .entry h3{font-weight:800;font-size:1.08rem;line-height:1.4;margin:.4rem 0 .35rem;overflow-wrap:anywhere}
 .entry p{font-size:.81rem;opacity:.78;line-height:1.6;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:.6rem}
 .entry-meta{display:flex;justify-content:space-between;align-items:center;gap:.5rem;color:var(--journal-ink);font-size:.69rem;font-weight:650}
 .entry-date{white-space:nowrap;opacity:.8}
 .entry-category{color:var(--journal-ink);display:inline-flex;align-items:center;gap:.35rem;font-weight:750}
 .entry-category::before{content:"";width:.25rem;height:.8rem;background:currentColor;border-radius:.12rem}
 .entry-category[data-topic="guide"]{color:#3074a0}.entry-category[data-topic="character"]{color:#a65c83}.entry-category[data-topic="story"]{color:#687f9a}.entry-category[data-topic="analysis"]{color:#7664a2}.entry-category[data-topic="review"]{color:#906929}.entry-category[data-topic="technical"]{color:#397d6d}
 :global(.dark) .entry-category[data-topic="guide"]{color:#92c7ed}:global(.dark) .entry-category[data-topic="character"]{color:#e1a1c0}:global(.dark) .entry-category[data-topic="story"]{color:#afc4dc}:global(.dark) .entry-category[data-topic="analysis"]{color:#c1b0ec}:global(.dark) .entry-category[data-topic="review"]{color:#edc977}:global(.dark) .entry-category[data-topic="technical"]{color:#93cfbe}
 .entry-bottom{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:.5rem}
 .entry-tags{display:flex;align-items:center;flex-wrap:wrap;gap:.25rem;min-width:0}
 .tag{font-size:.66rem;padding:.12rem .45rem;border-radius:.2rem;background:var(--btn-regular-bg);color:var(--accent-ink);overflow-wrap:anywhere}
 .entry-arrow{font-size:.9rem;font-weight:800;color:var(--journal-ink);flex:none}
 a:focus-visible,button:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
 @media(max-width:700px){
  .journal-masthead{min-height:11.5rem;padding:1.1rem}
  .masthead-image{width:80%}.journal-masthead::after{background:linear-gradient(90deg,#18283b 4%,#203248de 41%,#26374b66 100%)}
  .masthead-mark{display:none}.journal-masthead h1{font-size:2.6rem}
  .journal-controls{flex-wrap:wrap;gap:.5rem}.journal-search{flex:1 1 100%}
  .filters{gap:.22rem}.filters button{font-size:.78rem;padding:.45rem .65rem;min-height:2.3rem}
  .journal-feature{grid-template-columns:1fr}
  .feature-art{min-height:6.5rem;padding:.7rem .9rem;align-items:flex-end}
  .feature-mark{gap:.12rem}.feature-mark strong{font-size:1.13rem}.feature-mark small{display:none}
  .feature-story{padding:.85rem .95rem}.feature-story h2{font-size:1.25rem}
  .journal-list{grid-template-columns:1fr}
  .entry{padding:.8rem .9rem}.entry h3{font-size:1.02rem}
 }
 @media(prefers-reduced-motion:reduce){.entry{transition:none}}
</style>
