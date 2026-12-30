// Guest history stays on this browser, never silently enters an account.
// Account history is memory-only and discarded on identity changes/visibility loss.
export const PROGRESS_EVENT='oregairu:progress-change';
const AUTH_SIGNAL="oregairu:progress-auth-change",PROGRESS_SIGNAL="oregairu:account-progress-change";
let pendingRefresh=false;
const WATCH='oregairu:watch-progress:v1', READ='oregairu:reading-footprints:v1';
export type Footprint={slug:string,percent:number,updatedAt:string};
export type ProgressState={userId:number|null,enabled:boolean,checked:string[],reading:Footprint[],loading:boolean,error:string,busy:boolean};
const empty=()=>({userId:null,enabled:false,checked:[],reading:[],loading:true,error:'',busy:false} as ProgressState);
let state=empty(),epoch=0,started=false,request:Promise<void>|null=null;
const scan=(key:string)=>{try{const d=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(d)?d:[]}catch{return []}};
const validKey=(v:unknown):v is string=>typeof v==='string'&&/^(?:s[12]-(?:[1-9]|1[0-3])|s3-(?:[1-9]|1[0-2])|ova[123]|v-(?:[1-9]|1[0-4]|6\.5|7\.5|10\.5|14\.5))$/.test(v);
const validFoot=(v:any):v is Footprint=>v&&typeof v.slug==='string'&&/^(?:article:)?[a-z0-9\u4e00-\u9fa5-]{1,120}$/.test(v.slug)&&Number.isInteger(v.percent)&&v.percent>=1&&v.percent<=100&&typeof v.updatedAt==='string';
function guest(){return {checked:[...new Set(scan(WATCH).filter(validKey))],reading:scan(READ).filter(validFoot).slice(0,30)}}
function notify(){if(typeof window!=='undefined')window.dispatchEvent(new Event(PROGRESS_EVENT))}
function snapshot(){if(typeof window==='undefined')return empty();const g=guest();return {...state,...(state.enabled?{}:g)}}
function apply(d:any){state={userId:Number.isSafeInteger(d.userId)?d.userId:null,enabled:d.enabled===true,checked:Array.isArray(d.checked)?d.checked.filter(validKey):[],reading:Array.isArray(d.reading)?d.reading.filter(validFoot):[],loading:false,error:'',busy:false};notify()}
function invalidate(){++epoch;request=null;state=empty();notify()}
export function refreshProgress():Promise<void>{
 if(typeof window==='undefined')return Promise.resolve();
 if(state.busy)return Promise.resolve();
 if(request)return request;
 const e=epoch;
 const p=fetch('/api/me/progress',{cache:'no-store',credentials:'same-origin',...(typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(6500)}:{})}).then(async r=>{if(r.status!==401&&!r.ok)throw Error('同步服务暂不可用');const d=await r.json();if(e!==epoch)return;apply(d)}).catch(()=>{if(e===epoch){state={...empty(),loading:false,error:'暂时无法确认账号状态；进度保留原处，请重试同步。'};notify()}}).finally(()=>{if(request===p)request=null});request=p;return p;
}
function init(){
 if(started||typeof window==='undefined')return;started=true;
 window.addEventListener('oregairu:auth',()=>{invalidate();void refreshProgress()});
 window.addEventListener('oregairu:account-deleted',()=>{invalidate();void refreshProgress()});
 window.addEventListener('storage',e=>{if(e.key===AUTH_SIGNAL){invalidate();void refreshProgress()}else if(e.key===PROGRESS_SIGNAL){if(state.busy)pendingRefresh=true;else {request=null;++epoch;void refreshProgress()}}else if(e.key===WATCH||e.key===READ||e.key===null)notify()});
 const refresh=()=>{if(!document.hidden&&!state.busy){invalidate();void refreshProgress()}};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&!state.busy)invalidate();else refresh()});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 void refreshProgress();
}
export function getProgress():ProgressState{init();return snapshot()}
export function getWatchProgress():string[]{const s=getProgress();return s.loading||s.error?[]:[...s.checked]}
export function useLocalProgress(){invalidate();state={...empty(),loading:false};notify()}
export function getGuestCounts(){const g=guest();return {checked:g.checked.length,reading:g.reading.length}}
export function subscribeProgress(fn:(s:ProgressState)=>void){init();const update=()=>fn(snapshot());window.addEventListener(PROGRESS_EVENT,update);update();return()=>window.removeEventListener(PROGRESS_EVENT,update)}
async function mutate(action:string,extra:Record<string,unknown>={}){
 if(state.loading||state.busy||state.error||state.userId===null)return false;
 const e=epoch,id=state.userId;state={...state,busy:true,error:''};notify();
 try{const r=await fetch('/api/me/progress',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({action,userId:id,...extra})});const d=await r.json();if(e!==epoch)return false;
  if(r.status===401||r.status===409){invalidate();await refreshProgress();return false}
  if(!r.ok||d.userId!==id)throw Error('同步失败');apply(d);try{localStorage.setItem(PROGRESS_SIGNAL,String(Date.now())+Math.random())}catch{}if(pendingRefresh){pendingRefresh=false;void refreshProgress()}return true;
 }catch{if(e===epoch){state={...state,busy:false,error:'未确认同步结果，请重试读取账号进度。'};notify()}return false}
}
export function enableProgress(importGuest=false){return mutate('enable',importGuest?guest():{checked:[],reading:[]})}
export function disableProgress(){return mutate('disable')}
function write(key:string,value:unknown){try{localStorage.setItem(key,JSON.stringify(value));notify();return true}catch{return false}}
export async function setWatchProgress(checked:string[],active:boolean){
 if(state.loading||state.busy||state.error)return false;
 if(state.enabled)return mutate('set',{checked,active});
 const n=new Set(guest().checked);for(const k of checked.filter(validKey))active?n.add(k):n.delete(k);return write(WATCH,[...n]);
}
export async function recordReading(slug:string,percent:number){
 if(state.loading||state.busy||state.error||percent<1)return false;
 const old=snapshot().reading.find(r=>r.slug===slug);if(old&&old.percent>=percent)return true;
 if(state.enabled)return mutate('reading',{slug,percent});
 const r={slug,percent,updatedAt:new Date().toISOString()};if(!validFoot(r))return false;
 return write(READ,[r,...guest().reading.filter(x=>x.slug!==slug)].slice(0,30));
}
export async function removeReading(slug:string){if(state.loading||state.busy||state.error)return false;if(state.enabled)return mutate('remove-reading',{slug});return write(READ,guest().reading.filter(r=>r.slug!==slug))}
