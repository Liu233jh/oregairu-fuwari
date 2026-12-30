/**
 * 全局页面初始化调度器
 *
 * ⚠️ 为什么需要它：
 *   fuwari 用 Swup（@swup/astro）做软导航。Swup 只替换 <main id="swup-container">，
 *   而 Astro 会把 <script> 提升到 <main> 之外 —— 所以页面内的脚本在软导航后
 *   【不会重新执行】。结果是：从主页点「雪乃」进去，Live2D 卡在加载中；
 *   点「语录」进去，语录列表是空的。必须 Ctrl+F5 才行。
 *
 *   解法：把页面逻辑抽成幂等模块，在每次 swup:page:view 时重新调用。
 *   document 上的监听器不会随 <main> 被替换而消失，所以调度器一直在。
 */

let live2dMod:any=null;
let quoteModule: Promise<typeof import("./quotes-page")> | null = null;
import { initHeroWallpaper } from "./hero-wallpaper";
import { initHeroTyping } from "./hero-typing";
import { initImageCohorts } from "./image-cohorts";
import { initHeroScroll } from "./hero-scroll";

let scheduled = false;
let dispatchVersion = 0;
// Swup emits content:replace, page:view and popstate. Only a replacement
// of the actual main DOM requires remounting the page-owned controllers.
let initializedMain: HTMLElement | null | undefined;

async function dispatch() {
	const main = document.querySelector<HTMLElement>("main");
	if (main === initializedMain) return;
	initializedMain = main;
	initImageCohorts();
	const version = ++dispatchVersion;
	const root = document.querySelector('.l2d-console:not([data-layout-preview="true"])');
	// Live2D owns the root; repeated Swup events for identical DOM must not
	// destroy its canvas. Unmount immediately on navigation away.
	if (!root) live2dMod?.destroyLive2D();
	else if (live2dMod) live2dMod.initLive2D();
	else {
		import("./live2d-page").then(m=>{
			live2dMod = m;
			if (document.querySelector('.l2d-console:not([data-layout-preview="true"])') === root) m.initLive2D();
		}).catch(err=>console.error("[page-init] live2d",err));
	}
	initHeroWallpaper();
	// Both init functions clean up the previously bound node themselves.
	initHeroTyping();
	initHeroScroll();
	if (document.getElementById("quote-grid")) {
		try {
			quoteModule ??= import("./quotes-page").catch(e=>{quoteModule=null;throw e});
			const m=await quoteModule;
			if(version===dispatchVersion) await m.initQuotes();
		} catch(err) {
			// Permit retry after a failed module import, without invalidating a newer page.
			if (version === dispatchVersion) initializedMain = undefined;
			console.error("[page-init] quotes",err);
		}
	}
}

/**
 * 防抖：Swup 一次导航会触发多个事件
 *
 * ⚠️ 不要用 requestAnimationFrame —— 页面在后台标签页时 rAF 不触发，
 *    会导致软导航后初始化代码永远不跑（表现为「必须刷新才生效」）。
 *    用 setTimeout 才可靠。
 */
function schedule() {
	if (scheduled) return;
	scheduled = true;
	setTimeout(() => {
		scheduled = false;
		dispatch().catch((err) => console.error("[page-init]", err));
	}, 0);
}

function boot() {
	// 首次直接访问：等 DOM 就绪
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", schedule);
	} else {
		schedule();
	}

	// Swup 软导航：内容替换完成后触发
	document.addEventListener("swup:page:view", schedule);

	// 兜底：某些 Swup 版本/配置下 content:replace 更早，也监听上
	document.addEventListener("swup:content:replace", schedule);

	// 浏览器前进/后退
	window.addEventListener("popstate", schedule);
}

// 悬停/触摸角色链接即预热运行时+模型，点进去时已在缓存里
const warmed = new Set<string>();
const runtimeWarmed = new Set<string>();
function warmLive2D(href: string) {
	// The unified stage owns its own near-viewport loading and role selection.
	if (document.querySelector('.l2d-console[data-selectable="true"]')) return;
	const connection = (navigator as any).connection;
	if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || "")) return;
	const map: Record<string,string> = { "/character/":"yukino", "/yui/":"yui", "/iroha/":"iroha" };
	const key = Object.keys(map).find(k => href.endsWith(k));
	if (!key || warmed.has(key)) return;
	warmed.add(key);
	const base = href.slice(0, -key.length);
	const name = map[key];
	for (const src of ["pixi.min.js","live2dcubismcore.min.js","cubism4.min.js"]) {
		const href=`${base}/live2d/runtime/${src}`;
		if (runtimeWarmed.has(href)) continue;
		runtimeWarmed.add(href);
		const l=document.createElement("link"); l.rel="preload"; l.as="script"; l.href=href; l.setAttribute("fetchpriority","low"); document.head.appendChild(l);
	}
	const model=`${base}/live2d/models/${name}/${name}_seihuku.model3.json`;
	fetch(model,{priority:"low"} as RequestInit).then(r=>r.json()).then(j=>{
		const dir=model.slice(0, model.lastIndexOf("/")+1);
		const files=[j?.FileReferences?.Moc, ...(j?.FileReferences?.Textures||[])].filter(Boolean);
		for (const f of files) fetch(dir+f,{priority:"low"} as RequestInit).catch(()=>{});
	}).catch(()=>{});
}
let warmTimer:ReturnType<typeof setTimeout>|undefined;
document.addEventListener("pointerover", (e)=>{ const a=(e.target as HTMLElement).closest?.("a"); if(warmTimer!==undefined)clearTimeout(warmTimer); if(a)warmTimer=setTimeout(()=>warmLive2D(a.href),180); }, {passive:true});
document.addEventListener("pointerout",()=>{if(warmTimer!==undefined)clearTimeout(warmTimer)},{passive:true});
document.addEventListener("touchstart", (e)=>{ const a=(e.target as HTMLElement).closest?.("a"); if(a) warmLive2D(a.href); }, {passive:true});

boot();
