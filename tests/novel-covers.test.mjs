import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const timeline=readFileSync('src/data/works-timeline.ts','utf8');
const covers=JSON.parse(readFileSync('src/data/novel-covers.json','utf8'));
const volumes=JSON.parse(timeline.match(/export const volumes=(\[.*?\]) as const/)[1]);
test('original Japanese cover metadata covers all 18 independently tracked volumes',()=>{
 assert.equal(volumes.length,18);
 assert.deepEqual(Object.keys(covers).sort(),[...volumes].sort());
 const isbn=new Set(),image=new Set();
 for(const v of volumes){
  const x=covers[v];
  assert.match(x.isbn,/^978409\d{7}$/);
  const digits=x.isbn.split('').map(Number);
  assert.equal(digits.reduce((a,d,i)=>a+d*(i%2?3:1),0)%10,0);
  assert.equal(x.publisher,'https://www.shogakukan.co.jp/books/'+x.isbn.slice(4,12));
  assert.equal(x.source,'https://openlibrary.org/isbn/'+x.isbn);
  assert.match(x.coverSource,/^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-M\.jpg\?default=false$/);
  assert.equal(x.cover,'/novel-covers/v1/'+x.isbn+'.webp');
  assert.ok(x.width>=100&&x.height>=150&&x.height>x.width);
  const bytes=readFileSync('public'+x.cover);
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.ok(bytes.length<25*1024,'Cover must remain a lightweight thumbnail');
  isbn.add(x.isbn);image.add(x.cover);
 }
 assert.equal(isbn.size,18);assert.equal(image.size,18);
});

test('asset-loading paths do not rely on third-party cover, icon, math or GitHub-card services',()=>{
 const works=readFileSync('src/pages/works.astro','utf8');
 const layout=readFileSync('src/layouts/Layout.astro','utf8');
 const component=readFileSync('src/components/WorksTimeline.svelte','utf8');
 assert.doesNotMatch(works,/covers\.openlibrary\.org|archive\.org/);
 assert.match(component,/src=\{url\(novelCovers\[v\]\.cover\)\}/);
 assert.match(component,/img\.src=url\(novelCovers\[v\]\.cover\)/);
 assert.match(layout,/url\('\/vendor\/katex\/0\.16\.27\/katex\.min\.css'\)/);
 assert.doesNotMatch(layout,/cdn\.jsdelivr/);
 for(const file of ['Search.svelte','LightDarkSwitch.svelte','widget/DisplaySettings.svelte']){
  const source=readFileSync('src/components/'+file,'utf8');
  assert.match(source,/LocalIcon\.svelte/);
  assert.doesNotMatch(source,/@iconify\/svelte/);
 }
 const card=readFileSync('src/plugins/rehype-component-github-card.mjs','utf8');
 assert.doesNotMatch(card,/api\.github\.com|fetch\(/);
});
