import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CURATED_QUOTE_IDS,QUOTE_ALIASES,canonicalQuoteId,isCuratedQuoteId} from '../functions/api/_quote-curation.js';
const json=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
const c=json('src/data/quote-curation.json'), p=json('src/data/quote-provenance.json');
test('curation partitions the full archival audit, excludes duplicates and preserves official evidence',()=>{
 assert.equal(c.active.length,110);assert.equal(Object.keys(c.retired).length,347);
 assert.equal(new Set([...c.active,...Object.keys(c.retired)]).size,457);
 assert.deepEqual([...c.active,...Object.keys(c.retired)].sort(),Object.keys(p).sort());
 assert.ok(c.active.every(id=>['verified','edition','pending'].includes(p[id].status)));
 for(const [id,v] of Object.entries(p))if(v.status==='verified')assert.ok(c.active.includes(id)||c.sceneAlternatives[id]&&c.active.includes(c.sceneAlternatives[id]));
 assert.deepEqual(c.active,CURATED_QUOTE_IDS);assert.deepEqual(c.aliases,QUOTE_ALIASES);
 for(const [id,canonical] of Object.entries(c.aliases)){assert.ok(!c.active.includes(id));assert.ok(p[canonical]);assert.equal(canonicalQuoteId(id),canonical);assert.equal(canonicalQuoteId(canonical),canonical);}
 assert.equal(isCuratedQuoteId('q0002'),true);assert.equal(canonicalQuoteId('q0002'),'f0007');assert.equal(isCuratedQuoteId('q0040'),false);
});

test("the owner-approved role selection preserves 450 old records, adds only seven rechecked short excerpts and never imports thematic candidates",()=>{
 const files=json("docs/quote-review-queue-2027-01.json");
 assert.equal(files.candidates.length,61);
 assert.ok(files.candidates.every(q=>!q.text&&!c.active.includes(q.candidateId)));
 assert.equal(c.active.filter(id=>p[id].excerpt).length,7);
 assert.ok(c.active.filter(id=>p[id].excerpt).every(id=>p[id].status==="pending"&&p[id].sourceUrl&&p[id].episodeKey&&p[id].attributionReviewed));
 assert.equal(Object.keys(c.sceneAlternatives).length,16);
 for(const [retired,representative] of Object.entries(c.sceneAlternatives)){assert.ok(c.retired[retired]);assert.ok(c.active.includes(representative));assert.ok(!Object.hasOwn(c.aliases,retired),"distinct former favorite must not silently become a different quote");}
 const corrections=["q0146","q0337","q0338","q0343","q0344","q0345","q0353","q0354","q0357"];
 for(const id of corrections){
  const md=readFileSync(new URL("../src/content/quotes/"+id+".md",import.meta.url),"utf8");
  assert.match(md,/character: "hachiman"/);
  assert.equal(p[id].status,"pending");
  assert.equal(p[id].attributionReviewed,true);
 }
});
