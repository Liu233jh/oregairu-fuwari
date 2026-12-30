import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(p,'utf8');

test('sidebar character identity is a contextual guide, not an author card',()=>{
 const profile=read('src/components/widget/Profile.astro');
 assert.match(profile,/奉仕部导览/);
 assert.match(profile,/src=\{config.avatar/);
 assert.match(profile,/雪之下雪乃的角色插画/);
 for(const [name,path] of [['她的语录','/quotes/?char=yukino'],['雪乃档案','/character/'],['部室互动','/club/']]){
  assert.ok(profile.includes(name));
  assert.ok(profile.includes(path));
 }
 assert.match(profile,/<nav class="guide-links" aria-label=/);
 assert.match(profile,/href=\{url\(route.path\)\}/);
 assert.doesNotMatch(profile,/Profile Image of the Author|target="_blank"|rel="me"|config\.links|btn-regular rounded-lg/);
 assert.match(read('src/content/spec/about.md'),/https:\/\/space\.bilibili\.com\/543388364/);
});
test('account, administrator and character exhibits use an SSR full-width marker',()=>{
 for(const page of ['me','admin','admin/panel','admin/commissions','character','yui','iroha','club']){
  assert.match(read('src/pages/'+page+'.astro'),/<MainGridLayout exhibit=\{true\}/,page);
 }
 const main=read('src/layouts/MainGridLayout.astro');
 assert.match(main,/data-exhibit=\{String\(exhibit\)\}/);
 assert.match(main,/\{exhibit \? <div id="sidebar" hidden aria-hidden="true"><\/div> : <SideBar/);
 assert.ok(main.indexOf('id="swup-container"')<main.indexOf('id="sidebar"'));
 assert.match(read('src/layouts/Layout.astro'),/#swup-container\[data-exhibit="true"\][^}]+display:none !important/);
 assert.match(read('src/layouts/Layout.astro'),/#main-grid > main\[data-exhibit="true"\][^}]+grid-column:1\/-1/);
});
test('articles and legacy archive pagination preserve reading sidebar, mobile ordering and original filters',()=>{
 const post=read('src/pages/posts/[...slug].astro');
 assert.match(post,/<MainGridLayout banner=/);
 assert.doesNotMatch(post,/<MainGridLayout exhibit=\{true\}/);
 const sidebar=read('src/components/widget/SideBar.astro');
 assert.match(sidebar,/<Categories\b/);assert.match(sidebar,/<Tag\b/);
 assert.match(sidebar,/<Profile><\/Profile>/);
 const main=read('src/layouts/MainGridLayout.astro');
 assert.match(main,/row-start-2 row-end-3 col-span-2 lg:row-start-1/);
 assert.match(main,/headings=\{headings\}/);
 assert.match(read('src/pages/[...page].astro'),/exhibit=\{isFirstPage\} home=\{isFirstPage\}/);
 assert.match(read('src/styles/article-reading.css'),/\[data-reader-focus="true"\]\)\>#sidebar\{display:none\}/);
});
