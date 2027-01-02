import data from "../data/quote-curation.json";
import provenance from "../data/quote-provenance.json";
import {quoteId, type Provenance, type QuoteItem} from "./quote-provenance";
const active=new Set(data.active);
const alias=data.aliases as Record<string,string>;
const audit=provenance as Record<string,Provenance>;
export const quoteArchiveVersion=data.version;
export const curatedQuoteIds=Object.freeze([...active]);
export const quoteAliases=Object.freeze({...alias});
export const retiredQuoteIds=Object.freeze(Object.keys(data.retired));
const sceneAlternatives=data.sceneAlternatives as Record<string,string>;
export function sceneRepresentative(id:string){const canonical=canonicalQuoteId(id);return Object.hasOwn(sceneAlternatives,canonical)?sceneAlternatives[canonical]:"";}
export function canonicalQuoteId(id:string){return Object.hasOwn(alias,id)?alias[id]:id}
export const isCuratedQuoteId=(id:string)=>active.has(id);
export const isCuratedQuote=(q:{id:string})=>isCuratedQuoteId(quoteId(q.id));
export function sourceRank(status?:Provenance["status"]){return status==="verified"?0:status==="edition"?1:2}
export function curatedCollection<T extends {id:string;data:{order:number;featured?:boolean}}>(quotes:readonly T[]):T[]{
 return quotes.filter(isCuratedQuote).sort((a,b)=>sourceRank(audit[quoteId(a.id)]?.status)-sourceRank(audit[quoteId(b.id)]?.status)||Number(!!b.data.featured)-Number(!!a.data.featured)||a.data.order-b.data.order);
}
export function sortCuratedItems(items:QuoteItem[]){return items.sort((a,b)=>sourceRank(a.provenance?.status)-sourceRank(b.provenance?.status)||Number(b.featured)-Number(a.featured)||a.i-b.i)}
