type Scene = { id:string; title:string; desktop:string; large:string; mobile:string; thumb:string; workshop:string };
const KEY = "spring-hero-wallpaper-v1";
const INTERVAL = 12000;
export function wrapWallpaper(index:number, length:number) { return ((index % length) + length) % length; }
export function wallpaperAutoAllowed({ visible, hidden, panel, reduced, saveData, online, enabled }: {visible:boolean;hidden:boolean;panel:boolean;reduced:boolean;saveData:boolean;online:boolean;enabled:boolean}) {
	return enabled && visible && !hidden && !panel && !reduced && !saveData && online;
}
let activeRoot: HTMLElement | null = null;
let teardown: (() => void) | undefined;
export function initHeroWallpaper() {
	const root = document.querySelector<HTMLElement>("[data-wallpaper-gallery]");
	if (root === activeRoot) return;
	teardown?.(); activeRoot = root;
	if (!root) return;
	const scenes: Scene[] = JSON.parse(root.dataset.wallpapers || "[]");
	const frames = [...root.querySelectorAll<HTMLElement>("[data-wallpaper-frame]")];
	if (scenes.length < 2 || frames.length !== 2) return;
	const $ = <T extends HTMLElement = HTMLElement>(sel:string) => root.querySelector<T>(sel)!;
	const controls=$("[data-wallpaper-controls]"), panel=$("[data-wallpaper-panel]"), open=$("[data-wallpaper-open]"), auto=$("[data-wallpaper-auto]"), focus=$("[data-wallpaper-focus]"), exit=$("[data-wallpaper-exit]"), status=$("[data-wallpaper-status]");
	const mobile = matchMedia("(max-width:768px) and (orientation:portrait)");
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	const connection = (navigator as Navigator & {connection?: {saveData?:boolean;effectiveType?:string}}).connection;
	const restrained = () => Boolean(connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ""));
	let pref: {auto?:boolean; fixed?:string} = {};
	try { pref = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch {}
	let enabled = pref.auto ?? !mobile.matches;
	let idx=0, desired=0, front=0, generation=0, visible=false, disposed=false, focused=false, busy=false;
	let fadeTimer: ReturnType<typeof setTimeout> | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined, warmTimer: ReturnType<typeof setTimeout> | undefined;
	const controller = new AbortController();
	const on = (target:EventTarget,event:string,fn:EventListener) => target.addEventListener(event,fn,{signal:controller.signal});
	const source = (s:Scene) => mobile.matches ? s.mobile : (window.innerWidth*devicePixelRatio > 1500 ? s.large : s.desktop);
	const canAuto = () => !disposed && !busy && wallpaperAutoAllowed({visible,hidden:document.hidden,panel:!panel.hidden,reduced:reduced.matches,saveData:restrained(),online:navigator.onLine,enabled});
	const stop = () => {clearTimeout(timer);clearTimeout(warmTimer);};
	let warm: {url:string;image:HTMLImageElement;promise:Promise<HTMLImageElement>} | undefined;
	function preload(url:string, priority:"high"|"low" = "low") {
		if(warm?.url===url) return warm.promise;
		const image=new Image(); image.decoding="async"; image.fetchPriority=priority; image.src=url;
		const promise=image.decode().then(()=>image);
		warm={url,image,promise};
		promise.catch(()=>{if(warm?.image===image) warm=undefined;});
		return promise;
	}
	function save() { try { localStorage.setItem(KEY,JSON.stringify({auto:enabled,fixed:enabled?undefined:scenes[idx].id})); } catch {} }
	function renderAuto(){
		auto.setAttribute("aria-pressed",String(enabled && !reduced.matches && !restrained()));
		auto.title = reduced.matches || restrained() ? "减少动态效果或省流量模式下仅可手动切换" : "";
	}
	function schedule() {
		stop(); renderAuto();
		if(!canAuto())return;
		warmTimer=setTimeout(()=>{if(canAuto())preload(source(scenes[wrapWallpaper(idx+1,scenes.length)])).catch(()=>{});},2500);
		timer=setTimeout(()=>{if(canAuto())void switchTo(idx+1,false);},INTERVAL);
	}
	function renderSelection(){
		root.dataset.wallpaperScene=scenes[idx].id;
		$("[data-wallpaper-title]").textContent=scenes[idx].title;
		const count=String(idx+1).padStart(2,"0")+" / "+String(scenes.length).padStart(2,"0");
		$("[data-wallpaper-count]").textContent=count;open.setAttribute("aria-label","壁纸展柜 "+count+" · "+scenes[idx].title);
		(root.querySelector<HTMLAnchorElement>("[data-wallpaper-credit]")!).href="https://steamcommunity.com/sharedfiles/filedetails/?id="+scenes[idx].workshop;
		root.querySelectorAll<HTMLElement>("[data-wallpaper-select]").forEach((el,i)=>el.setAttribute("aria-pressed",String(i===idx)));
	}
	async function switchTo(next:number,manual:boolean,force=false){
		stop(); next=wrapWallpaper(next,scenes.length); desired=next;
		if(manual){enabled=false;renderAuto();}
		const token=++generation;
		if(next===idx && !force){busy=false;if(manual)save();schedule();return;}
		busy=true;
		try {
			const image=await preload(source(scenes[next]),manual?"high":"low");
			if(disposed || token!==generation)return;
			clearTimeout(fadeTimer);
			const previous=frames[front], incoming=frames[1-front];
			image.className="hero-full-img"; image.alt=scenes[next].title;
			incoming.classList.remove("is-current");
			incoming.replaceChildren(image);
			void incoming.offsetWidth;
			// Keep the old image fully opaque behind the incoming one; no blank frame.
			incoming.style.zIndex="1";
			previous.style.zIndex="0";
			incoming.setAttribute("aria-hidden","false");
			previous.setAttribute("aria-hidden","true");
			incoming.classList.add("is-current");
			front=1-front; idx=next; renderSelection();
			if(manual){save();status.textContent="已切换至 "+scenes[idx].title;}
			fadeTimer=setTimeout(()=>{if(disposed||frames[front]!==incoming||idx!==next)return;previous.classList.remove("is-current");previous.replaceChildren();incoming.style.zIndex="0";},reduced.matches?0:680);
		} catch {
			if(!disposed && token===generation && manual)status.textContent="壁纸加载失败，已保留当前画面。";
		} finally {
			if(!disposed && token===generation){busy=false;desired=idx;schedule();}
		}
	}
	function closePanel(){panel.hidden=true;open.setAttribute("aria-expanded","false");schedule();}
	function alignHero(){
		const top=Math.max(0,root.getBoundingClientRect().top+window.scrollY);
		if(Math.abs(window.scrollY-top)>2)window.scrollTo({top,behavior:"instant"});
	}
	function setFocus(value:boolean){
		focused=value;
		root.dataset.wallpaperFocus=String(value);
		if(value)document.documentElement.dataset.heroWallpaperFocus="true";
		else delete document.documentElement.dataset.heroWallpaperFocus;
		focus.setAttribute("aria-pressed",String(value));exit.hidden=!value;
		focus.lastChild && (focus.title=value?"退出纯享":"进入纯享");
		if(value){closePanel();alignHero();exit.focus({preventScroll:true});}
	}
	on(open,"click",()=>{
		if(!panel.hidden){closePanel();return;}
		stop();alignHero();panel.hidden=false;open.setAttribute("aria-expanded","true");
		panel.querySelectorAll<HTMLImageElement>("img[data-src]").forEach(img=>{img.src=img.dataset.src!;delete img.dataset.src;});
	});
	on($("[data-wallpaper-close]"),"click",()=>{closePanel();open.focus()});
	on($("[data-wallpaper-prev]"),"click",()=>void switchTo(desired-1,true));
	on($("[data-wallpaper-next]"),"click",()=>void switchTo(desired+1,true));
	root.querySelectorAll<HTMLButtonElement>("[data-wallpaper-select]").forEach((btn,i)=>on(btn,"click",()=>{void switchTo(i,true);closePanel();open.focus();}));
	on(auto,"click",()=>{if(reduced.matches||restrained()){status.textContent="当前系统启用了减少动态效果或省流量模式，可手动切换。";return;} enabled=!enabled;save();schedule();status.textContent=enabled?"自动轮播已开启":"自动轮播已暂停";});
	on(focus,"click",()=>setFocus(!focused));
	on(exit,"click",()=>{setFocus(false);open.focus()});
	on(document,"keydown",((e:KeyboardEvent)=>{if(focused&&panel.hidden&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();void switchTo(desired+(e.key==="ArrowRight"?1:-1),true);return;}if(e.key!=="Escape")return;if(focused){setFocus(false);open.focus();}else if(!panel.hidden){closePanel();open.focus();}}) as EventListener);
	on(document,"pointerdown",((e:PointerEvent)=>{if(!panel.hidden && !controls.contains(e.target as Node))closePanel();}) as EventListener);
	on(document,"visibilitychange",schedule);
	on(window,"online",schedule);on(window,"offline",schedule);
	on(reduced,"change",schedule);
	on(mobile,"change",()=>{warm=undefined;void switchTo(idx,false,true);});
	const observer=new IntersectionObserver(entries=>{visible=entries[0]?.intersectionRatio>=.35;if(!visible){if(focused)setFocus(false);if(!panel.hidden)closePanel();}schedule();},{threshold:[0,.35]});
	observer.observe(root);
	controls.hidden=false;
	renderAuto();
	if(!enabled && pref.fixed){const selected=scenes.findIndex(s=>s.id===pref.fixed);if(selected>0)void switchTo(selected,false);}
	teardown=()=>{disposed=true;stop();clearTimeout(fadeTimer);generation++;observer.disconnect();controller.abort();if(focused)setFocus(false);warm=undefined;};
}
