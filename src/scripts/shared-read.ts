// Coalesce only in-flight reads; never persist personal data or reuse a settled response.
const pending=new Map<string,Promise<any>>();
if(typeof window!=="undefined"){
 window.addEventListener("oregairu:auth",()=>{pending.clear();try{localStorage.setItem("oregairu:progress-auth-change",String(Date.now())+Math.random())}catch{}},{capture:true});
 window.addEventListener("oregairu:profile",()=>pending.clear(),{capture:true});
 window.addEventListener("oregairu:activity-changed",()=>pending.delete("/api/my-activity"),{capture:true});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)pending.clear()},{capture:true});
}
export function sharedRead(path:string,fresh=false){
 if(fresh)pending.delete(path);
 const previous=pending.get(path);if(previous)return previous;
 const request=fetch(path,{cache:"no-store"}).then(r=>r.json()).finally(()=>{if(pending.get(path)===request)pending.delete(path)});
 pending.set(path,request);return request;
}
