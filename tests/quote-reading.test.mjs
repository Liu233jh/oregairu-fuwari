import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {sortQuoteReadingOrder,primaryQuoteRoles,quoteAvatarPath,quoteReadingScope} from "../src/scripts/quote-reading.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const active=JSON.parse(read("src/data/quote-curation.json")).active;
const provenance=JSON.parse(read("src/data/quote-provenance.json"));

test("role-first reading order covers every existing active record and keeps trustworthy order within a role",()=>{
 const rows=active.map((id,i)=>{
  const raw=read("src/content/quotes/"+id+".md");
  const char=raw.match(/^character:\s*"([^"]+)"/m)?.[1]||"unknown";
  return {id,i:i+1,char,featured:/^featured:\s*true/m.test(raw),provenance:provenance[id]};
 });
 const result=sortQuoteReadingOrder(rows);
 assert.equal(result.length,rows.length);
 assert.deepEqual([...new Set(result.map(r=>r.id))].sort(),[...active].sort());
 assert.deepEqual(new Set(result.slice(0,8).map(r=>r.char)),new Set(primaryQuoteRoles));
 assert.ok(result.slice(0,8).some(r=>r.provenance.status==="pending"),"not partitioned by source");
 const rank=q=>q.provenance?.status==="verified"?0:q.provenance?.status==="edition"?1:2;
 for(const role of new Set(rows.map(r=>r.char))){
  const list=result.filter(r=>r.char===role);
  assert.deepEqual(list.map(rank),list.map(rank).sort((a,b)=>a-b));
 }
 assert.deepEqual(rows.map(r=>r.id),active,"no source mutation");
});
test("sparse role lists and empty data remain deterministic",()=>{
 const rows=[{id:"a",i:1,char:"unknown",featured:true},{id:"b",i:2,char:"other",featured:false},{id:"c",i:3,char:"other",featured:true}];
 assert.deepEqual(sortQuoteReadingOrder([]),[]);
 assert.deepEqual(sortQuoteReadingOrder(rows).map(r=>r.id),["c","a","b"]);
});
test("role portraits reuse existing assets only; unsupported characters are neutral",()=>{
 for(const role of ["all",...primaryQuoteRoles,"hiratsuka","haruno","komachi","miura","ebina","hayama","totsuka","kawasaki"]){
  const path=quoteAvatarPath(role);
  assert.ok(path.startsWith("/avatars/"));
  assert.ok(existsSync(new URL("../public"+path,import.meta.url)),path);
 }
 for(const role of ["unknown","sagami","zaimokuza","yukino-mother","../x","__proto__"])assert.equal(quoteAvatarPath(role),null);
 assert.match(quoteAvatarPath("haruno"),/haruno-v3/);
});
test("favorite deep links support current scope and old fav aliases",()=>{
 for(const query of ["?scope=favorites","?fav","?fav=1","?fav=true"])assert.equal(quoteReadingScope(new URLSearchParams(query)),"favorites");
 for(const query of ["","?scope=all","?fav=0","?fav=false"])assert.equal(quoteReadingScope(new URLSearchParams(query)),"all");
});
test("reader presents direct role browsing, preserves filters/deep links and defers provenance without deleting it",()=>{
 const page=read("src/pages/quotes.astro"),script=read("src/scripts/quotes-page.ts");
 assert.match(page,/id="char-filter"/);assert.match(page,/quoteAvatarPath/);assert.match(page,/id="q-char-select"/);
 assert.doesNotMatch(page,/q-evidence|q-shelf/); assert.doesNotMatch(script,/q-shelf|shelfInfo/);
 assert.match(page,/<details class="q-advanced" id="q-advanced">/);
 assert.match(script,/data-qproof/);assert.match(script,/<summary>出处说明<\/summary>/);assert.match(script,/provenanceLabel\(p\)/);assert.match(script,/escapeHtml\(p.reason\)/);assert.match(script,/sourceLink\(p\)/);
 assert.match(script,/canonicalQuoteId\(p.get\("quote"\)/);assert.match(script,/p.get\("char"\)/);assert.match(script,/p.get\("theme"\)/);assert.match(script,/p.get\("q"\)/);assert.match(script,/p.get\("page"\)/);
 assert.match(script,/quoteReadingScope\(p\)/);assert.match(script,/api\/quote-favorites/);assert.match(script,/sortQuoteReadingOrder\(/);assert.match(script,/state.source !== "all" && provenanceStatus\(it.provenance\) !== state.source/);
 assert.match(script,/grid.innerHTML=pageItems.map/);assert.match(script,/grid.dataset.qInit = "1"/);
});
