import {publishActivityChange} from "./shared-read";
import {getSpoilerMode,getSpoilerProgress,isSpoilerVisible,quoteSpoilerRequirement,quoteRelatedLinks,SPOILER_CHANGE_EVENT} from "./spoiler-mode";
import {quoteShareMarkup,bindQuoteSharing} from "./quote-share";
let revealedQuote="";
function visibleQuote(q:QuoteItem){return isSpoilerVisible(quoteSpoilerRequirement(q),getSpoilerProgress(),getSpoilerMode())||q.id===revealedQuote&&q.id===state.quote;}
import { url } from "../utils/url-utils";
import {loadQuoteData} from "./quote-data";
import {escapeHtml, highlightQuote} from "./quote-highlight";
import {canonicalQuoteId,isCuratedQuoteId,sceneRepresentative} from "./quote-curation";
import {quoteAvatarPath,quoteReadingScope,sortQuoteReadingOrder,quoteRoles,quoteRoleNames} from "./quote-reading";
/**
 * 语录页逻辑
 *
 * ⚠️ 同 live2d-page.ts：Swup 软导航不会重跑页面脚本，
 * 所以这段逻辑必须做成可重复调用的模块，由 Layout 的调度器在
 * swup:page:view 时调用。
 *
 * 数据从页面上 <script id="quotes-data" type="application/json"> 读取，
 * 避免模块里硬编码 319 条语录。
 */

import {provenanceLabel, provenanceStatus, provenanceFilter, countProvenance, sourceDetails, sourceLink, quoteAttributionPending, type QuoteItem, type ProvenanceFilter} from "./quote-provenance";

type State = { scope: string; char: string; theme: string; q: string; page: number; quote: string; source: ProvenanceFilter };

const favoriteIds = new Set<string>();
const busyIds = new Set<string>();
let favoriteUser: number | null = null;
let favoriteState: "loading" | "guest" | "ready" | "error" = "loading";
let favoriteEpoch = 0;
let favoriteNotice = "";
function isQuotePage() { return !!grid?.isConnected && document.getElementById("quote-grid")===grid; }
function setFavoriteNotice(value: string){ favoriteNotice=value; if(isQuotePage()) render(); }
let favoriteRefreshPending=false;
async function refreshFavorites(preserve=false){
 if(preserve&&busyIds.size){favoriteRefreshPending=true;return;}
 favoriteRefreshPending=false;const epoch=++favoriteEpoch;
 if(!preserve){favoriteUser=null;favoriteIds.clear();busyIds.clear();favoriteState="loading";favoriteNotice="";if(isQuotePage()) render();}
 try{
  const response=await fetch("/api/quote-favorites",{cache:"no-store"});
  const data=await response.json();
  if(epoch!==favoriteEpoch)return;
  if(response.status===401){favoriteUser=null;favoriteIds.clear();favoriteState="guest";}
  else if(response.ok && typeof data.userId==="number" && Array.isArray(data.ids)){
   favoriteUser=data.userId;favoriteIds.clear(); data.ids.forEach((id: unknown)=>{if(typeof id==="string")favoriteIds.add(id)});
   favoriteState="ready";
  }else {favoriteState="error";favoriteUser=null;favoriteIds.clear();}
 }catch{if(epoch!==favoriteEpoch)return;favoriteState="error";favoriteUser=null;favoriteIds.clear();}
 if(isQuotePage())render();
}
async function favoriteQuote(id: string) {
 if(favoriteState==="guest"){
  setFavoriteNotice("登录后即可收藏并跨设备同步。");
  window.dispatchEvent(new CustomEvent("oregairu:open-login"));return;
 }
 if(favoriteState==="error"){void refreshFavorites();return;}
 if(favoriteState!=="ready"||!favoriteUser||busyIds.has(id)||!allItems.some(q=>q.id===id))return;
 const epoch=favoriteEpoch,user=favoriteUser,active=!favoriteIds.has(id);
 busyIds.add(id);if(active)favoriteIds.add(id);else favoriteIds.delete(id); if(isQuotePage())render();
 try{
  const response=await fetch("/api/quote-favorites",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,active,userId:user})});
  const data=await response.json();
  if(epoch!==favoriteEpoch)return;
  if(response.status===401||response.status===409||(data.userId!==user && response.ok)){void refreshFavorites();return;}
  if(!response.ok||data.id!==id||data.active!==active)throw Error("save failed");
  publishActivityChange();
  favoriteNotice=active?"已收藏 · 已同步至账户":"已取消收藏";
 }catch{if(epoch===favoriteEpoch){if(active)favoriteIds.delete(id);else favoriteIds.add(id);favoriteNotice="收藏操作未确认，正在核对收藏状态。";favoriteRefreshPending=true;}}
 finally{if(epoch===favoriteEpoch){busyIds.delete(id);if(isQuotePage())render();if(!busyIds.size&&favoriteRefreshPending)void refreshFavorites(true);}}
}
const PAGE_SIZE = 24;

let bound = false;
let state: State = { scope: "all", char: "all", theme: "all", q: "", page: 1, quote: "", source: "all" };
let allItems: QuoteItem[] = [];
let charNames: Record<string, string> = {...quoteRoleNames};

let grid: HTMLElement | null = null;
let emptyBox: HTMLElement | null = null;
let pager: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;
let resetBtn: HTMLElement | null = null;
let searchInput: HTMLInputElement | null = null;
let clearBtn: HTMLElement | null = null;


function readURL() {
	const p = new URLSearchParams(location.search);
	state.scope = quoteReadingScope(p);
	state.quote = canonicalQuoteId(p.get("quote") || "");
	state.source = provenanceFilter(p.get("source"));
	if(state.source==="duplicate"||state.source==="paraphrase")state.source="all";
	state.char = p.get("char") || "all";
	state.theme = p.get("theme") || "all";
	state.q = p.get("q") || "";
	state.page = Math.max(1, parseInt(p.get("page") || "1", 10) || 1);
 if(state.quote){
  const item=allItems.find(it=>it.id===state.quote);
  if(item){state.char=item.char;state.scope="all";state.source="all";state.theme="all";state.q="";state.page=1;}
 }

	if (searchInput) searchInput.value = state.q;
	const advanced=document.getElementById("q-advanced") as HTMLDetailsElement|null;
	if(advanced && state.source!=="all") advanced.open=true;
}

function writeURL() {
	const p = new URLSearchParams();
	if (state.scope !== "all") p.set("scope", state.scope);
	if (state.quote) p.set("quote",state.quote);
	if (state.source !== "all") p.set("source",state.source);
	if (state.char !== "all") p.set("char", state.char);
	if (state.theme !== "all") p.set("theme", state.theme);
	if (state.q) p.set("q", state.q);
	if (state.page > 1) p.set("page", String(state.page));
	const qs = p.toString();
	history.replaceState(history.state, "", location.pathname+(qs ? `?${qs}` : "")+location.hash);
}

function filtered(): QuoteItem[] {
	const kw = state.q.trim().toLowerCase();
	return allItems.filter((it) => {
		if (state.scope === "favorites" && !favoriteIds.has(it.id)) return false;
		if (state.quote && it.id!==state.quote) return false;
		if (state.source !== "all" && provenanceStatus(it.provenance) !== state.source) return false;
		if (state.char !== "all" && it.char !== state.char) return false;
		if (state.theme !== "all" && !(it.themes || []).includes(state.theme)) return false;
		if (kw) {
			const hay = (it.text + " " + it.charName + " " + (it.themes || []).join(" ")).toLowerCase();
			if (!hay.includes(kw)) return false;
		}
		return true;
	});
}

function renderPager(totalPages: number) {
	if (!pager) return;
	if (totalPages <= 1) {
		pager.innerHTML = "";
		return;
	}
	const cur = state.page;
	const btns: string[] = [];
	btns.push(`<button class="chip" data-page="${cur - 1}" ${cur === 1 ? "disabled" : ""}>← 上一页</button>`);

	const pages = new Set([1, totalPages, cur, cur - 1, cur + 1, cur - 2, cur + 2]);
	const arr = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
	let prev = 0;
	for (const p of arr) {
		if (prev && p - prev > 1) btns.push(`<span class="px-1 text-50">…</span>`);
		btns.push(`<button class="chip${p === cur ? " active" : ""}" data-page="${p}">${p}</button>`);
		prev = p;
	}
	btns.push(`<button class="chip" data-page="${cur + 1}" ${cur === totalPages ? "disabled" : ""}>下一页 →</button>`);
	pager.innerHTML = btns.join("");
}

function sourceMarkup(it: QuoteItem,open=false) {
 const p=it.provenance,status=provenanceStatus(p),link=sourceLink(p);
 const details=status==="verified"||status==="edition"||p?.attributionReviewed?(sourceDetails(p)||"待核出处"):"原典暂未定位 · 旧录入归属待核";
 const brief=escapeHtml(details);
 const label=escapeHtml(provenanceLabel(p));
 return '<details class="q-source" data-qproof="'+escapeHtml(it.id)+'" '+(open?'open':'')+'><summary>出处说明</summary><strong class="q-source-status">'+label+'</strong><span class="q-source-detail">'+
 (link?'<a href="'+escapeHtml(link)+'" target="_blank" rel="noopener noreferrer">'+brief+' ↗</a>':brief)+'</span>'+
 (p?.reason?'<span class="q-source-reason">'+escapeHtml(p.reason)+'</span>':'')+
 quoteRelatedLinks(it).map(l=>'<a class="q-source-detail" href="'+escapeHtml(url(l.path))+'">'+escapeHtml(l.label)+' ↗</a>').join("")+
 '<small class="q-source-id">档案编号 '+escapeHtml(it.id)+' / NO. '+String(it.i).padStart(3,"0")+'</small></details>';
}
function cardMarkup(it:QuoteItem,kw:string,open=false){
 const status=provenanceStatus(it.provenance),avatar=quoteAvatarPath(it.char);
 const avatarMarkup=avatar?'<img class="q-card-avatar" src="'+escapeHtml(url(avatar))+'" alt="" width="34" height="34" loading="lazy" decoding="async"/>':'<span class="q-card-avatar" aria-hidden="true">言</span>';
 const attribution=quoteAttributionPending(it.provenance)?"（归属待核）":"";
 return `<blockquote class="quote-card" data-char="${escapeHtml(it.char)}" data-tier="${status}">
 <div class="q-card-top"><button type="button" class="q-char-btn" data-jump-char="${escapeHtml(it.char)}" title="查看该角色语录${attribution}">${avatarMarkup}<span class="q-char-copy"><strong>${escapeHtml(it.charName)}</strong><small>${escapeHtml([...(it.themes||[]).slice(0,2),...(it.provenance?.excerpt?["短摘 · 原典待核"]:attribution?["归属待核"]:[])].join(" · "))}</small></span></button></div>
 <p>「${highlightQuote(it.text,kw)}」</p>
 <footer><div class="q-card-line">${sourceMarkup(it,open)}<div class="q-card-actions">${quoteShareMarkup(it.id)}${favoriteMarkup(it)}</div></div></footer></blockquote>`;
}
function favoriteMarkup(it:QuoteItem){
 const active=favoriteIds.has(it.id),busy=busyIds.has(it.id)||favoriteState==="loading";
 return '<button type="button" class="q-fav-btn" data-qfav="'+escapeHtml(it.id||"")+'" aria-pressed="'+active+'" '+(busy||!it.id?"disabled":"")+' title="'+(favoriteState==="guest"?"登录后收藏并同步":"收藏语录")+'">'+(active?"★ 已收藏":"☆ 收藏")+'</button>';
}
function render() {
	if (!grid?.isConnected) return;
	const focusedFavorite=(document.activeElement as HTMLElement|null)?.dataset.qfav;
	const candidates=filtered();
    const enabled=getSpoilerMode(),progress=getSpoilerProgress();
    const list=candidates.filter(q=>isSpoilerVisible(quoteSpoilerRequirement(q),progress,enabled)||(q.id===revealedQuote&&q.id===state.quote));
    const hidden=candidates.length-list.length;
    const info=document.getElementById("q-spoiler-status");
    if(info)info.textContent=hidden?"无剧透模式已隐藏 "+hidden+" 条 · 随追番或阅读进度解锁":"";
    const reveal=document.getElementById("q-spoiler-reveal");
    if(reveal)reveal.hidden=!(state.quote&&hidden===1);
	const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
	if (state.page > totalPages && (state.scope!=="favorites"||favoriteState==="ready")) state.page = totalPages;

	const start = (state.page - 1) * PAGE_SIZE;
	const pageItems = list.slice(start, start + PAGE_SIZE);
	const kw = state.q.trim();

	const openProofs=new Set(Array.from(grid.querySelectorAll<HTMLDetailsElement>("[data-qproof][open]")).map(el=>el.dataset.qproof));
	grid.innerHTML=pageItems.map(it=>cardMarkup(it,kw,openProofs.has(it.id))).join("");
	if(focusedFavorite){ const next=Array.from(grid.querySelectorAll<HTMLButtonElement>("[data-qfav]")).find(b=>b.dataset.qfav===focusedFavorite); if(next&&!next.disabled) next.focus({preventScroll:true}); }

	emptyBox?.classList.toggle("hidden", list.length > 0);
	grid.classList.toggle("hidden", list.length === 0);

	const parts: string[] = [];
	
	if (state.source !== "all") parts.push(provenanceLabel({status:state.source,reason:""}));
	if (state.scope === "favorites") parts.push("我的收藏");
	if (state.quote) parts.push("指定语录");
	if (state.char !== "all") parts.push(`角色「${charNames[state.char] || state.char}」`);
	if (state.theme !== "all") parts.push(`主题「${state.theme}」`);
	if (kw) parts.push(`关键词「${kw}」`);
	const resultTitle=document.getElementById("q-list-title");
	if(resultTitle) resultTitle.textContent=(state.char!=="all"?(charNames[state.char]||"所选角色")+"的语录":state.scope==="favorites"?"我的收藏":"全部语录");
	if (statusEl) {
		statusEl.textContent = list.length
			? `共 ${list.length} 条${totalPages > 1 ? ` · 第 ${state.page}/${totalPages} 页` : ""}`
			: "没有匹配结果";
		statusEl.title=parts.length?"已筛选："+parts.join(" + "):"";
	}
	resetBtn?.classList.toggle("hidden", parts.length === 0);
	clearBtn?.classList.toggle("hidden", !kw);

	const sourceSelect=document.getElementById("q-source-filter") as HTMLSelectElement|null;
 if(sourceSelect){
  const counts=countProvenance(allItems);
  sourceSelect.value=state.source;
  for(const option of Array.from(sourceSelect.options)){
   const filter=provenanceFilter(option.value);
   option.textContent=filter==="all"?"全部出处":(filter==="pending"?"原典待核（含短摘）":filter==="verified"?"官方已核":"译本已核")+" ("+counts[filter]+")";
  }

 }
 const sourceSummary=document.getElementById("q-source-summary");
 if(sourceSummary)sourceSummary.textContent=state.source==="all"?"出处筛选":provenanceLabel({status:state.source,reason:""});
 const favCount=document.getElementById("q-fav-count");
 const activeFavs=[...favoriteIds].filter(isCuratedQuoteId).length;
 if(favCount)favCount.textContent=favoriteState==="ready"?String(activeFavs):"";
 const favStatus=document.getElementById("q-fav-status");
 if(favStatus)favStatus.textContent=favoriteNotice|| (favoriteState==="ready"?(favoriteIds.size>activeFavs?"收藏已同步；历史条目可在个人中心管理。":"收藏已与本账户同步。"):favoriteState==="loading"?"正在读取收藏…":favoriteState==="guest"?"登录后，收藏将同步至个人中心。":"暂时无法读取收藏，点击收藏重试。");
 const emptyText=document.getElementById("q-empty-text");
 const noRole=state.char!=="all"&&quoteRoles.some(role=>role===state.char)&&!allItems.some(it=>it.char===state.char);
 const relatedScene=state.quote?sceneRepresentative(state.quote):"";
 const sceneLink=document.getElementById("q-related-scene") as HTMLAnchorElement|null;
 if(sceneLink){sceneLink.hidden=!relatedScene;sceneLink.href=relatedScene?url("/quotes/?quote="+encodeURIComponent(relatedScene)):url("/quotes/");}
 const roleGuide=document.getElementById("q-role-guide");
 if(roleGuide)roleGuide.hidden=!(!state.quote&&noRole&&state.scope==="all");

 if(emptyText) emptyText.textContent=hidden?"这部分语录可能包含尚未阅读的剧情。":state.quote&&!isCuratedQuoteId(state.quote)?(relatedScene?"这条历史语录已归档，同一场景保留一条精选；原档案编号及原收藏保留。":"这条历史语录已移出公开展柜；原收藏仍可在个人中心管理。"):state.scope==="favorites" ? favoriteState==="loading"?"正在读取收藏…":favoriteState==="guest"?"登录后即可查看自己的语录收藏。":favoriteState==="error"?"收藏暂时无法读取，请重试。":favoriteIds.size?"没有符合筛选条件的收藏；已移出的旧收藏可在个人中心管理。":"还没有收藏语录，点击卡片上的☆开始收藏。":noRole?(charNames[state.char]||"该角色")+"的语录正在核对原典，暂不以普通对白或主题整理冒充语录。":"没有符合条件的语录";
 renderPager(totalPages);

	document.querySelectorAll("#scope-filter .chip").forEach((b) => {
		const active=((b as HTMLElement).dataset.scope || "all") === state.scope;
		b.classList.toggle("active",active);
		b.setAttribute("aria-pressed",String(active));
	});
	document.querySelectorAll<HTMLButtonElement>("#char-filter [data-role]").forEach(b=>{
		const active=b.dataset.role===state.char;
		b.classList.toggle("active",active);
		b.setAttribute("aria-pressed",String(active));
	});
	const roleSelect=document.getElementById("q-char-select") as HTMLSelectElement|null;
 if(roleSelect)roleSelect.value=quoteRoles.some(role=>role===state.char)?state.char:"all";
 const themeSelect=document.getElementById("q-theme-select") as HTMLSelectElement|null;
 if(themeSelect)themeSelect.value=state.theme;
}

function resetAll() {
	state = { scope: "all", char: "all", theme: "all", q: "", page: 1, quote: "", source: "all" };
	if (searchInput) searchInput.value = "";
	writeURL();
	render();
}

/** 初始化（幂等；可被 Swup 软导航反复调用） */
export async function initQuotes() {
	grid = document.getElementById("quote-grid");
	if (!grid) return;                          // 不在语录页
	if (grid.dataset.qInit === "1") return;     // 这个 grid 已初始化过

	emptyBox = document.getElementById("q-empty");
	pager = document.getElementById("q-pager");
	statusEl = document.getElementById("q-count");
	resetBtn = document.getElementById("q-reset");
	searchInput = document.getElementById("q-search") as HTMLInputElement | null;
	clearBtn = document.getElementById("q-clear");

	const targetGrid=grid;
	// ── 取数据 ──
	// ⚠️ 不塞在页面 DOM 里：Astro 会把 <script> 移出 <main>，
	//    而 Swup 只替换 <main>，软导航后数据就不在 DOM 中了。
	//    改成 fetch 静态 JSON，模块内缓存，二次导航无请求。
	const retry=document.getElementById("q-load-retry") as HTMLButtonElement|null;
 if(retry){retry.onclick=()=>void initQuotes();retry.classList.add("hidden");}
 if (!allItems.length) {
		if (statusEl) statusEl.textContent = "正在加载语录…";
		try {
			const data = await loadQuoteData();
			allItems = sortQuoteReadingOrder((data.items || []).filter(it=>isCuratedQuoteId(it.id)));
			charNames = {...quoteRoleNames,...(data.charNames || {})};
		} catch (err) {
			console.error("[quotes] 数据加载失败", err);
			if (!targetGrid.isConnected || grid!==targetGrid) return;
			if (statusEl) statusEl.textContent = "暂时无法加载完整语录，当前展示馆藏预览。";
			targetGrid.setAttribute("aria-busy","false");
			retry?.classList.remove("hidden");
			return;   // ★ 不设 qInit 标记，下次导航会重试
		}
	}
	if (!allItems.length) {
		if (statusEl) statusEl.textContent = "语录数据为空";
		return;
	}

	if(!targetGrid.isConnected || grid!==targetGrid)return;
	// 数据就绪后才打标记
	grid.dataset.qInit = "1";
 revealedQuote="";
 bindQuoteSharing(id=>{const item=allItems.find(q=>q.id===canonicalQuoteId(id));if(!item||!isCuratedQuoteId(item.id)||!visibleQuote(item))return;return {id:item.id,text:item.text,charName:item.charName,provenanceLabel:provenanceLabel(item.provenance),attributionPending:quoteAttributionPending(item.provenance)};},url('/quotes/'));
 grid.setAttribute("aria-busy","false");
	document.querySelectorAll<HTMLButtonElement|HTMLSelectElement|HTMLInputElement>(".archive-quotes [data-quote-control]").forEach(el=>el.disabled=false);

	// 事件（全局只绑一次；都在 document 上，不受 <main> 替换影响）
	if (!bound) {
		bound = true;
  const modeChanged=()=>{revealedQuote="";if(isQuotePage()){state.page=1;render();}};
  window.addEventListener(SPOILER_CHANGE_EVENT,modeChanged);
  window.addEventListener("oregairu:progress-change",modeChanged);
  document.addEventListener("click",e=>{if((e.target as HTMLElement).closest("#q-spoiler-reveal")&&isQuotePage()&&state.quote){revealedQuote=state.quote;render();}});
  document.addEventListener("change",e=>{
   const field=e.target as HTMLSelectElement;
   if(!isQuotePage())return;
   if(field.id==="q-source-filter")state.source=provenanceFilter(field.value);
   else if(field.id==="q-char-select")state.char=field.value;
   else if(field.id==="q-theme-select")state.theme=field.value;
   else return;
   state.quote="";state.page=1;writeURL();render();
  });
  window.addEventListener("oregairu:auth",()=>{if(isQuotePage())void refreshFavorites();else{++favoriteEpoch;favoriteIds.clear();favoriteUser=null;}});
  window.addEventListener("oregairu:activity-changed",()=>{if(isQuotePage())void refreshFavorites(true)});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&isQuotePage())void refreshFavorites(true);});
  document.addEventListener("click",e=>{
   const fav=(e.target as HTMLElement).closest<HTMLButtonElement>("[data-qfav]");
   if(fav&&!fav.disabled&&isQuotePage())void favoriteQuote(fav.dataset.qfav||"");
  });

		document.addEventListener("click", (e) => {
			const t = e.target as HTMLElement;
			const btn = t.closest(".chip") as HTMLElement | null;
			if (!btn || !isQuotePage()) return;
			const parent = btn.parentElement;
			if (!parent) return;

			if (parent.id === "scope-filter") {
				state.scope = btn.dataset.scope || "all";
				state.quote="";
				if(state.scope==="favorites"&&favoriteState==="guest")window.dispatchEvent(new CustomEvent("oregairu:open-login"));
				if(state.scope==="favorites"&&favoriteState==="error")void refreshFavorites();
			} else {
				return;
			}
			state.page = 1;
			writeURL();
			render();
		});

		// 主角快捷入口与卡片署名统一使用相同的角色筛选，旧深链保持兼容。
		document.addEventListener("click", (e) => {
			const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("#char-filter [data-role],.archive-quotes [data-jump-char]");
			if (!btn || btn.disabled || !isQuotePage()) return;
			state.char = btn.dataset.role || btn.dataset.jumpChar || "all";
			state.quote="";state.page = 1;
			writeURL();
			render();
			if(btn.dataset.jumpChar)document.querySelector(".q-characters")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
		});

		// 分页
		document.addEventListener("click", (e) => {
			const btn = (e.target as HTMLElement).closest("#q-pager [data-page]") as HTMLButtonElement | null;
			if (!btn || btn.disabled) return;
			const p = parseInt(btn.dataset.page || "", 10);
			if (!p || p === state.page) return;
			state.page = p;
			writeURL();
			render();
			const el = document.getElementById("quote-grid");
			if (el) {
				const top = el.getBoundingClientRect().top + window.scrollY - 100;
				window.scrollTo({ top, behavior: "smooth" });
			}
		});

		// 搜索（防抖）
		let timer: number | undefined;
		document.addEventListener("input", (e) => {
			const el = e.target as HTMLInputElement;
			if (el.id !== "q-search") return;
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				if(!el.isConnected||!isQuotePage())return;
				state.q = el.value.trim();
				state.quote="";state.page = 1;
				writeURL();
				render();
			}, 180);
		});

		// 清除搜索
		document.addEventListener("click", (e) => {
			if (!(e.target as HTMLElement).closest("#q-clear")) return;
			if (searchInput) searchInput.value = "";
			state.q = "";
			state.quote="";
			state.page = 1;
			writeURL();
			render();
			searchInput?.focus();
		});

		// 重置全部
		document.addEventListener("click", (e) => {
			if ((e.target as HTMLElement).closest("#q-reset,#q-empty-reset")) resetAll();
		});

		// 前进/后退
		window.addEventListener("popstate", () => {
			if (!document.getElementById("quote-grid")) return;
			readURL();
			render();
		});
	}

	readURL();
	void refreshFavorites();
}
