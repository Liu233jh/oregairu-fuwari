<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import Icon from "./LocalIcon.svelte";
import { url } from "@utils/url-utils.ts";
import {listenWritingChange} from "../scripts/article-change";
import { onMount } from "svelte";
import type { SearchResult } from "@/global";
import {articleSpoilerRequirement,quoteSpoilerRequirement,type SpoilerRequirement} from "../scripts/spoiler-policy";
import { loadQuoteData } from "../scripts/quote-data";
import { settleSearchTask } from "../scripts/search-recovery";
import { searchOnlineArticles } from "../scripts/online-article-search";

type SiteSearchResult=SearchResult & {spoiler?:SpoilerRequirement;source?: "quote"|"static"|"online"};

let keywordDesktop = "";
let keywordMobile = "";
function searchRequirement(item:SiteSearchResult):SpoilerRequirement{
 if(item.spoiler)return item.spoiler;
 if(item.source==="online")return {kind:"unknown"};
 try{const match=new URL(item.url,location.origin).pathname.match(/\/posts\/([^/]+)\/?$/);
 return match?articleSpoilerRequirement(decodeURIComponent(match[1])):{kind:"unknown"};}catch{return {kind:"unknown"};}
}
let result: SiteSearchResult[] = [];
let isSearching = false;
let requestId = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let onlineController: AbortController | undefined;
let pagefindPromise: Promise<Window["pagefind"] | null> | null = null;
let hasSearched = false;
let searchFailures = 0;
let lastQuery = "";
let lastDesktop = true;

/* ══════════════════════════════════════════════
   语录检索（本站的主内容，Pagefind 搜不到）

   ── 为什么需要单独一路：
      Pagefind 只索引标了 data-pagefind-body 的页面，而语录页是客户端
      从 JSON 渲染的，构建产物里是空壳 —— 实测搜「伊吕波学姐」0 命中。
      结果就是「一个叫春物语录的站，搜索搜不到任何一条语录」。

   ── 为什么不做成 450 个静态页：
      那样能得到 Pagefind 的逐条结果，但要新增 450 个页面；
      而 /quotes-data.json 已有公开展柜数据，第一次搜索时懒加载并缓存。
      历史记录与公开展柜数量不同，搜索只遍历该端点中的公开条目。

   ── 结果怎么点进去：
      通过 /quotes/?quote=<稳定编号> 定位单条语录，不用依赖文本唯一。
   ══════════════════════════════════════════════ */
const QUOTE_LIMIT = 8;
const ARTICLE_LIMIT = 10;
async function getPagefind() {
 if(!import.meta.env.PROD) return null;
 if(window.pagefind) return window.pagefind;
 if(!pagefindPromise) {
  const scriptUrl=url("/pagefind/pagefind.js");
  pagefindPromise=import(/* @vite-ignore */ scriptUrl).then(async m=>{
   await m.options({excerptLength:20});
   window.pagefind=m;
   return m;
  }).catch(e=>{console.warn("Pagefind unavailable",e);pagefindPromise=null;return null;});
 }
 return pagefindPromise;
}
/** excerpt 是走 {@html} 渲染的，必须转义 */
function esc(s: string): string {
	return s.replace(
		/[&<>"']/g,
		(c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
	);
}

async function searchQuotes(keyword: string): Promise<SiteSearchResult[]> {
	const { items }=await loadQuoteData();
	const kw = keyword.trim().toLowerCase();
	if (!kw) return [];
	const hits = items.filter((q) =>
		`${q.text} ${q.charName} ${(q.themes || []).join(" ")}`.toLowerCase().includes(kw),
	);
	// 数据端点已按官方、译本、待核精选排序，搜索保留该顺序。
	return hits.slice(0, QUOTE_LIMIT).map((q) => ({
		url: url(`/quotes/?quote=${encodeURIComponent(q.id)}`),
		meta: { title: `「${q.text}」` },
		source: "quote",
	spoiler:quoteSpoilerRequirement(q),
		excerpt: `—— ${esc(q.charName)}${q.themes && q.themes.length ? ` · ${esc(q.themes.join(" / "))}` : ""}`,
	}));
}

const togglePanel = () => {
	const panel = document.getElementById("search-panel");
	panel?.classList.toggle("float-panel-closed");
};

const setPanelVisibility = (show: boolean, isDesktop: boolean): void => {
	const panel = document.getElementById("search-panel");
	if (!panel || !isDesktop) return;

	if (show) {
		panel.classList.remove("float-panel-closed");
	} else {
		panel.classList.add("float-panel-closed");
	}
};

function scheduleSearch(keyword: string, isDesktop: boolean, immediate=false) {
 const id=++requestId;
 onlineController?.abort();onlineController=undefined;
 if(searchTimer!==undefined)clearTimeout(searchTimer);
 const query=keyword.trim();
 lastQuery=query;lastDesktop=isDesktop;searchFailures=0;result=[];
 if(!query){result=[];isSearching=false;hasSearched=false;setPanelVisibility(false,isDesktop);return;}
 isSearching=true;
 hasSearched=false;
 setPanelVisibility(true,isDesktop);
 const execute=async()=>{
  if(id!==requestId)return;
  const controller=new AbortController();
  onlineController=controller;
  // Three independent sources share one result list; a slow source must not
  // block already available results. Maintain the source order on updates.
  const completed: SiteSearchResult[][]=[[],[],[]];
  let remaining=3;
  const update=async(slot:number,task:Promise<SiteSearchResult[]>)=>{
   const settled=await settleSearchTask(task);
   if(id!==requestId)return;
   completed[slot]=settled.items;
   result=completed.flat();
   searchFailures+=Number(settled.failed);
   if(--remaining===0){hasSearched=true;isSearching=false;}
  };
  await Promise.all([
   update(0,searchQuotes(query)),
   update(1,(async()=>{
    const index=await getPagefind();
    if(!index)throw new Error("Article index unavailable");
    const response=await index.search(query);
    const rows=await Promise.all(response.results.slice(0,ARTICLE_LIMIT).map(item=>item.data()));
    return rows.map(row=>({...row,source:"static" as const}));
   })()),
   update(2,searchOnlineArticles(query,controller.signal,url)),
  ]);
  controller.abort();
  if(onlineController===controller)onlineController=undefined;
 };
 searchTimer=setTimeout(()=>{void execute()},immediate?0:260);
}
function closeResults(event: MouseEvent) {
 // Preserve deliberate new-tab gestures. Normal clicks close the panel immediately.
 if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
 ++requestId;
 onlineController?.abort();onlineController=undefined;
 if(searchTimer!==undefined)clearTimeout(searchTimer);
 isSearching=false;hasSearched=false;result=[];searchFailures=0;lastQuery="";
 keywordDesktop="";keywordMobile="";
 document.getElementById("search-panel")?.classList.add("float-panel-closed");
}
onMount(()=>{
 const open=()=>!!lastQuery&&!document.hidden&&!document.getElementById("search-panel")?.classList.contains("float-panel-closed");
 let refreshing:AbortController|undefined;
 const refresh=async()=>{
  if(!open()||isSearching||refreshing)return;
  const id=requestId,query=lastQuery,controller=new AbortController();refreshing=controller;
  try{
   const settled=await settleSearchTask(searchOnlineArticles(query,controller.signal,url));
   if(id===requestId&&query===lastQuery&&!settled.failed&&open())result=[...result.filter(item=>item.source!=="online"),...settled.items];
  }finally{if(refreshing===controller)refreshing=undefined;controller.abort();}
 };
 const stop=listenWritingChange("article",()=>void refresh()),timer=setInterval(()=>void refresh(),15000);
 const visible=()=>{if(!document.hidden)void refresh()};
 document.addEventListener("visibilitychange",visible);
 return()=>{stop();clearInterval(timer);refreshing?.abort();document.removeEventListener("visibilitychange",visible);++requestId;onlineController?.abort();if(searchTimer!==undefined)clearTimeout(searchTimer)};
});
</script>

<!-- search bar for desktop view -->
<div id="search-bar" class="hidden lg:flex transition-all items-center h-11 mr-2 rounded-lg
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
">
    <Icon icon="material-symbols:search" class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></Icon>
    <input placeholder="{i18n(I18nKey.search)}" maxlength="120" bind:value={keywordDesktop} on:input={(e)=>scheduleSearch(e.currentTarget.value,true)} on:focus={()=>{if(keywordDesktop.trim())scheduleSearch(keywordDesktop,true,true)}}
           class="transition-all pl-10 text-sm bg-transparent outline-0
         h-full w-40 active:w-60 focus:w-60 text-black/50 dark:text-white/50"
    >
</div>

<!-- toggle btn for phone/tablet view -->
<button on:click={togglePanel} aria-label="Search Panel" id="search-switch"
        class="btn-plain scale-animation lg:!hidden rounded-lg w-11 h-11 active:scale-90">
    <Icon icon="material-symbols:search" class="text-[1.25rem]"></Icon>
</button>

<!-- search panel -->
<div id="search-panel" class="float-panel float-panel-closed search-panel absolute md:w-[30rem]
top-20 left-4 md:left-[unset] right-4 shadow-2xl rounded-2xl p-2">

    <!-- search bar inside panel for phone/tablet -->
    <div id="search-bar-inside" class="flex relative lg:hidden transition-all items-center h-11 rounded-xl
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
  ">
        <Icon icon="material-symbols:search" class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></Icon>
        <input placeholder="搜索语录、馆藏与站长新文" maxlength="120" bind:value={keywordMobile} on:input={(e)=>scheduleSearch(e.currentTarget.value,false)}
               class="pl-10 absolute inset-0 text-sm bg-transparent outline-0
               focus:w-60 text-black/50 dark:text-white/50"
        >
    </div>

    <!-- search results -->
    {#each result as item}
        <a href={item.url} on:click={closeResults} data-spoiler-rule={JSON.stringify(searchRequirement(item))} data-spoiler-safe={String(searchRequirement(item).kind==="safe")}
           class="transition first-of-type:mt-2 lg:first-of-type:mt-0 group block
       rounded-xl text-lg px-3 py-2 hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)]">
            <div data-spoiler-content><div class="transition text-90 inline-flex font-bold group-hover:text-[var(--primary)]">
                {item.meta.title}<Icon icon="fa6-solid:chevron-right" class="transition text-[0.75rem] translate-x-1 my-auto text-[var(--primary)]"></Icon>
            </div>
            {#if item.source}<span class="search-origin">{item.source==="quote"?"语录":item.source==="online"?"站长新文":"馆藏文章"}</span>{/if}
            <div class="transition text-sm text-50">
                {@html item.excerpt}
            </div></div><span data-spoiler-placeholder class="text-sm text-75">可能包含后续剧情 · 打开确认 ↗</span>
        </a>
    {/each}

    <!-- 没搜到时的提示。
         ⚠️ 这里是写死的中文：站点 siteConfig.lang 就是 zh_CN，
            而「无结果」在 fuwari 的 i18n 里没有对应键。要国际化就补一个键。 -->
    {#if isSearching && result.length === 0}<div class="px-3 py-4 text-sm text-50" role="status">搜索中…</div>{/if}
    {#if hasSearched && !isSearching && searchFailures>0}
        <div class="px-3 py-3 text-sm text-75 flex flex-wrap items-center justify-between gap-2" role="status">
            <span>{searchFailures===3 ? "搜索暂时不可用，请检查网络连接。" : "部分搜索索引暂不可用，已展示可用结果。"}</span>
            <button type="button" class="btn-regular rounded-lg px-3 py-2" on:click={()=>scheduleSearch(lastQuery,lastDesktop,true)}>重试</button>
        </div>
    {/if}
    {#if hasSearched && !isSearching && searchFailures === 0 && result.length === 0}
        <div class="px-3 py-6 text-center text-sm text-50">没有找到相关内容</div>
    {/if}
</div>

<style>
  input:focus {
    outline: 0;
  }
  .search-origin {display:inline-block;font-size:.65rem;font-weight:650;color:var(--accent-ink);margin-inline-end:.4rem;}
  .search-panel {
    max-height: calc(100vh - 100px);
    overflow-y: auto;
  }
</style>
