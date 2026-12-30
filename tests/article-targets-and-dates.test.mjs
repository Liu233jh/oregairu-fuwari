import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {ALL_POST_IDS,validPostSlug} from '../functions/api/_post-ids.js';
import {publicTarget} from '../functions/api/_targets.js';
import {articleTime,articleDate,articleSortTime} from '../src/scripts/article-date.ts';
test('static post manifest matches public content, rejects fabricated slugs and quotes',async()=>{
 const dir=new URL('../src/content/posts/',import.meta.url);
 const posts=readdirSync(dir).filter(name=>name.endsWith('.md')).flatMap(name=>{
  const header=readFileSync(new URL(name,dir),'utf8').match(/^---\s*\n([\s\S]*?)\n---/)?.[1]||'';
  if(/^draft:\s*true\s*$/mi.test(header))return [];
  const custom=header.match(/^slug:\s*(.+)$/m)?.[1]?.trim();
  return [custom?.replace(/^["']|["']$/g,'')||name.slice(0,-3)];
 }).sort();
 assert.deepEqual([...ALL_POST_IDS].sort(),posts);
 for(const s of posts)assert.ok(await publicTarget({},s));
 for(const s of ['unknown-post-qa','f0000','__proto__','',null,'season-1.md','../season-1']) {
  assert.equal(validPostSlug(s),false);assert.equal(await publicTarget({},s),false);
 }
});
test('article dates normalize D1 epoch seconds, SQL and ISO for list sorting/display',()=>{
 const time=Date.parse('2026-12-30T03:00:00Z'),seconds=time/1000;
 for(const v of [seconds,String(seconds),time,String(time),'2026-12-30 03:00:00','2026-12-30T03:00:00Z','2026-12-30T11:00:00+08:00']){
  assert.equal(articleTime(v),time);assert.equal(articleDate(v),'2026-12-30');
 }
 assert.ok(articleSortTime(seconds)>articleSortTime('2026-09-20T00:00:00Z'));
 assert.equal(articleDate(null),'日期待核');assert.equal(articleSortTime('bad'),-Infinity);
});
