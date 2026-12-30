import {getWatchProgress} from "./progress-sync";
import {isSpoilerVisible,type SpoilerRequirement} from "./spoiler-policy";
export * from "./spoiler-policy";
export const SPOILER_CHANGE_EVENT="oregairu:spoiler-mode";
const key="oregairu:spoiler-mode:v1";
let fallback=false;
export function getSpoilerMode(){try{return localStorage.getItem(key)==="1";}catch{return fallback;}}
export function getSpoilerProgress():ReadonlySet<string>{return new Set(getSpoilerMode()?getWatchProgress():[]);}
export function setSpoilerMode(enabled:boolean){fallback=enabled;try{localStorage.setItem(key,enabled?"1":"0");}catch{}window.dispatchEvent(new Event(SPOILER_CHANGE_EVENT));}
export function syncSpoilerGates(){
 const enabled=getSpoilerMode(),progress=getSpoilerProgress();
 document.documentElement.dataset.spoilerMode=enabled?"on":"off";
 for(const el of document.querySelectorAll<HTMLElement>("[data-spoiler-rule]")){
  let r:SpoilerRequirement={kind:"unknown"};try{r=JSON.parse(el.dataset.spoilerRule||"");}catch{}
  let show=false;try{show=el.dataset.spoilerRevealed==="true"||isSpoilerVisible(r,progress,enabled);}catch{show=!enabled;}
  el.dataset.spoilerState=show?"visible":"sealed";
 }
 for(const btn of document.querySelectorAll<HTMLElement>("[data-spoiler-toggle]")){
  btn.setAttribute("aria-pressed",String(enabled));
  const label=btn.querySelector("[data-spoiler-toggle-label]")||btn;
  const text="无剧透模式："+(enabled?"开启":"关闭");if(label.textContent!==text)label.textContent=text;
 }
}
let bound=false;
export function initSpoiler(){
 if(bound)return;bound=true;
 const update=()=>{document.querySelectorAll<HTMLElement>("[data-spoiler-revealed]").forEach(el=>delete el.dataset.spoilerRevealed);syncSpoilerGates();};
 window.addEventListener(SPOILER_CHANGE_EVENT,update);
 window.addEventListener("oregairu:progress-change",update);
 window.addEventListener("storage",e=>{if(e.key===key){fallback=e.newValue==="1";window.dispatchEvent(new Event(SPOILER_CHANGE_EVENT));}});
 document.addEventListener("swup:page:view",syncSpoilerGates);
 document.addEventListener("click",e=>{
  const target=e.target instanceof Element?e.target:null;
  if(target?.closest("[data-spoiler-toggle]")){setSpoilerMode(!getSpoilerMode());return;}
  const gate=target?.closest("[data-spoiler-reveal]")?.closest<HTMLElement>("[data-spoiler-rule]");
  if(gate){gate.dataset.spoilerRevealed="true";syncSpoilerGates();}
 });
 const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'||[...r.addedNodes].some(n=>n instanceof Element&&(n.matches("[data-spoiler-rule],[data-spoiler-toggle]")||n.querySelector("[data-spoiler-rule],[data-spoiler-toggle]")))))syncSpoilerGates();});
 if(document.body)observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["data-spoiler-rule"]});
 syncSpoilerGates();
}
