import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('home is full bleed from SSR with no deferred resize script or inline offset fallback',()=>{
 const page=read('src/pages/[...page].astro');
 const main=read('src/layouts/MainGridLayout.astro');
 const layout=read('src/layouts/Layout.astro');
 const styles=read('src/styles/custom.css');
 const init=read('src/scripts/page-init.ts');
 assert.match(page,/home=\{isFirstPage\}/);
 assert.match(main,/id="page-width-shell"/);
 assert.match(main,/data-home=\{String\(home\)\}/);
 assert.match(main,/class:list=\{\[\{"onload-animation": !home\}\]\}/);
 const critical=layout.match(/<style is:inline id="home-first-paint">([\s\S]+?)<\/style>/)?.[1]||'';
 assert.ok(critical);
 assert.ok(layout.indexOf(critical)<layout.indexOf('</head>'));
 assert.match(critical,/#page-width-shell:has\(> #main-grid > main\[data-home="true"\]\)\s*\{[^}]*max-width:none/);
 assert.match(critical,/#main-grid:has\(> main\[data-home="true"\]\)\s*\{[^}]*padding-inline:0/);
 assert.match(critical,/\.hero-full\s*\{[^}]*width:100%; margin-inline:0;[^}]*height:100svh; background:#06303f/);
 assert.match(critical,/\.hero-full-img\s*\{[^}]*width:100%; height:100%; object-fit:cover/);
 assert.match(critical,/\.wa-band\s*\{ width:100%; margin-inline:0/);
 assert.doesNotMatch(init,/initPageBleed|destroyPageBleed/);
 assert.doesNotMatch(styles,/var\(--bleed-(?:left|right)/);
 assert.match(styles,/main\[data-home="true"\] \.foyer\s*\{ width:min\(calc\(100% - 2rem\),1240px,calc\(var\(--page-width\) - 2rem\)\)/);
});

test('preview-only bare homepage harness explicitly prohibits script execution',()=>{
 const qa=read('src/pages/qa/first-paint/[size].astro');
 assert.match(qa,/CF_PAGES_BRANCH==="main"\)return \[\]/);
 assert.match(qa,/sandbox="allow-same-origin" src="\/\?qa=first-paint"/);
 assert.doesNotMatch(qa,/allow-scripts/);
});
