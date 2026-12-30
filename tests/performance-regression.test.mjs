import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sharedRead} from '../src/scripts/shared-read.ts';
test('in-flight article reads are coalesced, but personal snapshots are not cached',async()=>{
 const original=globalThis.fetch;let count=0,resolve;
 globalThis.fetch=()=>{count++;return new Promise(r=>resolve=r)};
 try{
  const a=sharedRead('/api/perf-test'),b=sharedRead('/api/perf-test');
  assert.equal(a,b);assert.equal(count,1);
  resolve({json:async()=>({count})});assert.deepEqual(await a,{count:1});
  const c=sharedRead('/api/perf-test');assert.equal(count,2);resolve({json:async()=>({count})});await c;
 }finally{globalThis.fetch=original}
});
test('mutation refresh does not reuse a pending old read',async()=>{
 const original=globalThis.fetch;const resolvers=[];
 globalThis.fetch=()=>new Promise(r=>resolvers.push(r));
 try{
  const old=sharedRead('/api/perf-fresh'),fresh=sharedRead('/api/perf-fresh',true);
  assert.notEqual(old,fresh);assert.equal(resolvers.length,2);
  resolvers[0]({json:async()=>'old'});await old;
  assert.equal(sharedRead('/api/perf-fresh'),fresh);
  resolvers[1]({json:async()=>'new'});assert.equal(await fresh,'new');
 }finally{globalThis.fetch=original}
});
test('homepage JS has no eager heavy search, lightbox engine or custom scrollbar hydration',()=>{
 const layout=readFileSync('src/layouts/Layout.astro','utf8');
 const navbar=readFileSync('src/components/Navbar.astro','utf8');
 assert.doesNotMatch(navbar,/loadPagefind/);
 assert.doesNotMatch(layout,/import .*from ['"]overlayscrollbars['"]/);
 assert.match(layout,/pswpModule: \(\) => import\("photoswipe"\)/);
 assert.match(layout,/if\(!document.querySelector\("\.custom-md img, #post-cover img"\)\)return/);
 const css=readFileSync('src/styles/custom.css','utf8');
 assert.doesNotMatch(css,/\{ top: 110%; transform/,'Petals must not animate layout top');
 assert.match(css,/hero-full\.is-resting \.sakura-petal/);
});

test('SSR timeline view waits for hydration, while marking waits for identity; search result clicks dismiss panel',()=>{
 const timeline=readFileSync(new URL('../src/components/WorksTimeline.svelte',import.meta.url),'utf8');
 const search=readFileSync(new URL('../src/components/Search.svelte',import.meta.url),'utf8');
 assert.match(timeline,/<button disabled=\{!mounted\} class:active/);
 assert.match(timeline,/<button disabled=\{!ready\} class:watched/);
 assert.match(search,/on:click=\{closeResults\}/);
 assert.match(search,/classList\.add\("float-panel-closed"\)/);
});
