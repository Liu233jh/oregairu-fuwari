// Coalesce only in-flight reads; never persist personal data or reuse a settled response.
const pending=new Map<string,Promise<any>>();
const SIGNALS={"oregairu:auth":"oregairu:progress-auth-change","oregairu:profile":"oregairu:profile-change","oregairu:activity-changed":"oregairu:activity-change"} as const;
function broadcast(key:string){try{localStorage.setItem(key,String(Date.now())+Math.random())}catch{}}
if(typeof window!=="undefined"){
 window.addEventListener("oregairu:auth",e=>{pending.clear();if(!(e as CustomEvent).detail?.remote)broadcast(SIGNALS["oregairu:auth"])},{capture:true});
 window.addEventListener("oregairu:profile",e=>{pending.clear();if(!(e as CustomEvent).detail?.remote)broadcast(SIGNALS["oregairu:profile"])},{capture:true});
 window.addEventListener("oregairu:activity-changed",e=>{for(const key of pending.keys())if(key==="/api/my-activity"||key.startsWith("/api/comments")||key.startsWith("/api/quote-favorites"))pending.delete(key);if(!(e as CustomEvent).detail?.remote)broadcast(SIGNALS["oregairu:activity-changed"])},{capture:true});
 window.addEventListener("storage",e=>{
  if(e.key===SIGNALS["oregairu:auth"])window.dispatchEvent(new Event("oregairu:remote-auth"));
  else if(e.key===SIGNALS["oregairu:profile"])window.dispatchEvent(new Event("oregairu:remote-profile"));
  else if(e.key===SIGNALS["oregairu:activity-changed"])window.dispatchEvent(new CustomEvent("oregairu:activity-changed",{detail:{remote:true}}));
 });
 document.addEventListener("visibilitychange",()=>{if(document.hidden)pending.clear()},{capture:true});
}
export function publishActivityChange(){if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("oregairu:activity-changed"));}
export function sharedRead(path:string,fresh=false){
 if(fresh)pending.delete(path);
 const previous=pending.get(path);if(previous)return previous;
 const request=fetch(path,{cache:"no-store"}).then(r=>r.json()).finally(()=>{if(pending.get(path)===request)pending.delete(path)});
 pending.set(path,request);return request;
}
