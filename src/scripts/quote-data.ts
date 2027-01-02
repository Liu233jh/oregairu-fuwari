import { url } from "../utils/url-utils";
import type { QuoteItem } from "./quote-provenance";
import {isCuratedQuoteId,sortCuratedItems,quoteArchiveVersion} from "./quote-curation";
export type QuoteIndex = { items: QuoteItem[]; charNames: Record<string,string> };
let pending: Promise<QuoteIndex> | null = null;
// One in-flight request for search and the archive; retry on the next real request after failure.
export function loadQuoteData(): Promise<QuoteIndex> {
 if(!pending) {
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),12000);
  pending=fetch(url("/quotes-data.json")+"?v="+encodeURIComponent(quoteArchiveVersion),{signal:controller.signal}).then(async r=>{
   if(!r.ok)throw new Error("HTTP "+r.status);
   const data=await r.json();
   if(!Array.isArray(data?.items)||data.version!==quoteArchiveVersion)throw new Error("语录数据版本尚未同步");
   return {items:sortCuratedItems(data.items.filter((it:QuoteItem)=>isCuratedQuoteId(it.id))),charNames:data.charNames||{}};
  }).catch(e=>{pending=null;throw e}).finally(()=>clearTimeout(deadline));
 }
 return pending;
}
