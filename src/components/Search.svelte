<script lang="ts">
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";
import Icon from "./LocalIcon.svelte";
import { url } from "@utils/url-utils.ts";
import { onMount } from "svelte";
import type { SearchResult } from "@/global";
import { loadQuoteData } from "../scripts/quote-data";
import { settleSearchTask } from "../scripts/search-recovery";

let keywordDesktop = "";
let keywordMobile = "";
let result: SearchResult[] = [];
let isSearching = false;
let requestId = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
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
      而 /quotes-data.json 本来就已经存在（语录页在用），
      450 条约 30KB，第一次搜索时懒加载一次缓存住即可。

   ── 结果怎么点进去：
      链接到 /quotes/?q=<整句原文>。语录页的匹配是
      `(text + charName + themes).toLowerCase().includes(kw)`，
      拿整句当关键词能精确落到那一条。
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

async function searchQuotes(keyword: string): Promise<SearchResult[]> {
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
		excerpt: `—— ${esc(q.charName)}${q.themes && q.themes.length ? ` · ${esc(q.themes.join(" / "))}` : ""}`,
	}));
}

const fakeResult: SearchResult[] = [
	{
		url: url("/"),
		meta: {
			title: "This Is a Fake Search Result",
		},
		excerpt:
			"Because the search cannot work in the <mark>dev</mark> environment.",
	},
	{
		url: url("/"),
		meta: {
			title: "If You Want to Test the Search",
		},
		excerpt: "Try running <mark>npm build && npm preview</mark> instead.",
	},
];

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
 if(searchTimer!==undefined)clearTimeout(searchTimer);
 const query=keyword.trim();
 lastQuery=query;lastDesktop=isDesktop;searchFailures=0;result=[];
 if(!query){result=[];isSearching=false;hasSearched=false;setPanelVisibility(false,isDesktop);return;}
 isSearching=true;
 hasSearched=false;
 setPanelVisibility(true,isDesktop);
 const execute=async()=>{
  // Independent article and quote searches, with latest-input-wins and bounded result hydration.
  const quoteTask=settleSearchTask(searchQuotes(query));
  const articleTask=settleSearchTask((async()=>{
   if(import.meta.env.DEV)return fakeResult;
   const index=await getPagefind();
   if(!index)throw new Error("Article index unavailable");
   const response=await index.search(query);
   return Promise.all(response.results.slice(0,ARTICLE_LIMIT).map(item=>item.data()));
  })());
  const quoteHits=await quoteTask;
  if(id!==requestId)return;
  result=quoteHits.items;
  const articleHits=await articleTask;
  if(id!==requestId)return;
  result=[...quoteHits.items,...articleHits.items];
  searchFailures=Number(quoteHits.failed)+Number(articleHits.failed);
  hasSearched=true;
  isSearching=false;
 };
 searchTimer=setTimeout(()=>{void execute()},immediate?0:140);
}
function closeResults(event: MouseEvent) {
 // Preserve deliberate new-tab gestures. Normal clicks close the panel immediately.
 if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
 ++requestId;
 if(searchTimer!==undefined)clearTimeout(searchTimer);
 isSearching=false;hasSearched=false;result=[];searchFailures=0;lastQuery="";
 keywordDesktop="";keywordMobile="";
 document.getElementById("search-panel")?.classList.add("float-panel-closed");
}
onMount(()=>()=>{++requestId;if(searchTimer!==undefined)clearTimeout(searchTimer)});
</script>

<!-- search bar for desktop view -->
<div id="search-bar" class="hidden lg:flex transition-all items-center h-11 mr-2 rounded-lg
      bg-black/[0.04] hover:bg-black/[0.06] focus-within:bg-black/[0.06]
      dark:bg-white/5 dark:hover:bg-white/10 dark:focus-within:bg-white/10
">
    <Icon icon="material-symbols:search" class="absolute text-[1.25rem] pointer-events-none ml-3 transition my-auto text-black/30 dark:text-white/30"></Icon>
    <input placeholder="{i18n(I18nKey.search)}" bind:value={keywordDesktop} on:input={(e)=>scheduleSearch(e.currentTarget.value,true)} on:focus={()=>{if(keywordDesktop.trim())scheduleSearch(keywordDesktop,true,true)}}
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
        <input placeholder="Search" bind:value={keywordMobile} on:input={(e)=>scheduleSearch(e.currentTarget.value,false)}
               class="pl-10 absolute inset-0 text-sm bg-transparent outline-0
               focus:w-60 text-black/50 dark:text-white/50"
        >
    </div>

    <!-- search results -->
    {#each result as item}
        <a href={item.url} on:click={closeResults}
           class="transition first-of-type:mt-2 lg:first-of-type:mt-0 group block
       rounded-xl text-lg px-3 py-2 hover:bg-[var(--btn-plain-bg-hover)] active:bg-[var(--btn-plain-bg-active)]">
            <div class="transition text-90 inline-flex font-bold group-hover:text-[var(--primary)]">
                {item.meta.title}<Icon icon="fa6-solid:chevron-right" class="transition text-[0.75rem] translate-x-1 my-auto text-[var(--primary)]"></Icon>
            </div>
            <div class="transition text-sm text-50">
                {@html item.excerpt}
            </div>
        </a>
    {/each}

    <!-- 没搜到时的提示。
         ⚠️ 这里是写死的中文：站点 siteConfig.lang 就是 zh_CN，
            而「无结果」在 fuwari 的 i18n 里没有对应键。要国际化就补一个键。 -->
    {#if isSearching && result.length === 0}<div class="px-3 py-4 text-sm text-50" role="status">搜索中…</div>{/if}
    {#if hasSearched && !isSearching && searchFailures>0}
        <div class="px-3 py-3 text-sm text-75 flex flex-wrap items-center justify-between gap-2" role="status">
            <span>{searchFailures===2 ? "搜索暂时不可用，请检查网络连接。" : "部分搜索索引暂不可用，已展示可用结果。"}</span>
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
  .search-panel {
    max-height: calc(100vh - 100px);
    overflow-y: auto;
  }
</style>
