import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CURATED_QUOTE_IDS,QUOTE_ALIASES,canonicalQuoteId,isCuratedQuoteId} from '../functions/api/_quote-curation.js';
const json=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
const c=json('src/data/quote-curation.json'), p=json('src/data/quote-provenance.json');
test('curation partitions the full archival audit, excludes duplicates and preserves official evidence',()=>{
 assert.equal(c.active.length,183);assert.equal(Object.keys(c.retired).length,267);
 assert.equal(new Set([...c.active,...Object.keys(c.retired)]).size,450);
 assert.deepEqual([...c.active,...Object.keys(c.retired)].sort(),Object.keys(p).sort());
 assert.ok(c.active.every(id=>['verified','edition','pending'].includes(p[id].status)));
 for(const [id,v] of Object.entries(p))if(v.status==='verified')assert.ok(c.active.includes(id));
 assert.deepEqual(c.active,CURATED_QUOTE_IDS);assert.deepEqual(c.aliases,QUOTE_ALIASES);
 for(const [id,canonical] of Object.entries(c.aliases)){assert.ok(!c.active.includes(id));assert.ok(p[canonical]);assert.equal(canonicalQuoteId(id),canonical);assert.equal(canonicalQuoteId(canonical),canonical);}
 assert.equal(isCuratedQuoteId('q0002'),true);assert.equal(canonicalQuoteId('q0002'),'f0007');assert.equal(isCuratedQuoteId('q0040'),false);
});
