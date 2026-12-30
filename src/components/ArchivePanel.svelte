<script lang="ts">
	import {articleSpoilerRequirement} from "../scripts/spoiler-policy";
	import {listenWritingChange} from "../scripts/article-change";
	import { onMount } from "svelte";
	import { url } from "../utils/url-utils";
	import { articleDate } from "../scripts/article-date";
	import { archiveYear, archiveFilterEntries, groupArchiveYears, normalizeArchiveTags, parseArchiveFilters, serializeArchiveFilters, type ArchiveEntry, type ArchiveFilters } from "../scripts/archive-index";

	export let staticPosts: ArchiveEntry[]=[];
	let ready=false, onlineLoading=true, onlineError=false, onlineRows: ArchiveEntry[]=[];
	let filters: ArchiveFilters = parseArchiveFilters("");
	let rows: ArchiveEntry[]=[];
	let filtered: ArchiveEntry[]=[];
	let selectedTag="";
	let selectedCategory="";
	let years: string[]=[];
	let categories: string[]=[];
	let allTags: string[]=[];
	let groups: ReturnType<typeof groupArchiveYears>=[];
	$: rows=[...staticPosts,...onlineRows];
	$: years=[...new Set(rows.map(a=>archiveYear(a.created_at)))].sort((a,b)=>a==="日期待核"?1:b==="日期待核"?-1:b.localeCompare(a));
	$: categories=[...new Set(rows.map(a=>a.category?.trim()||"").filter(Boolean))].sort((a,b)=>a.localeCompare(b,"zh-CN"));
	$: allTags=[...new Set(rows.flatMap(a=>normalizeArchiveTags(a.tags)))].sort((a,b)=>a.localeCompare(b,"zh-CN"));
	$: filtered=archiveFilterEntries(rows,filters);
	$: groups=groupArchiveYears(filtered);
	$: active=Boolean(filters.categories.length||filters.tags.length||filters.uncategorized||filters.year||filters.source!=="all"||filters.keyword.trim());
	$: selectedTag=filters.tags[0]||"";
	$: selectedCategory=filters.uncategorized?"__uncategorized":filters.categories[0]||"";
	function update(patch: Partial<ArchiveFilters>){
		filters={...filters,...patch};
		history.replaceState(history.state,"",location.pathname+serializeArchiveFilters(filters)+location.hash);
	}
	function reset(){update(parseArchiveFilters("")); }
	function category(value:string){
		update({categories:value&&value!=="__uncategorized"?[value]:[],uncategorized:value==="__uncategorized"});
	}
	function dateLabel(value:unknown){
		const date=articleDate(value);
		return date==="日期待核"?"待核":date.slice(5).replace("-"," / ");
	}
	onMount(()=>{
		let controller:AbortController|undefined;
		let alive=true,epoch=0,etag="",revision="",inFlight=false;
		const read=()=>{filters=parseArchiveFilters(location.search);};
		read();ready=true;
		window.addEventListener("popstate",read);
		const refresh=async()=>{
			const id=++epoch;if(controller)controller.abort();controller=new AbortController();inFlight=true;
			try{
				const r=await fetch(url("/api/articles"+(revision?"?revision="+encodeURIComponent(revision):"")),{cache:"no-store",signal:controller.signal,headers:etag?{"If-None-Match":etag}:{}});
				if(!alive||id!==epoch)return;
				if(r.status===304){onlineError=false;return;}
				if(!r.ok)throw Error("online archive unavailable");
				const data=await r.json();
				if(!alive||id!==epoch)return;
				if(data.unchanged){onlineError=false;return;}
				if(!Array.isArray(data.articles))throw Error("invalid online archive");
				if(alive&&id===epoch){etag=r.headers.get("etag")||"";revision=typeof data.revision==="string"?data.revision:"";onlineError=false;onlineRows=data.articles.filter((a:any)=>a&&typeof a.slug==="string"&&typeof a.title==="string").map((a:any)=>({
					slug:a.slug,title:a.title,description:typeof a.description==="string"?a.description:"",
					category:"",tags:normalizeArchiveTags(a.tags),created_at:a.created_at,kind:"online",href:url("/articles/?slug="+encodeURIComponent(a.slug))
				}));}
			}catch{if(alive&&id===epoch)onlineError=true;}
			finally{if(alive&&id===epoch){onlineLoading=false;inFlight=false;}}
		};
		const stop=listenWritingChange("article",()=>void refresh());
		const visible=()=>{if(!document.hidden)void refresh()};
		const timer=setInterval(()=>{if(!document.hidden&&!inFlight)void refresh()},15000);
		document.addEventListener("visibilitychange",visible);void refresh();
		return()=>{alive=false;++epoch;clearInterval(timer);if(controller)controller.abort();stop();document.removeEventListener("visibilitychange",visible);window.removeEventListener("popstate",read);};
	});
</script>

<div class="archive-panel">
	<header class="archive-head">
		<div><p class="archive-kicker">INDEX / PUBLICATION RECORD <span>馆藏索引</span></p>
			<h1>以时间为索引<span>。</span></h1>
			<p>这里按本站文章发表时间整理馆藏与公开站长新文，不是动画、小说发行年表。</p>
		</div>
		<div class="archive-stamp" aria-hidden="true"><span>ARTICLE REGISTER</span><strong>{staticPosts.length.toString().padStart(2,"0")}</strong><span>馆藏文献</span></div>
	</header>
	<nav class="archive-crosslinks" aria-label="相关展区">
		<a href={url("/articles/")}>春学专栏 <span>按主题阅读 ↗</span></a>
		<a href={url("/works/")}>作品档案 <span>动画与原著时间线 ↗</span></a>
		<a href={url("/changelog/")}>站点更新 <span>建设历程 ↗</span></a>
		<a href={url("/about/")}>关于本站 <span>来源与说明 ↗</span></a>
	</nav>
	<section class="archive-filters" aria-label="索引筛选">
		<div class="filter-top">
			<div class="archive-sources" aria-label="按文章来源">
				{#each [{key:"all",label:"全部"}, {key:"static",label:"馆藏"}, {key:"online",label:"站长新文"}] as option}
					<button disabled={!ready} type="button" aria-pressed={filters.source===option.key} on:click={()=>update({source:option.key as ArchiveFilters["source"]})}>{option.label}</button>
				{/each}
			</div>
			<label class="archive-search"><span class="sr-only">检索文章</span><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg><input type="search" disabled={!ready} value={filters.keyword} on:input={e=>update({keyword:e.currentTarget.value})} placeholder="标题、简介、标签"/></label>
		</div>
		<div class="filter-selects">
			<label>年份<select disabled={!ready} value={filters.year} on:change={e=>update({year:e.currentTarget.value})}><option value="">全部年份</option>{#each [...new Set([...years,...(filters.year?[filters.year]:[])])] as year}<option value={year}>{year}</option>{/each}</select></label>
			<label>分类<select disabled={!ready} value={selectedCategory} on:change={e=>category(e.currentTarget.value)}><option value="">全部分类</option>{#each [...new Set([...categories,...filters.categories])] as cat}<option value={cat}>{cat}</option>{/each}<option value="__uncategorized">未分类</option></select></label>
			<label>标签<select disabled={!ready} value={selectedTag} on:change={e=>update({tags:e.currentTarget.value?[e.currentTarget.value]:[]})}><option value="">全部标签</option>{#each [...new Set([...allTags,...filters.tags])] as tag}<option value={tag}>{tag}</option>{/each}</select></label>
			{#if active}<button type="button" class="archive-reset" disabled={!ready} on:click={reset}>清除筛选</button>{/if}
		</div>
		{#if filters.categories.length>1 || filters.tags.length>1}<p class="filter-note">当前组合筛选：{[...filters.categories,...filters.tags].join(" · ")}</p>{/if}
	</section>
	<div class="archive-meta"><span aria-live="polite">共 {filtered.length} 篇 / {groups.length} 组{onlineLoading?" · 正在补充站长新文":""}</span><small>发表日期 · UTC</small></div>
	{#if onlineError}<p class="archive-notice" role="status">在线新文暂时无法读取，馆藏文章仍然可以浏览。<a href={url("/articles/")}>前往春学专栏 ↗</a></p>{:else if !onlineLoading && onlineRows.length===100}<p class="archive-notice">站长新文索引显示最近 100 篇公开文章，早期馆藏不受限制。</p>{/if}
	{#if groups.length===0}
		<div class="archive-notice">{onlineLoading?"正在整理索引…":"暂时没有符合条件的文章。"} {#if active}<button type="button" on:click={reset}>清除筛选</button>{/if}</div>
	{:else}
		<div class="archive-timeline">
		{#each groups as group (group.year)}
			<section class="archive-group" aria-labelledby={"archive-year-"+group.year}>
				<div class="year-marker"><h2 id={"archive-year-"+group.year}>{group.year}</h2><span>{group.entries.length} 篇</span></div>
				<ol class="archive-entries">
				{#each group.entries as entry (entry.kind+":"+entry.slug)}
					<li class="archive-entry">
						<time datetime={articleDate(entry.created_at)==="日期待核"?undefined:articleDate(entry.created_at)}>{dateLabel(entry.created_at)}</time>
						<div class="archive-row" data-spoiler-rule={JSON.stringify(articleSpoilerRequirement(entry.slug,entry.kind))} data-spoiler-safe={String(articleSpoilerRequirement(entry.slug,entry.kind).kind==="safe")}><div data-spoiler-content>
							<div class="entry-main"><span class="archive-category">{entry.category?.trim()||(entry.kind==="online"?"站长新文":"未分类")}</span>
								<a class="archive-title" href={entry.href} data-no-swup={entry.kind==="online"?"true":undefined}>{entry.title} <span aria-hidden="true">↗</span></a>
							</div>
							{#if entry.tags && normalizeArchiveTags(entry.tags).length}
								<div class="archive-tags" aria-label="文章标签">{#each normalizeArchiveTags(entry.tags) as tag}<button disabled={!ready} type="button" aria-pressed={filters.tags.includes(tag)} on:click={()=>update({tags:filters.tags.includes(tag)?filters.tags.filter(t=>t!==tag):[...filters.tags,tag]})}>#{tag}</button>{/each}</div>
							{/if}
						</div><a data-spoiler-placeholder class="archive-title" href={entry.href}>可能包含后续剧情 · 打开确认 ↗</a></div>
					</li>
				{/each}
				</ol>
			</section>
		{/each}
		</div>
	{/if}
</div>

<style>
	.archive-panel{--index-line:color-mix(in oklab,var(--primary) 16%,var(--line-divider));--index-ink:var(--accent-ink);margin-top:.65rem}
	.archive-head{position:relative;display:grid;grid-template-columns:1fr auto;align-items:center;gap:1.4rem;padding:clamp(1.2rem,3vw,2rem);color:#f2f7ff;background:#20364c;border:1px solid #405c78;border-radius:.9rem;isolation:isolate;overflow:hidden}
	.archive-head:before{content:"";position:absolute;inset:0;z-index:-1;background:repeating-linear-gradient(90deg,transparent 0 49px,#96c2e009 49px 50px),linear-gradient(110deg,#1c3148,#2b4c69)}
	.archive-kicker{font-weight:750;font-size:.67rem;letter-spacing:.13em;color:#acd5ef;display:flex;flex-wrap:wrap;gap:.6rem}
	.archive-kicker span{font-size:.72rem;border-inline-start:1px solid #82adc4;padding-inline-start:.6rem}
	.archive-head h1{font-size:clamp(1.85rem,4.6vw,3.1rem);font-weight:850;letter-spacing:.02em;margin:.3rem 0;line-height:1.25}
	.archive-head h1 span{color:#91c4ed}
	.archive-head p:last-child{font-size:.86rem;line-height:1.6;color:#e0edf6}
	.archive-stamp{display:grid;justify-items:center;min-width:8rem;padding:.7rem .6rem .55rem;border:1px solid #87afd28c;border-radius:.4rem;background:#8bb2d20a;font-family:inherit}
	.archive-stamp strong{font-size:2.2rem;line-height:1.2;font-variant-numeric:tabular-nums;letter-spacing:.04em}
	.archive-stamp span{color:#bfdcf2;font-size:.6rem;font-weight:750;letter-spacing:.09em}
	.archive-crosslinks{display:flex;flex-wrap:wrap;gap:.65rem 1.25rem;padding:.8rem .3rem;border-bottom:1px solid var(--index-line);font-size:.81rem}
	.archive-crosslinks a{color:inherit;font-weight:750}
	.archive-crosslinks a span{font-size:.68rem;font-weight:500;color:var(--index-ink);margin-left:.25rem}
	.archive-crosslinks a:hover{color:var(--index-ink)}
	.archive-filters{padding:1rem 0 .75rem}
	.filter-top,.filter-selects{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
	.filter-selects{margin-top:.5rem;justify-content:flex-start}
	.archive-sources{display:flex;gap:.25rem;flex-wrap:wrap}
	.archive-sources button{padding:.55rem .9rem;min-height:2.35rem;border:1px solid transparent;border-radius:.45rem;font-weight:700;font-size:.82rem}
	.archive-sources button[aria-pressed=true]{background:var(--card-bg);border-color:var(--index-line);box-shadow:inset 0 -2px 0 var(--primary);color:var(--index-ink)}
	.archive-sources button:hover,.archive-reset:hover{background:var(--card-bg)}
	.archive-search{display:flex;align-items:center;flex:0 1 20rem;min-width:12rem;gap:.5rem;background:var(--card-bg);border:1px solid var(--index-line);border-radius:.45rem;padding:0 .65rem;color:var(--index-ink)}
	.archive-search input{width:100%;min-width:0;background:transparent;padding:.55rem 0;color:var(--text-75);font-size:.82rem;outline:none}
	.archive-search:focus-within{outline:2px solid var(--primary)}
	.filter-selects label{display:flex;align-items:center;gap:.35rem;font-size:.73rem;min-width:0}
	.filter-selects select{width:auto;max-width:10rem;min-width:6.2rem;padding:.45rem .4rem;background:var(--card-bg);border:1px solid var(--index-line);border-radius:.38rem;font-size:.76rem;color:inherit}
	.archive-reset{color:var(--index-ink);font-size:.75rem;font-weight:700;padding:.45rem .6rem;border-radius:.4rem}
	.filter-note{font-size:.73rem;color:var(--index-ink);margin-top:.6rem}
	.archive-meta{display:flex;align-items:center;justify-content:space-between;gap:.55rem;font-size:.76rem;padding:.4rem 0 .65rem;border-bottom:1px solid var(--index-line);color:var(--text-75)}
	.archive-meta small{font-size:.66rem;white-space:nowrap}
	.archive-notice{margin:.7rem 0;border:1px solid var(--index-line);background:var(--card-bg);padding:.85rem;border-radius:.5rem;font-size:.8rem;line-height:1.6}
	.archive-notice a,.archive-notice button{color:var(--index-ink);font-weight:750;margin-left:.4rem}
	.archive-group{display:grid;grid-template-columns:minmax(5rem,7rem) minmax(0,1fr);gap:1rem;padding-top:1rem}
	.year-marker{display:flex;flex-direction:column;align-items:flex-start;padding:.45rem .1rem}
	.year-marker h2{font-size:1.9rem;line-height:1.1;font-weight:850;color:var(--index-ink);font-variant-numeric:tabular-nums}
	.year-marker span{font-size:.74rem;color:var(--text-75);margin-top:.25rem}
	.archive-entries{border-left:1px solid var(--index-line);padding-left:1rem;margin:0;list-style:none}
	.archive-entry{position:relative;display:grid;grid-template-columns:4.6rem minmax(0,1fr);align-items:start;gap:.65rem;padding:.68rem .25rem .65rem 0;border-bottom:1px solid var(--index-line)}
	.archive-entry::before{content:"";position:absolute;top:1rem;left:-1.22rem;width:.42rem;height:.42rem;border-radius:50%;background:var(--primary);outline:3px solid var(--page-bg)}
	.archive-entry time{font-size:.77rem;line-height:1.5;font-variant-numeric:tabular-nums;font-weight:650;color:var(--index-ink);white-space:nowrap}
	.archive-row{min-width:0}
	.entry-main{display:flex;align-items:center;flex-wrap:wrap;gap:.28rem .55rem}
	.archive-category{font-size:.65rem;line-height:1.5;color:var(--index-ink);font-weight:750;background:var(--btn-regular-bg);padding:.1rem .42rem;border-radius:.2rem}
	.archive-title{font-size:.98rem;line-height:1.45;font-weight:750;overflow-wrap:anywhere}
	.archive-title:hover{color:var(--index-ink)}
	.archive-title span{color:var(--index-ink);font-size:.72rem;font-weight:500}
	.archive-tags{display:flex;flex-wrap:wrap;gap:.28rem .5rem;margin-top:.32rem}
	.archive-tags button{font-size:.67rem;color:var(--text-75);border-bottom:1px dashed transparent;text-align:start;overflow-wrap:anywhere}
	.archive-tags button:hover,.archive-tags button[aria-pressed=true]{border-color:var(--primary);color:var(--index-ink)}
	a:focus-visible,button:focus-visible,select:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
	@media(max-width:680px){
		.archive-head{padding:1.15rem .95rem;gap:.5rem}.archive-head p:last-child{font-size:.77rem}.archive-head h1{font-size:1.95rem}.archive-stamp{display:none}
		.archive-crosslinks{display:grid;grid-template-columns:1fr 1fr;gap:.55rem}
		.archive-crosslinks a span{display:block;margin-left:0}
		.archive-search{flex:1 1 100%}
		.filter-selects{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}
		.filter-selects label{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.3rem}
		.filter-selects select{min-width:0;width:100%;max-width:none}
		.archive-group{display:block;padding-top:.8rem}
		.year-marker{display:flex;flex-direction:row;align-items:baseline;gap:.6rem;padding:.25rem 0 .65rem}
		.year-marker h2{font-size:1.5rem}
		.archive-entries{margin-left:.3rem;padding-left:.75rem}
		.archive-entry{grid-template-columns:3.15rem minmax(0,1fr);gap:.35rem;padding:.62rem .15rem .62rem 0}
		.archive-entry::before{left:-.96rem}
		.archive-entry time{font-size:.69rem}
		.archive-title{font-size:.91rem}
	}
</style>
