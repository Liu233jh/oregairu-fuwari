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

test('cold and stale snapshots never wait for remote analytics; refresh lease deduplicates',async()=>{
 const host='preview.oregairu.top',request=new Request('https://'+host+'/api/site-stats'),now=Date.now();
 let row=null,fetchCalls=0,finish,background=[];
 const database={prepare(sql){return {bind(...args){return {
  async first(){return row&&{...row};},
  async run(){
   if(sql.startsWith('INSERT')){row??={host,refresh_after:0};return {meta:{changes:1}};}
   if(sql.includes('AND refresh_after<=?')){if(row.refresh_after>args[3])return {meta:{changes:0}};row={...row,refresh_after:args[0],refresh_nonce:args[1]};return {meta:{changes:1}};}
   if(sql.includes('SET pageviews=')){if(row.refresh_nonce!==args[7])return {meta:{changes:0}};row={...row,pageviews:args[0],visits:args[1],window_start:args[2],window_end:args[3],updated_at:args[4],refresh_after:args[5],refresh_nonce:null};return {meta:{changes:1}};}
   throw Error(sql);
  }
 };}};}};
 const oldFetch=globalThis.fetch;
 globalThis.fetch=async()=>{fetchCalls++;return new Promise(resolve=>{finish=()=>resolve(Response.json({data:{viewer:{accounts:[{h0:[{count:321,sum:{visits:123}}]}]}}}));});};
 try{
  const ctx={request,env:{...env,DB:database},waitUntil:p=>background.push(p)};
  let d=await (await onRequestGet(ctx)).json();assert.equal(d.status,'pending');assert.equal(d.refreshing,true);assert.equal(fetchCalls,1);
  d=await (await onRequestGet(ctx)).json();assert.equal(d.status,'pending');assert.equal(fetchCalls,1);
  finish();await Promise.all(background);
  d=await (await onRequestGet(ctx)).json();assert.equal(d.pageviews,321);assert.equal(d.status,'ready');assert.equal(fetchCalls,1);
  row.updated_at=now-3*3600000;row.refresh_after=0;
  d=await (await onRequestGet(ctx)).json();assert.equal(d.status,'stale');assert.equal(d.refreshing,true);assert.equal(d.pageviews,321);assert.equal(fetchCalls,2);
  finish();await Promise.all(background);
 }finally{globalThis.fetch=oldFetch;}
});
