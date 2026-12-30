// Coalesce only in-flight reads; never persist personal data or reuse a settled response.
const pending=new Map<string,Promise<any>>();
if(typeof window!=="undefined")window.addEventListener("oregairu:auth",()=>pending.clear(),{capture:true});
export function sharedRead(path:string,fresh=false){
 if(fresh)pending.delete(path);
 const previous=pending.get(path);if(previous)return previous;
 const request=fetch(path,{cache:"no-store"}).then(r=>r.json()).finally(()=>{if(pending.get(path)===request)pending.delete(path)});
 pending.set(path,request);return request;
}
