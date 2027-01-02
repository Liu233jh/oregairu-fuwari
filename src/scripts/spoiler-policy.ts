import type { Provenance } from "./quote-provenance";
export type SpoilerRequirement = {kind:"safe"}|{kind:"progress";anyOf:readonly (readonly string[])[]}|{kind:"unknown"};
const SAFE: SpoilerRequirement={kind:"safe"}, UNKNOWN: SpoilerRequirement={kind:"unknown"};
const season=(s:number,n:number)=>Array.from({length:n},(_,i)=>"s"+s+"-"+(i+1));
const novel=(n:number)=>Array.from({length:n},(_,i)=>"v-"+(i+1));
const s1=season(1,13),s2=season(2,13),s3=season(3,12);
const through2=[...s1,...s2], all=[...through2,...s3];
const late=new Set(["season-3","character-guide","core-concepts","faq","oregairu-studies","reviews-and-legacy","yui-analysis","yukino-analysis"]);
const early=new Set(["intro-and-watch-order","how-quotes-were-built"]);
export function isSpoilerVisible(r:SpoilerRequirement,progress:ReadonlySet<string>,enabled=true){
 return !enabled||r.kind==="safe"||(r.kind==="progress"&&r.anyOf.some(keys=>keys.length>0&&keys.every(k=>progress.has(k))));
}
export function articleSpoilerRequirement(slug:string,kind="static"):SpoilerRequirement{
 if(kind!=="static")return UNKNOWN;
 slug=slug.replace(/^\/+|\/+$/g,"");
 if(early.has(slug))return SAFE;
 if(slug==="about-yahari")return {kind:"progress",anyOf:[[...s1,...season(2,8)],novel(11)]};
 if(slug==="car-accident-hidden-line")return {kind:"progress",anyOf:[season(1,9),novel(6)]};
 if(slug==="season-1")return {kind:"progress",anyOf:[[...s1,"ova1"]]};
 if(slug==="season-2")return {kind:"progress",anyOf:[[...through2,"ova1","ova2"]]};
 if(late.has(slug))return {kind:"progress",anyOf:[all,novel(14)]};
 return UNKNOWN;
}
type QuoteRef={id:string;provenance?:Provenance};
const opening=new Set(["f0000","f0001","f0002","f0003"]);
// Independently reviewed general observations without identifiable plot outcomes.
// Editorial safety classification only; does not upgrade provenance.
const general=new Set("f0004 f0005 f0006 f0008 f0011 f0012 f0016 f0018 q0013 q0016 q0029 q0044 q0047 q0052 q0053 q0060 q0062 q0077 q0129 q0137 q0153 q0161 q0182 q0194 q0206 q0219 q0280 q0283 q0284 q0293 q0309 q0313 q0315 q0326 q0327 q0398 q0400 q0402 q0403 q0406 q0407 q0414 q0415 q0453".split(" "));
const validVolumes=new Set([...Array.from({length:14},(_,i)=>String(i+1)),"6.5","7.5","10.5","14.5"]);
function verifiedVolume(p?:Provenance){
 if(p?.status!=="verified"&&p?.status!=="edition")return null;
 const location=p.location||"";
 const matches=[...location.matchAll(/第\s*(\d+(?:\.\d+)?)\s*卷/g)].map(m=>m[1]);
 const choices=[...new Set(matches)];
 return choices.length===1&&validVolumes.has(choices[0])?choices[0]:null;
}
function reviewedEpisode(p?:Provenance){
 const key=p?.episodeKey;
 return p?.attributionReviewed&&p?.sourceUrl&&key&&all.includes(key)?key:null;
}
export function quoteSpoilerRequirement(q:QuoteRef):SpoilerRequirement{
 if(opening.has(q.id)&&q.provenance?.status==="verified")return SAFE;
 const episode=reviewedEpisode(q.provenance);
 if(episode)return {kind:"progress",anyOf:[[episode]]};
 const volume=verifiedVolume(q.provenance);
 if(volume)return {kind:"progress",anyOf:[["v-"+volume]]};
 return general.has(q.id)&&q.provenance?.status==="pending"?SAFE:UNKNOWN;
}
export function quoteRelatedLinks(q:QuoteRef):{path:string;label:string}[]{
 const episode=reviewedEpisode(q.provenance);
 if(episode){const [,s,n]=episode.match(/^s(\d+)-(\d+)$/)!;return [{path:"/works/#s"+s,label:"作品档案 · 第"+s+"季第"+n+"话（场景复核）"},{path:"/posts/season-"+s+"/",label:"同阶段解读 · 第"+s+"季（含剧透）"}];}
 const volume=verifiedVolume(q.provenance); if(!volume)return [];
 const links=[{path:"/works/?view=novel#volume-"+volume,label:"作品档案 · 第"+volume+"卷"}];
 if(q.id==="f0000"&&q.provenance?.status==="verified")links.push({path:"/works/#s1",label:"作品档案 · 第1季第1话开篇"});
 // Novel-to-anime mappings are approximate; related reading is contextual,
 // not evidence that a line occurs in a specific adaptation episode.
 const n=Number(volume);
 if(Number.isInteger(n)&&n>=1&&n<=14){
  const phase=n<=6?1:n<=11?2:3;
  links.push({path:"/posts/season-"+phase+"/",label:"同阶段解读 · 第"+phase+"季（含剧透）"});
 }
 return links;
}
