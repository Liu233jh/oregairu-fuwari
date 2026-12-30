import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(p,'utf8');
test('desktop control dock cannot inflate stage row and mobile keeps a viewport-bounded scroller',()=>{
 const css=source('src/styles/custom.css');
 const component=source('src/components/Live2DConsole.astro');
 const desktop=css.split('@media (min-width:901px) {').at(-1).split('@media (max-width:900px) {')[0];
 assert.match(desktop,/\.l2d-control-dock\s*\{[^}]*contain:size;[^}]*min-height:0/);
 assert.match(desktop,/\.l2d-control-scroll\s*\{[^}]*flex:1;[^}]*overflow-y:auto/);
 assert.match(css,/\.l2d-console:has\(\.l2d-stage\[data-poster=false\]\) \.l2d-control-scroll\s*\{[^}]*overflow-y:auto;[^}]*overscroll-behavior-y:contain/);
 assert.match(css,/\.l2d-console \.l2d-stage\s*\{[^}]*49svh/);
 assert.match(component,/l2d-mobile-stage-link/);
 assert.doesNotMatch(component,/\{selectable && <header class="l2d-dock-header"/);
 assert.match(source("src/scripts/live2d-page.ts"),/const fitted = mobileStageFit\(w,h,mw,mh\)/);
 assert.match(source("src/scripts/live2d-page.ts"),/revealStage\(\)[\s\S]*?scrollIntoView/);
 assert.match(css,/\.l2d-unified:has\(\.l2d-stage\[data-poster=true\]\) \.l2d-control-dock\s*\{ display:none/);
 assert.match(component,/class="l2d-control-scroll"[^>]*>[\s\S]*?<fieldset id="l2d-controls"/);
 for(const id of ['outfit-row','pose-row','expr-row','effect-row','motion-row','transition-row','opt-follow','opt-speak'])assert.match(component,new RegExp('id="'+id+'"'));
});
test('layout fixture is preview-only, does not allocate Live2D or expose controls for actual loading',()=>{
 const qa=source('src/pages/qa/live2d/[mode].astro');
 assert.match(qa,/CF_PAGES_BRANCH==="main"\)return \[\]/);
 assert.match(qa,/selectable layoutPreview/);
 assert.match(source('src/scripts/page-init.ts'),/\.l2d-console:not\(\[data-layout-preview="true"\]\)/);
 assert.match(source('src/scripts/live2d-page.ts'),/root\.dataset\.layoutPreview === "true"/);
 assert.match(source('src/components/Live2DConsole.astro'),/disabled=\{!layoutPreview\}/);
});

test('outfit switch leaves the current model visible and announces actual completion',()=>{
 const sourceCode=source('src/scripts/live2d-page.ts');
 assert.match(source('src/components/Live2DConsole.astro'),/id="l2d-outfit-notice"/);
 assert.match(sourceCode,/isOutfitSwitch\(selection\)[\s\S]*?outfitNotice\("loading", "正在换装 · "/);
 assert.match(sourceCode,/this\.finishLoad\(outfitChanged\)/);
 assert.match(sourceCode,/if \(!outfitChanged && !matchMedia/);
 assert.match(sourceCode,/outfitNotice\("complete", "已换装 · "/);
 assert.match(sourceCode,/this\.clearOutfitNotice\(\);\s*cancelAnimationFrame/);
});

test('standalone role pages have a complete shared navigation including Iroha and a deterministic return link',()=>{
 const component=source('src/components/Live2DConsole.astro');
 for(const href of ['/character/','/yui/','/iroha/']) assert.ok(component.includes('href:"'+href+'"'));
 assert.match(component,/aria-label="角色快速切换"/);
 assert.match(component,/aria-current=\{c.key===key\?"page":undefined\}/);
 assert.match(component,/l2d-role-return[^\n]*返回奉仕部/);
 for(const page of ['character','yui','iroha']) assert.doesNotMatch(source('src/pages/'+page+'.astro'),/class="pill-btn char-link no-underline"/);
});

test('the desktop workbench and GPU-off guide are shared by both independent and unified routes',()=>{
 const component=source('src/components/Live2DConsole.astro');
 assert.match(component,/class:list=\{\["l2d-console", "l2d-unified", \{"l2d-standalone":!selectable\}\]/);
 assert.match(component,/<aside class="l2d-exhibit-guide"/);
 assert.match(source('src/styles/custom.css'),/calc\(100svh - 8.5rem\)/);
});

test('all dossier headers share compact identity, role context and spoiler controls above the spaced details',()=>{
 const header=source('src/components/CharacterDossierHeader.astro');
 assert.match(header,/character-dossier-identity/);
 assert.match(header,/character-dossier-context/);
 assert.match(header,/data-spoiler-toggle/);
 for(const [page,key] of [['character','yukino'],['yui','yui'],['iroha','iroha']]){
  const markup=source('src/pages/'+page+'.astro');
  assert.ok(markup.includes('<CharacterDossierHeader character="'+key+'"'));
  assert.match(markup,/character-detail-grid/);
 }
 assert.match(source('src/styles/custom.css'),/\.l2d-standalone \+ \.character-detail-grid\{margin-top:/);
});
