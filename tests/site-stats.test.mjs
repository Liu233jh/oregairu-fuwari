import {test} from 'node:test';
import assert from 'node:assert/strict';
import {queryTraffic,onRequestGet} from '../functions/api/site-stats.js';
const env={CF_ANALYTICS_ACCOUNT:'a'.repeat(32),CF_ANALYTICS_TOKEN:'testing'};
test('traffic request scopes analytics to current hostname and extracts aggregates only',async()=>{
 const fake=async(url,opts)=>{assert.equal(new URL(url).hostname,'api.cloudflare.com');const q=JSON.parse(opts.body).query;assert.match(q,/requestHost:"preview.oregairu.top"/);assert.doesNotMatch(q,/requestHost:"oregairu.top"/);return Response.json({data:{viewer:{accounts:[{h0:[{count:123,sum:{visits:45}}]}]}}});};
 const d=await queryTraffic(env,'preview.oregairu.top',Date.UTC(2026,11,30),fake);assert.equal(d.pageviews,123);assert.equal(d.visits,45);assert.equal(Date.parse(d.windowEnd)-Date.parse(d.windowStart),30*86400000);
});
test('analytics errors never turn into fabricated zero and empty result is valid',async()=>{
 const fake=d=>async()=>Response.json(d);
 await assert.rejects(queryTraffic(env,'oregairu.top',Date.now(),fake({errors:[{message:'denied'}]})));
 const m=await queryTraffic(env,'oregairu.top',Date.now(),fake({data:{viewer:{accounts:[{h0:[],h1:[]}]}}}));assert.equal(m.pageviews,0);assert.equal(m.visits,0);
});
test('unconfigured and unrelated hostname do not access private analytics or D1',async()=>{
 for(const [url,e] of [['https://preview.oregairu.top/api/site-stats',{}],['https://other.example/api/site-stats',env]]){
  const r=await onRequestGet({request:new Request(url),env:e});assert.equal((await r.json()).status,'unconfigured');assert.match(r.headers.get('cache-control'),/no-store/);
 }
});
