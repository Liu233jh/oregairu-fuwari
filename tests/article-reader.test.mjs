import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {articleProgress, activeArticleHeading, parseOnlineArticle} from '../src/scripts/article-reader-state.ts';

test('progress only tracks body start to last visible line and obeys boundaries',()=>{
 assert.equal(articleProgress(900,2500,80,800),0);
 assert.equal(articleProgress(80,1680,80,800),0);
 assert.equal(articleProgress(-360,1240,80,800),50);
 assert.equal(articleProgress(-800,800,80,800),100);
 assert.equal(articleProgress(-2000,-400,80,800),100);
 assert.equal(articleProgress(200,400,80,800),100);
 assert.equal(articleProgress(900,1100,80,800),0);
});
test('heading tracking follows the viewport, including before the first heading',()=>{
 assert.equal(activeArticleHeading([90,200,500],80),-1);
 assert.equal(activeArticleHeading([-20,75,600],80),1);
 assert.equal(activeArticleHeading([-200,-80,40],80),2);
 assert.equal(activeArticleHeading([],80),-1);
});
test('online section structure retains all prose and stable unique heading anchors',()=>{
 const result=parseOnlineArticle('首段\n\n# 标题\n第一行\n第二行\n\n普通段\n\n### 子节\n\n## 标题');
 assert.deepEqual(result.map(x=>x.text),['首段','标题','第一行\n第二行','普通段','子节','标题']);
 assert.deepEqual(result.filter(x=>x.kind==='heading').map(x=>[x.id,x.depth]),[['online-section-2',2],['online-section-4',3],['online-section-5',2]]);
});
test('tools are shared by static and online articles; no global site or music coupling',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const staticPage=read('src/pages/posts/[...slug].astro');
 const online=read('src/components/ArticleView.svelte');
 for(const source of [staticPage,online]){
  assert.match(source,/data-reader-shell/);
  assert.match(source,/<ReadingTools/);
  assert.match(source,/data-reader-content/);
  assert.ok(source.indexOf('<ReadingTools')<source.indexOf('<ArticleActions'));
  assert.ok(source.indexOf('<ArticleActions')<source.indexOf('<Comments'));
 }
 const tools=read('src/components/ReadingTools.svelte');
 assert.match(tools,/AbortController/);
 assert.match(tools,/cancelAnimationFrame/);
 assert.match(tools,/aria-valuenow=\{progress\}/);
 assert.match(tools,/aria-current=\{i===active\?'location'/);
 assert.doesNotMatch(tools,/localStorage|fetch\(|music-player|\.play\(/);
});

test('reading toolbar is the only frosted layer with an opaque reduced-transparency fallback',()=>{
 const css=readFileSync(new URL('../src/styles/article-reading.css',import.meta.url),'utf8');
 assert.match(css,/@supports[^\n]+backdrop-filter:blur\(3px\)/);
 assert.match(css,/background:color-mix\(in srgb,var\(--reader-surface\) 58%,transparent\)/);
 assert.match(css,/backdrop-filter:blur\(3px\) saturate\(108%\)/);
 assert.match(css,/@media\(max-width:600px\)[^\n]+backdrop-filter:blur\(2px\)/);
 assert.match(css,/@media\(prefers-reduced-transparency:reduce\)[\s\S]*?background:var\(--reader-surface\);-webkit-backdrop-filter:none;backdrop-filter:none/);
 assert.match(css,/\.spring-reader \.reader-toc \{[\s\S]*?background:var\(--reader-surface\)/);
});
