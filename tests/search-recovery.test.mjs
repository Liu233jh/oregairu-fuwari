import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {highlightQuote} from '../src/scripts/quote-highlight.ts';
import {settleSearchTask} from '../src/scripts/search-recovery.ts';
test('quote highlighting matches literal text before HTML escaping',()=>{
 assert.equal(highlightQuote('A & B','amp'),'A &amp; B');
 assert.equal(highlightQuote('A & B','&'),'A <mark class="q-mark">&amp;</mark> B');
 assert.equal(highlightQuote('<script>','<script>'),'<mark class="q-mark">&lt;script&gt;</mark>');
 assert.equal(highlightQuote('a.b aXb','a.b'),'<mark class="q-mark">a.b</mark> aXb');
});
test('search distinguishes empty from error and timeout',async()=>{
 assert.deepEqual(await settleSearchTask(Promise.resolve([])),{items:[],failed:false});
 assert.deepEqual(await settleSearchTask(Promise.resolve(['hit'])),{items:['hit'],failed:false});
 assert.deepEqual(await settleSearchTask(Promise.reject(Error('offline'))),{items:[],failed:true});
 assert.deepEqual(await settleSearchTask(new Promise(()=>{}),5),{items:[],failed:true});
 const source=readFileSync('src/components/Search.svelte','utf8');assert.match(source,/searchFailures === 0 && result.length === 0/);assert.match(source,/scheduleSearch\(lastQuery,lastDesktop,true\)/);
});
