// Same-origin change notifications contain no article or private draft data.
const keys={article:"oregairu:articles-change",draft:"oregairu:writing-drafts-change"} as const;
type Change=keyof typeof keys;
export function publishWritingChange(kind:Change){
 if(typeof window==="undefined")return;
 window.dispatchEvent(new CustomEvent(keys[kind],{detail:{remote:false}}));
 try{localStorage.setItem(keys[kind],String(Date.now())+Math.random())}catch{}
}
export function listenWritingChange(kind:Change,callback:(remote:boolean)=>void){
 const key=keys[kind];
 const local=(event:Event)=>callback(Boolean((event as CustomEvent).detail?.remote));
 const storage=(event:StorageEvent)=>{if(event.key===key)callback(true)};
 window.addEventListener(key,local);window.addEventListener("storage",storage);
 return()=>{window.removeEventListener(key,local);window.removeEventListener("storage",storage)};
}
