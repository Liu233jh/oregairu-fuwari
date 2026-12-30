import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const body=readFileSync('src/components/PerformanceProbe.astro','utf8').split('<script is:inline>')[1].split('</script>')[0];
function probe(search){
 const handlers=new Map(),root={dataset:{}};
 class Observer{ static supportedEntryTypes=['largest-contentful-paint','layout-shift','event','paint'];constructor(cb){this.cb=cb}observe(o){handlers.set(o.type,this.cb)}disconnect(){}}
 runInNewContext(body,{URLSearchParams,location:{search},document:{documentElement:root,addEventListener(){}},window:{addEventListener(){}},performance:{getEntriesByType:()=>[{responseStart:120}]},PerformanceObserver:Observer});
 return {read:()=>JSON.parse(root.dataset.perfLab),emit:(type,entries)=>handlers.get(type)({getEntries:()=>entries}),root,handlers};
}
test('probe is preview-only, opt-in and never transfers data',()=>{
 const layout=readFileSync('src/layouts/Layout.astro','utf8');assert.match(layout,/\{previewBuild && <PerformanceProbe \/>\}/);
 const off=probe('');assert.equal(off.handlers.size,0);assert.deepEqual(off.root.dataset,{});
 assert.doesNotMatch(body,/fetch\(|sendBeacon|localStorage|sessionStorage/);
});
test('lab probe captures observed real candidates, layout session windows and grouped interaction latency',()=>{
 const p=probe('?qa=perf');assert.equal(p.read().cls,0);assert.equal(p.read().interactionSampleMs,null);
 p.emit('largest-contentful-paint',[{startTime:510},{startTime:680}]);p.emit('paint',[{name:'first-contentful-paint',startTime:310}]);
 p.emit('layout-shift',[{startTime:100,value:.04},{startTime:180,value:.03},{startTime:190,value:.5,hadRecentInput:true},{startTime:1700,value:.05}]);
 p.emit('event',[{interactionId:1,duration:40},{interactionId:1,duration:48},{interactionId:2,duration:16},{interactionId:0,duration:100}]);
 const x=p.read();assert.equal(x.lcpMs,680);assert.equal(x.fcpMs,310);assert.equal(x.ttfbMs,120);assert.equal(x.cls,.07);assert.equal(x.interactionSamples,2);assert.equal(x.interactionSampleMs,48);
});
