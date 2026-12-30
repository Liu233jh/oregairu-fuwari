import { url } from "../utils/url-utils";
import {loadQuoteData} from "./quote-data";
import {canonicalQuoteId,isCuratedQuoteId,sortCuratedItems} from "./quote-curation";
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

import {provenanceLabel, provenanceStatus, provenanceFilter, countProvenance, sourceDetails, sourceLink, type QuoteItem, type ProvenanceFilter} from "./quote-provenance";

type State = { scope: string; char: string; theme: string; q: string; page: number; quote: string; source: ProvenanceFilter };

const favoriteIds = new Set<string>();
const busyIds = new Set<string>();
let favoriteUser: number | null = null;
let favoriteState: "loading" | "guest" | "ready" | "error" = "loading";
let favoriteEpoch = 0;
let favoriteNotice = "";
function isQuotePage() { return !!grid?.isConnected && document.getElementById("quote-grid")===grid; }
function setFavoriteNotice(value: string){ favoriteNotice=value; if(isQuotePage()) render(); }
async function refreshFavorites(){
 const epoch=++favoriteEpoch;
 favoriteUser=null;favoriteIds.clear();busyIds.clear();favoriteState="loading";favoriteNotice="";
 if(isQuotePage()) render();
 try{
  const response=await fetch("/api/quote-favorites",{cache:"no-store"});
  const data=await response.json();
  if(epoch!==favoriteEpoch)return;
  if(response.status===401){favoriteState="guest";}
  else if(response.ok && typeof data.userId==="number" && Array.isArray(data.ids)){
   favoriteUser=data.userId; data.ids.forEach((id: unknown)=>{if(typeof id==="string")favoriteIds.add(id)});
   favoriteState="ready";
  }else favoriteState="error";
 }catch{if(epoch!==favoriteEpoch)return;favoriteState="error";}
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
 busyIds.add(id); if(isQuotePage())render();
 try{
  const response=await fetch("/api/quote-favorites",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,active,userId:user})});
  const data=await response.json();
  if(epoch!==favoriteEpoch)return;
  if(response.status===401||response.status===409||(data.userId!==user && response.ok)){void refreshFavorites();return;}
  if(!response.ok||data.id!==id||data.active!==active)throw Error("save failed");
  if(active)favoriteIds.add(id);else favoriteIds.delete(id);
  window.dispatchEvent(new CustomEvent("oregairu:activity-changed"));
  favoriteNotice=active?"已收藏 · 已同步至账户":"已取消收藏";
 }catch{if(epoch===favoriteEpoch)favoriteNotice="收藏操作未能确认，请稍后刷新重试。";}
 finally{if(epoch===favoriteEpoch){busyIds.delete(id);if(isQuotePage())render();}}
}
const PAGE_SIZE = 24;

let bound = false;
let state: State = { scope: "all", char: "all", theme: "all", q: "", page: 1, quote: "", source: "all" };
let allItems: QuoteItem[] = [];
let charNames: Record<string, string> = {};

let grid: HTMLElement | null = null;
let emptyBox: HTMLElement | null = null;
let pager: HTMLElement | null = null;
let statusEl: HTMLElement | null = null;
let resetBtn: HTMLElement | null = null;
let searchInput: HTMLInputElement | null = null;
let clearBtn: HTMLElement | null = null;

function escapeHtml(s: string) {
	return s.replace(/[&<>"']/g, (c) =>
		({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
	);
}

function highlight(text: string, kw: string) {
	const safe = escapeHtml(text);
	if (!kw) return safe;
	const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return safe.replace(new RegExp(escaped, "gi"), (m) => `<mark class="q-mark">${m}</mark>`);
}

function readURL() {
	const p = new URLSearchParams(location.search);
	state.scope = p.get("scope") === "favorites" ? "favorites" : "all";
	state.quote = canonicalQuoteId(p.get("quote") || "");
	state.source = provenanceFilter(p.get("source"));
	if(state.source==="duplicate"||state.source==="paraphrase")state.source="all";
	state.char = p.get("char") || "all";
	state.theme = p.get("theme") || "all";
	state.q = p.get("q") || "";
	state.page = Math.max(1, parseInt(p.get("page") || "1", 10) || 1);
	if (searchInput) searchInput.value = state.q;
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
	history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

function filtered(): QuoteItem[] {
	const kw = state.q.trim().toLowerCase();
	return allItems.filter((it) => {
		if (state.scope === "featured" && !it.featured) return false;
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

function sourceMarkup(it: QuoteItem) {
 const p=it.provenance,status=provenanceStatus(p),link=sourceLink(p);
 const details=status==="verified"?sourceDetails(p):status==="edition"?(p?.location||"译本已核"):"原典暂未定位 · 旧录入归属待核";
 const brief=escapeHtml(details);
 return '<div class="q-source"><span class="q-source-detail">'+(link?'<a href="'+escapeHtml(link)+'" target="_blank" rel="noopener noreferrer">'+brief+' ↗</a>':brief)+'</span>'+
 (p?.reason?'<details class="q-proof"><summary>核对说明</summary><span>'+escapeHtml([status==='edition'?p.sourceLabel:'',p.reason].filter(Boolean).join(' · '))+'</span></details>':'')+'</div>';
}
const shelfInfo={
 verified:{code:"01 / OFFICIAL SOURCES",title:"官方出处",caption:"公开原典可追溯 · 具体来源见卡片"},
 edition:{code:"02 / CHECKED EDITIONS",title:"译本核对",caption:"与现有民间译本或异译对照 · 非官方中译认证"},
 pending:{code:"03 / CURATED NOTES",title:"待核精选",caption:"经过内容筛选 · 出处和归属仍需回查"},
} as const;
function cardMarkup(it:QuoteItem,kw:string){
 const status=provenanceStatus(it.provenance),verified=status==="verified"||status==="edition";
 return `<blockquote class="quote-card" data-char="${escapeHtml(it.char)}" data-tier="${status}">
 <div class="q-card-top"><span class="q-source-badge" data-status="${status}">${provenanceLabel(it.provenance)}</span><span class="q-number">NO. ${String(it.i).padStart(3,"0")}</span></div>
 <p>「${highlight(it.text,kw)}」</p>
 <footer><button class="q-char q-char-btn" data-jump-char="${escapeHtml(it.char)}" title="筛选角色">—— ${escapeHtml(it.charName)}</button>${!verified?'<span class="q-attribution">归属待核</span>':""}
 ${it.themes?.length?`<span class="q-meta">${escapeHtml(it.themes.slice(0,2).join(" · "))}</span>`:""}</footer>
 <div class="q-card-actions">${sourceMarkup(it)}${favoriteMarkup(it)}</div></blockquote>`;
}
function favoriteMarkup(it:QuoteItem){
 const active=favoriteIds.has(it.id),busy=busyIds.has(it.id)||favoriteState==="loading";
 return '<button type="button" class="q-fav-btn" data-qfav="'+escapeHtml(it.id||"")+'" aria-pressed="'+active+'" '+(busy||!it.id?"disabled":"")+' title="'+(favoriteState==="guest"?"登录后收藏并同步":"收藏语录")+'">'+(busy?"…":active?"★ 已收藏":"☆ 收藏")+'</button>';
}
function render() {
	if (!grid?.isConnected) return;
	const focusedFavorite=(document.activeElement as HTMLElement|null)?.dataset.qfav;
	const list = filtered();
	const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
	if (state.page > totalPages && (state.scope!=="favorites"||favoriteState==="ready")) state.page = totalPages;

	const start = (state.page - 1) * PAGE_SIZE;
	const pageItems = list.slice(start, start + PAGE_SIZE);
	const kw = state.q.trim();

	grid.innerHTML=(["verified","edition","pending"] as const).map(tier=>{
  const entries=pageItems.filter(it=>provenanceStatus(it.provenance)===tier);
  if(!entries.length)return "";
  const info=shelfInfo[tier];
  return `<section class="q-shelf" data-tier="${tier}"><header class="q-shelf-heading"><div><span>${info.code}</span><h2>${info.title}</h2></div><small>${info.caption}</small></header><div class="q-shelf-grid">${entries.map(it=>cardMarkup(it,kw)).join("")}</div></section>`;
 }).join("");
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
	const cond = parts.length ? ` · 已筛选：${parts.join(" + ")}` : "";
	if (statusEl) {
		statusEl.textContent = list.length
			? `共 ${list.length} 条${cond}${totalPages > 1 ? ` · 第 ${state.page}/${totalPages} 页` : ""}`
			: "没有匹配结果";
	}
	resetBtn?.classList.toggle("hidden", parts.length === 0);
	clearBtn?.classList.toggle("hidden", !kw);

	const sourceSelect=document.getElementById("q-source-filter") as HTMLSelectElement|null;
 if(sourceSelect){
  const counts=countProvenance(allItems);
  sourceSelect.value=state.source;
  for(const option of Array.from(sourceSelect.options)){
   const filter=provenanceFilter(option.value);
   option.textContent=filter==="all"?"全部出处":(filter==="pending"?"待核精选":filter==="verified"?"官方已核":"译本已核")+" ("+counts[filter]+")";
  }

 }
 const favCount=document.getElementById("q-fav-count");
 const activeFavs=[...favoriteIds].filter(isCuratedQuoteId).length;
 if(favCount)favCount.textContent=favoriteState==="ready"?String(activeFavs):"";
 const favStatus=document.getElementById("q-fav-status");
 if(favStatus)favStatus.textContent=favoriteNotice|| (favoriteState==="ready"?(favoriteIds.size>activeFavs?"收藏已同步；历史条目可在个人中心管理。":"收藏已与本账户同步。"):favoriteState==="loading"?"正在读取收藏…":favoriteState==="guest"?"登录后，收藏将同步至个人中心。":"暂时无法读取收藏，点击收藏重试。");
 const emptyText=document.getElementById("q-empty-text");
 if(emptyText) emptyText.textContent=state.quote&&!isCuratedQuoteId(state.quote)?"这条历史语录已移出公开展柜。":state.scope==="favorites" ? favoriteState==="loading"?"正在读取收藏…":favoriteState==="guest"?"登录后即可查看自己的语录收藏。":favoriteState==="error"?"收藏暂时无法读取，请重试。":favoriteIds.size?"没有符合筛选条件的收藏；已移出的旧收藏可在个人中心管理。":"还没有收藏语录，点击卡片上的☆开始收藏。":"没有符合条件的语录";
 renderPager(totalPages);

	document.querySelectorAll("#scope-filter .chip").forEach((b) => {
		b.classList.toggle("active", ((b as HTMLElement).dataset.scope || "all") === state.scope);
	});
	const roleSelect=document.getElementById("q-char-select") as HTMLSelectElement|null;
 if(roleSelect)roleSelect.value=state.char;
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
	if (!allItems.length) {
		if (statusEl) statusEl.textContent = "正在加载语录…";
		try {
			const data = await loadQuoteData();
			allItems = sortCuratedItems((data.items || []).filter(it=>isCuratedQuoteId(it.id)));
			charNames = data.charNames || {};
		} catch (err) {
			console.error("[quotes] 数据加载失败", err);
			if (statusEl) statusEl.textContent = "语录数据加载失败：" + String((err as Error).message || err);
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

	// 事件（全局只绑一次；都在 document 上，不受 <main> 替换影响）
	if (!bound) {
		bound = true;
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
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&isQuotePage()&&!busyIds.size)void refreshFavorites();});
  document.addEventListener("click",e=>{
   const fav=(e.target as HTMLElement).closest<HTMLButtonElement>("[data-qfav]");
   if(fav&&!fav.disabled&&isQuotePage())void favoriteQuote(fav.dataset.qfav||"");
  });

		document.addEventListener("click", (e) => {
			const t = e.target as HTMLElement;
			const btn = t.closest(".chip") as HTMLElement | null;
			if (!btn) return;
			const parent = btn.parentElement;
			if (!parent) return;

			if (parent.id === "scope-filter") {
				state.scope = btn.dataset.scope || "all";
				state.quote="";
				if(state.scope==="favorites"&&favoriteState==="guest")window.dispatchEvent(new CustomEvent("oregairu:open-login"));
				if(state.scope==="favorites"&&favoriteState==="error")void refreshFavorites();
			} else if (parent.id === "char-filter") {
				state.char = btn.dataset.char || "all";
			} else if (parent.id === "theme-filter") {
				state.theme = btn.dataset.theme || "all";
			} else {
				return;
			}
			state.page = 1;
			writeURL();
			render();
		});

		// 点卡片上的角色名 → 筛选该角色
		document.addEventListener("click", (e) => {
			const btn = (e.target as HTMLElement).closest("[data-jump-char]") as HTMLElement | null;
			if (!btn || !document.getElementById("quote-grid")) return;
			state.char = btn.dataset.jumpChar || "all";
			state.quote="";state.page = 1;
			writeURL();
			render();
			window.scrollTo({ top: 0, behavior: "smooth" });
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
	render();
	void refreshFavorites();
}
