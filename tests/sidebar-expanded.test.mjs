import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('category and tag widgets render fully open but remain collapsible with correct accessible state',()=>{
 for(const widget of ['Categories','Tags']){
  const s=readFileSync('src/components/widget/'+widget+'.astro','utf8');
  assert.match(s,/isCollapsed=\{isCollapsed\} defaultExpanded/);
 }
 const w=readFileSync('src/components/widget/WidgetLayout.astro','utf8');
 assert.match(w,/initialCollapsed = Boolean\(isCollapsed && !defaultExpanded\)/);
 assert.match(w,/aria-expanded=\{String\(!initialCollapsed\)\}/);
 assert.match(w,/classList\.toggle\("collapsed"\)/);
 assert.match(w,/dataset\.collapsible !== "true"/);
});
