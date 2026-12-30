import type { SceneEffect, EffectHandle } from "./hero-scene-effects.ts";
import { wallpaperMediaUrl } from "./wallpaper-media.ts";
type Scene = { id:string; title:string; desktop:string; large:string; ultra?:string; desktopWidth?:number; largeWidth?:number; ultraWidth?:number; mobile:string; thumb:string; workshop:string; motion?:string; motionMobile?:string; motionCompat?:string; mobileTreatment?:string; mobilePosition?:number; effect?:SceneEffect; motionSeconds?:number };
// MP4 and WebM are native browser alternatives; no player library or GPU requirement.
export function chooseWallpaperVideo(scene:Pick<Scene,"motion"|"motionMobile"|"motionCompat">,portrait:boolean,mp4:boolean,webm:boolean){
 const primary=portrait&&scene.motionMobile?scene.motionMobile:scene.motion;
 return mp4&&primary?primary:webm&&scene.motionCompat?scene.motionCompat:undefined;
}
// Select the real source resolution for the cover rather than enlarging a landscape thumbnail.
export function chooseWallpaperImage(scene:Pick<Scene,"desktop"|"large"|"ultra"|"mobile"|"mobileTreatment"|"desktopWidth"|"largeWidth">,portrait:boolean,fullView:boolean,width:number,height:number,dpr:number){
 if(portrait&&!(fullView&&scene.mobileTreatment==="cover"))return scene.mobile;
 const required=(fullView?Math.min(width,height*16/9):Math.max(width,height*16/9))*Math.min(Math.max(dpr,1),2);
 return required>(scene.largeWidth??2560)&&scene.ultra?scene.ultra:required>(scene.desktopWidth??1920)?scene.large:scene.desktop;
}
// Never cover a sharp poster with an enlarged, low-resolution decoded frame.
export function wallpaperFrameAdequate(w:number,h:number,boxW:number,boxH:number,fit:"cover"|"contain") {
 if(!w||!h||!boxW||!boxH)return false;
 const portrait=h>w;
 if(portrait?(w<720||h<1280):(w<1280||h<720))return false;
 const scale=fit==="contain"?Math.min(boxW/w,boxH/h):Math.max(boxW/w,boxH/h);
 return scale<=1.20;
}
const KEY = "spring-hero-wallpaper-v2"; // New default: original Sakura on every home entry.
const INTERVAL = 12000;
const RETRY_INTERVAL = 2500;
export function wrapWallpaper(index:number, length:number) { return ((index % length) + length) % length; }
export function wallpaperAutoAllowed({ visible, hidden, panel, reduced, saveData, online, enabled }: {visible:boolean;hidden:boolean;panel:boolean;reduced:boolean;saveData:boolean;online:boolean;enabled:boolean}) {
	return enabled && visible && !hidden && !panel && !reduced && !saveData && online;
}
export function wallpaperMotionAllowed({ visible, hidden, panel, reduced, saveData, online, enabled, busy, hasMotion }: {
 visible:boolean;hidden:boolean;panel:boolean;reduced:boolean;saveData:boolean;online:boolean;enabled:boolean;busy:boolean;hasMotion:boolean
}) {
 return enabled && hasMotion && visible && !busy && !hidden && !panel && !reduced && !saveData && online;
}
let activeRoot: HTMLElement | null = null;
let teardown: (() => void) | undefined;
export function initHeroWallpaper() {
	const nextRoot = document.querySelector<HTMLElement>("[data-wallpaper-gallery]");
	if (nextRoot === activeRoot) return;
	teardown?.(); activeRoot = nextRoot;
	if (!nextRoot) return;
	const root:HTMLElement=nextRoot;
	const scenes: Scene[] = JSON.parse(root.dataset.wallpapers || "[]");
	const frames = [...root.querySelectorAll<HTMLElement>("[data-wallpaper-frame]")];
	if (scenes.length < 2 || frames.length !== 2) return;
	const $ = <T extends HTMLElement = HTMLElement>(sel:string) => root.querySelector<T>(sel)!;
	const controls=$("[data-wallpaper-controls]"), panel=$("[data-wallpaper-panel]"), open=$("[data-wallpaper-open]"), auto=$("[data-wallpaper-auto]"), focus=$("[data-wallpaper-focus]"), exit=$("[data-wallpaper-exit]"), status=$("[data-wallpaper-status]");
	const motionToggle=$("[data-wallpaper-motion]"), motionHint=$("[data-wallpaper-motion-hint]"), stack=$(".hero-wallpaper-stack");
	const mobile = matchMedia("(max-width:768px) and (orientation:portrait)");
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	const connection = (navigator as Navigator & {connection?: EventTarget & {saveData?:boolean;effectiveType?:string}}).connection;
	const restrained = () => Boolean(connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || ""));
	// Explicitly chosen effects may use lightweight local assets even on a slow connection.
 const slowConnection=()=>Boolean(restrained()||connection?.effectiveType==="3g");
	let pref: {auto?:boolean; motion?:boolean;reduceOverride?:boolean} = {};
	try { pref = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch {}
	let enabled = pref.auto === true; // carousel only by explicit choice
	let reducedOverride=Boolean(pref.reduceOverride&&reduced.matches);
 let motionEnabled = pref.motion !== false && (!reduced.matches||reducedOverride);
	let idx=0, desired=0, front=0, generation=0, visible=false, disposed=false, focused=false, busy=false;
	let fadeTimer: ReturnType<typeof setTimeout> | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined, warmTimer: ReturnType<typeof setTimeout> | undefined;
	let autoCursor: number | undefined, autoFailures=0;
	const resetAutoCursor=()=>{autoCursor=undefined;autoFailures=0;};
	const nextAuto=()=>autoCursor??wrapWallpaper(idx+1,scenes.length);
	const controller = new AbortController();
	const on = (target:EventTarget,event:string,fn:EventListener) => target.addEventListener(event,fn,{signal:controller.signal});
	const source = (s:Scene) => wallpaperMediaUrl(chooseWallpaperImage(s,mobile.matches,focused,Math.max(root.clientWidth,1),Math.max(root.clientHeight,1),devicePixelRatio));
	const canAuto = () => !disposed && !busy && wallpaperAutoAllowed({visible,hidden:document.hidden,panel:!panel.hidden,reduced:reduced.matches,saveData:restrained(),online:navigator.onLine,enabled});
	const stop = () => {clearTimeout(timer);clearTimeout(warmTimer);timer=undefined;warmTimer=undefined;};
 let video: HTMLVideoElement | undefined, videoScene="", failedScene="";
 let effects:EffectHandle|undefined,effectScene="",effectGeneration=0,highQuality=false;
 let videoResume:{scene:string;src:string;time:number}|undefined;
 let motionTimer: ReturnType<typeof setTimeout> | undefined, videoDeadline:ReturnType<typeof setTimeout>|undefined;
 let videoEvents:AbortController|undefined;
 type MotionState="off"|"paused"|"loading"|"playing"|"interactive"|"tap"|"error";
 let motionState:MotionState="off",stateDetail="";
 const indicator=$("[data-wallpaper-indicator]"),retry=$("[data-wallpaper-retry]"),quality=$("[data-wallpaper-quality]");
 function state(value:MotionState,detail=""){
  if(motionState===value&&stateDetail===detail&&root.dataset.wallpaperMotionState===value)return;
  motionState=value;stateDetail=detail;root.dataset.wallpaperMotionState=value;
  const labels:Record<MotionState,string>={off:"",paused:"已暂停",loading:"加载动效…",playing:"动态",interactive:"触摸互动",tap:"点击播放",error:"动效未就绪"};
  indicator.textContent=labels[value];indicator.hidden=value==="off"||value==="tap"||value==="error";
  retry.hidden=value!=="tap"&&value!=="error";retry.textContent=value==="tap"?"▶ 点击播放":"↻ 重试动效";
  retry.title=detail||labels[value];indicator.title=detail||labels[value];
  renderMotion();
 }
 const canMotion=()=>!disposed && failedScene!==scenes[idx].id && wallpaperMotionAllowed({visible,hidden:document.hidden,panel:!panel.hidden,reduced:reduced.matches&&!reducedOverride,saveData:false,online:navigator.onLine,enabled:motionEnabled,busy,hasMotion:!!(scenes[idx].motion || scenes[idx].effect)});
 function renderMotion(){
  root.dataset.wallpaperMotionEnabled=String(motionEnabled);
  motionToggle.setAttribute("aria-pressed",String(motionEnabled));
  quality.hidden=scenes[idx].effect!=="sea";quality.setAttribute("aria-pressed",String(highQuality));quality.textContent=highQuality?"高画质 · WebGL（点击恢复轻量）":"轻量画质 · CPU（点击尝试高画质）";
  motionHint.textContent=!motionEnabled?(reduced.matches?"系统已启用减少动态；若手动开启，将使用轻量模式。":"已关闭动效；开启后即刻播放当前壁纸。"):stateDetail|| (motionState==="loading"?"正在加载动效，原图始终保留。":motionState==="tap"?"系统阻止自动播放，点右上角播放即可。":motionState==="error"?"动效未加载成功，已保留原图。":scenes[idx].effect==="ensemble"?"移动鼠标或轻触屏幕，樱花会留下轨迹。":scenes[idx].effect==="sea"?"海面轻微波动，人物原画保持清晰。":"关闭展柜后播放；离开首屏即释放资源。");
 }
 function disposeEffect(){effectGeneration++;if(effects){effects.dispose();effects=undefined;effectScene="";}}
 function suspendMotion(release=false,preserve=false){
  clearTimeout(motionTimer);clearTimeout(videoDeadline);disposeEffect();
  if(!video){if(release&&!preserve)videoResume=undefined;return;}
  video.classList.remove("is-playing");
  video.pause();
  if(release){
   if(preserve&&video.currentTime>0)videoResume={scene:videoScene,src:video.getAttribute("src")||"",time:video.currentTime};else if(!preserve)videoResume=undefined;
   videoEvents?.abort();videoEvents=undefined;video.removeAttribute("src");video.load();video.remove();video=undefined;videoScene="";
  }
 }
 function startMotion(){
  clearTimeout(motionTimer);
  if(!canMotion()){
   const inactive=!visible||document.hidden||!navigator.onLine;
   const invalid=Boolean(video && videoScene!==scenes[idx].id)||!motionEnabled||reduced.matches&&!reducedOverride;
   suspendMotion(inactive||invalid,inactive&&!invalid);
   if(!motionEnabled)state("off");
   else if(busy)state("loading","正在切换壁纸…");
   else if(failedScene!==scenes[idx].id)state("paused",!navigator.onLine?"网络离线；原图仍可浏览。":"展柜打开或首屏不可见，已暂停。");
   return;
  }
  const scene=scenes[idx];
  if(scene.effect){
   if(video)suspendMotion(true);
   if(effects && effectScene===scene.id){effects.refresh();return;}
   disposeEffect();
   // Restore the owner's original 26 CSS petals, not the approximate Canvas particles.
   if(scene.effect==="sakura"){
    root.dataset.wallpaperEffectActive="sakura";effectScene=scene.id;
    effects={refresh:()=>{},dispose:()=>{delete root.dataset.wallpaperEffectActive;}};
    state("playing","原版樱花飘落 · 轻量 CSS 动效。");return;
   }
   state("loading");const token=effectGeneration;
   motionTimer=setTimeout(async()=>{
    if(!canMotion() || scenes[idx].id!==scene.id||token!==effectGeneration)return;
    try{
     const {createHeroSceneEffect}=await import("./hero-scene-effects.ts");
     if(!canMotion()||scenes[idx].id!==scene.id||token!==effectGeneration)return;
     effects=createHeroSceneEffect(root,scene.effect!,{image:()=>frames[front].querySelector("img"),allowGpu:highQuality,
      onState:(value,detail)=>{if(!disposed&&scenes[idx].id===scene.id&&token===effectGeneration){
       if(root.dataset.wallpaperEffectFallback==="software"&&highQuality){highQuality=false;renderMotion();}
       if(value==="error"){failedScene=scene.id;queueMicrotask(()=>{if(token===effectGeneration)disposeEffect();});}
       state(value,detail);
      }}});
     effectScene=scene.id;
    }catch{if(token!==effectGeneration)return;failedScene=scene.id;delete root.dataset.wallpaperEffectActive;state("error","设备无法启动该动效，已保留原图。");}
   },40);
   return;
  }
  disposeEffect();
  if(video && videoScene!==scene.id)suspendMotion(true);
  if(video && videoScene===scene.id){
   const current=video;
   if(current.paused)void current.play().catch((e)=>{if(e?.name!=="AbortError"&&video===current&&canMotion()){failedScene=scene.id;suspendMotion(true);state("tap","浏览器需要手动点击播放。");}});
   return;
  }
  // Start within the user's click handler; iOS may reject delayed autoplay.
  // Keep the still visible until a decoded frame actually plays.
  const current=document.createElement("video");
  current.className="hero-wallpaper-motion";current.dataset.scene=scene.id;current.setAttribute("aria-hidden","true");
  current.muted=true;current.defaultMuted=true;current.playsInline=true;current.loop=true;
  current.setAttribute("muted","");current.setAttribute("playsinline","");current.setAttribute("webkit-playsinline","");
  current.preload="metadata";current.autoplay=true;current.disablePictureInPicture=true;
  video=current;videoScene=scene.id;state("loading");
  const events=new AbortController();videoEvents=events;
  const listen=(type:string,fn:EventListener)=>current.addEventListener(type,fn,{signal:events.signal});
  const fail=(kind:"tap"|"error",detail:string)=>{if(video!==current)return;failedScene=scene.id;suspendMotion(true);state(kind,detail);};
  const show=()=>{if(video!==current||!canMotion()||current.paused||current.readyState<2)return;const fit=getComputedStyle(current).objectFit==="contain"?"contain":"cover";if(!wallpaperFrameAdequate(current.videoWidth,current.videoHeight,root.clientWidth,root.clientHeight,fit)){fail("error","当前视频清晰度不足，已保留高清原图。");return;}clearTimeout(videoDeadline);current.classList.add("is-playing");state("playing");};
  let compatUsed=false,qualityAt=0,lastFrames=0,lastDropped=0,badSamples=0;
  const checkFrames=()=>{show();if(!current.getVideoPlaybackQuality||performance.now()-qualityAt<2400)return;
   qualityAt=performance.now();const q=current.getVideoPlaybackQuality(),frames=q.totalVideoFrames-lastFrames,dropped=q.droppedVideoFrames-lastDropped;lastFrames=q.totalVideoFrames;lastDropped=q.droppedVideoFrames;
   if(frames>=20&&dropped/frames>.3)badSamples++;else badSamples=0;
   if(badSamples>=2)fail("error","设备视频解码吃力，已停止以保护网站流畅。");
  };
  const timeout=()=>{clearTimeout(videoDeadline);videoDeadline=setTimeout(()=>fail("error","网络加载超过 8 秒，已停止以避免拖慢网站。"),8000);};
  const play=()=>void current.play().catch((e)=>{if(e?.name==="AbortError"||video!==current||!canMotion())return;
   if(e?.name==="NotSupportedError"&&useCompat())return;
   fail(e?.name==="NotAllowedError"?"tap":"error",e?.name==="NotAllowedError"?"系统阻止自动播放，请点右上角播放。":"无法播放视频，已保留静态原图。");
  });
  const useCompat=()=>{if(compatUsed||!scene.motionCompat||!current.canPlayType('video/webm; codecs="vp8"'))return false;
   compatUsed=true;state("loading","正在使用兼容视频格式…");current.src=wallpaperMediaUrl(scene.motionCompat);timeout();play();return true;};
  listen("playing",show);listen("timeupdate",checkFrames);
  listen("error",()=>{if(current.error?.code===4&&useCompat())return;fail("error","视频暂未加载成功，点重试即可。");});
  listen("waiting",()=>{if(video===current){state("loading","视频缓冲中；不影响静态首屏。");clearTimeout(videoDeadline);videoDeadline=setTimeout(()=>fail("error","网络加载超过 8 秒，已停止以避免拖慢网站。"),8000);}});
  stack.append(current);
  const selectedSource=chooseWallpaperVideo(scene,mobile.matches&&(!focused||scene.mobileTreatment!=="cover"),Boolean(current.canPlayType("video/mp4")),Boolean(current.canPlayType('video/webm; codecs="vp8"')));
  if(!selectedSource){fail("error","当前浏览器不支持这套视频，已保留原图。");return;}
  compatUsed=selectedSource===scene.motionCompat;
  const resume=videoResume?.scene===scene.id?videoResume.time:0;videoResume=undefined;
  if(resume>0)listen("loadedmetadata",()=>{if(video===current&&Number.isFinite(current.duration))current.currentTime=Math.min(resume,Math.max(0,current.duration-.15));});
  current.src=wallpaperMediaUrl(selectedSource);
  timeout();play();
 }

	let warm: {url:string;image:HTMLImageElement;promise:Promise<HTMLImageElement>} | undefined;
	function preload(url:string, priority:"high"|"low" = "low") {
		if(warm?.url===url){if(priority==="high")warm.image.fetchPriority="high";return warm.promise;}
		const image=new Image(); image.decoding="async"; image.fetchPriority=priority; image.src=url;
		const promise=new Promise<HTMLImageElement>((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error("wallpaper image timeout")),8500);if(typeof image.decode==="function")image.decode().then(()=>{clearTimeout(timeout);resolve(image);},()=>{clearTimeout(timeout);reject(Error("wallpaper image decode"));});else if(image.complete&&image.naturalWidth){clearTimeout(timeout);resolve(image);}else{image.onload=()=>{clearTimeout(timeout);resolve(image);};image.onerror=()=>{clearTimeout(timeout);reject(Error("wallpaper image load"));};}});
		warm={url,image,promise};
		promise.catch(()=>{if(warm?.image===image) warm=undefined;});
		return promise;
	}
	function save() { try { localStorage.setItem(KEY,JSON.stringify({auto:enabled,motion:motionEnabled,reduceOverride:reducedOverride})); } catch {} }
	function renderAuto(){
		auto.setAttribute("aria-pressed",String(enabled && !reduced.matches && !restrained()));
		auto.title = reduced.matches || restrained() ? "减少动态效果或省流量模式下仅可手动切换" : "";
	}
	function schedule() {
		renderAuto();
		// Auto-rotation owns one timer, independent of motion duration, decode and
		// incidental network/visibility events. Only an actual pause or switch resets it.
		if(!canAuto())stop();
		else if(timer===undefined){
			const target=nextAuto();
			const delay=autoFailures>0&&autoFailures<scenes.length-1?RETRY_INTERVAL:INTERVAL;
			if(!slowConnection()&&!(motionEnabled&&scenes[idx].motion))warmTimer=setTimeout(()=>{if(canAuto())preload(source(scenes[target])).catch(()=>{});},Math.min(2500,delay/2));
			timer=setTimeout(()=>{timer=undefined;if(canAuto())void switchTo(target,false);},delay);
		}
		// Motion is a progressive enhancement; an effect error cannot disarm the slideshow.
		try{startMotion();}catch{failedScene=scenes[idx].id;suspendMotion(true);state("error","动效未加载成功，已保留原图。");}
	}
	function renderSelection(){
		root.dataset.wallpaperScene=scenes[idx].id;renderMotion();
  root.dataset.wallpaperMobileTreatment=scenes[idx].mobileTreatment || "crop";
  $("[data-wallpaper-framing-hint]").hidden=!(mobile.matches && scenes[idx].mobileTreatment==="cover");
		$("[data-wallpaper-title]").textContent=scenes[idx].title;
		const count=String(idx+1).padStart(2,"0")+" / "+String(scenes.length).padStart(2,"0");
		$("[data-wallpaper-count]").textContent=count;open.setAttribute("aria-label","壁纸展柜 "+count+" · "+scenes[idx].title);
		(root.querySelector<HTMLAnchorElement>("[data-wallpaper-credit]")!).href="https://steamcommunity.com/sharedfiles/filedetails/?id="+scenes[idx].workshop;
		root.querySelectorAll<HTMLElement>("[data-wallpaper-select]").forEach((el,i)=>el.setAttribute("aria-pressed",String(i===idx)));
	}
	async function switchTo(next:number,manual:boolean,force=false){
		stop(); next=wrapWallpaper(next,scenes.length); desired=next;
		if(manual)resetAutoCursor(); // selecting a picture must not toggle the carousel preference
		const token=++generation;
		if(next===idx && !force){busy=false;if(manual)save();schedule();return;}
		busy=true; suspendMotion(true,force && next===idx); failedScene="";if(scenes[next].effect!=="sea")highQuality=false;
		try {
			const image=await preload(source(scenes[next]),manual?"high":"low");
			if(disposed || token!==generation)return;
			clearTimeout(fadeTimer);
			const previous=frames[front], incoming=frames[1-front];
			image.className="hero-full-img"; image.alt=scenes[next].title;
   image.dataset.wallpaperFraming=scenes[next].mobileTreatment || "crop";
   image.style.setProperty("--wallpaper-position-x","50%");
			incoming.classList.remove("is-current");
			incoming.replaceChildren(image);
			void incoming.offsetWidth;
			// Keep the old image fully opaque behind the incoming one; no blank frame.
			incoming.style.zIndex="1";
			previous.style.zIndex="0";
			incoming.setAttribute("aria-hidden","false");
			previous.setAttribute("aria-hidden","true");
			incoming.classList.add("is-current");
			front=1-front; idx=next; resetAutoCursor();renderSelection();
			if(manual){save();status.textContent="已切换至 "+scenes[idx].title;}
			fadeTimer=setTimeout(()=>{if(disposed||frames[front]!==incoming||idx!==next)return;previous.classList.remove("is-current");previous.replaceChildren();incoming.style.zIndex="0";},reduced.matches?0:680);
		} catch {
			if(!disposed && token===generation){
				if(manual)status.textContent="壁纸加载失败，已保留当前画面。";
				else if(!force&&next!==idx){
					// A missing next image must not trap the carousel on the last good one.
					// Keep that good frame on screen; try another scene, not the same bad URL.
					autoFailures++;
					autoCursor=wrapWallpaper(next+1,scenes.length);
					if(autoCursor===idx)autoCursor=wrapWallpaper(autoCursor+1,scenes.length);
				}
			}
		} finally {
			if(!disposed && token===generation){busy=false;desired=idx;schedule();}
		}
	}
	function closePanel(){panel.hidden=true;open.setAttribute("aria-expanded","false");const b=root.getBoundingClientRect();visible=b.bottom>0&&b.top<window.innerHeight&&Math.min(b.bottom,window.innerHeight)-Math.max(0,b.top)>=b.height*.25;schedule();}
	function alignHero(){
		const top=Math.max(0,root.getBoundingClientRect().top+window.scrollY);
		if(Math.abs(window.scrollY-top)>2)window.scrollTo({top,behavior:"instant"});
	}
	function setFocus(value:boolean){
		const reframe=focused!==value && mobile.matches && scenes[idx].mobileTreatment==="cover";
  if(focused!==value && mobile.matches && (scenes[idx].motionMobile||reframe))suspendMotion(true,true);
  focused=value;
  root.dataset.wallpaperFocus=String(value);
		if(value)document.documentElement.dataset.heroWallpaperFocus="true";
		else delete document.documentElement.dataset.heroWallpaperFocus;
		focus.setAttribute("aria-pressed",String(value));exit.hidden=!value;
		focus.lastChild && (focus.title=value?"退出纯享":"进入纯享");
		if(reframe){panel.hidden=true;open.setAttribute("aria-expanded","false");if(value){alignHero();exit.focus({preventScroll:true});}if(!disposed)void switchTo(idx,false,true);}
  else if(value){closePanel();alignHero();exit.focus({preventScroll:true});}else if(!disposed)schedule();
	}
	on(open,"click",()=>{
		if(!panel.hidden){closePanel();return;}
		stop();suspendMotion(true,true);if(motionEnabled&&failedScene!==scenes[idx].id)state("paused","关闭展柜即可继续播放。");alignHero();panel.hidden=false;open.setAttribute("aria-expanded","true");
		panel.querySelectorAll<HTMLImageElement>("img[data-src]").forEach(img=>{img.src=img.dataset.src!;delete img.dataset.src;});
	});
	on($("[data-wallpaper-close]"),"click",()=>{closePanel();open.focus()});
	on($("[data-wallpaper-prev]"),"click",()=>void switchTo(desired-1,true));
	on($("[data-wallpaper-next]"),"click",()=>void switchTo(desired+1,true));
	root.querySelectorAll<HTMLButtonElement>("[data-wallpaper-select]").forEach((btn,i)=>on(btn,"click",()=>{void switchTo(i,true);closePanel();open.focus();}));
	on(auto,"click",()=>{if(reduced.matches||restrained()){status.textContent="当前系统启用了减少动态效果或省流量模式，可手动切换。";return;} enabled=!enabled;save();schedule();status.textContent=enabled?"自动轮播已开启":"自动轮播已暂停";});
	on(motionToggle,"click",()=>{
  motionEnabled=!motionEnabled;failedScene="";reducedOverride=motionEnabled&&reduced.matches;save();
  if(motionEnabled){closePanel();open.focus({preventScroll:true});}
  else{state("off");suspendMotion(true);}
  status.textContent=motionEnabled?"已开启动态壁纸，正在播放当前场景":"动态壁纸已关闭";
 });
 on(retry,"click",()=>{failedScene="";motionEnabled=true;reducedOverride=reduced.matches;save();closePanel();});
 on(quality,"click",()=>{if(scenes[idx].effect!=="sea")return;highQuality=!highQuality;failedScene="";disposeEffect();renderMotion();if(motionEnabled)closePanel();});
 on(focus,"click",()=>setFocus(!focused));
	on(exit,"click",()=>{setFocus(false);open.focus()});
	on(document,"keydown",((e:KeyboardEvent)=>{if(focused&&panel.hidden&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();void switchTo(desired+(e.key==="ArrowRight"?1:-1),true);return;}if(e.key!=="Escape")return;if(focused){setFocus(false);open.focus();}else if(!panel.hidden){closePanel();open.focus();}}) as EventListener);
	on(document,"pointerdown",((e:PointerEvent)=>{if(!panel.hidden && !controls.contains(e.target as Node))closePanel();}) as EventListener);
	on(document,"visibilitychange",schedule);
	on(window,"online",schedule);on(window,"offline",schedule);
	on(reduced,"change",()=>{reducedOverride=false;if(reduced.matches){motionEnabled=false;save();}schedule();});
	if(connection && "addEventListener" in connection)on(connection,"change",schedule);
	on(mobile,"change",()=>{warm=undefined;void switchTo(idx,false,true);});
	const observer=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{visible=entries[0]?.intersectionRatio>=.25;if(!visible){if(focused)setFocus(false);if(!panel.hidden)closePanel();}schedule();},{threshold:[0,.25]}):undefined;
 if(observer)observer.observe(root);
 else{const calculate=()=>{const b=root.getBoundingClientRect(),v=Math.min(b.bottom,innerHeight)-Math.max(0,b.top)>=b.height*.25;if(v!==visible){visible=v;schedule();}};on(window,"scroll",calculate);on(window,"resize",calculate);calculate();}
	controls.hidden=false;
	renderAuto();state(motionEnabled?"paused":"off");renderSelection();
 // The first SSR frame is always Sakura. Start its lightweight CSS animation immediately if visible.
 const openingRect=root.getBoundingClientRect();visible=Math.min(openingRect.bottom,window.innerHeight)-Math.max(0,openingRect.top)>=openingRect.height*.25;schedule();
	teardown=()=>{disposed=true;stop();suspendMotion(true);clearTimeout(fadeTimer);generation++;observer?.disconnect();controller.abort();if(focused)setFocus(false);warm=undefined;};
}
