import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,statSync} from 'node:fs';import sharp from 'sharp';
const data=JSON.parse(readFileSync('src/data/hero-wallpapers.json','utf8'));
test('gallery candidates have true widths and preserve existing full-size art',async()=>{
 for(const s of data){
  const original=await sharp('public'+s.desktop).metadata(); assert.equal(original.width,s.desktopWidth);
  assert.ok((await sharp('public'+s.large).metadata()).width>=s.desktopWidth);
  for(const w of [640,960]){
   const f=`public/hero-wallpapers/v1/${s.id}-gallery-${w}-v1.webp`,m=await sharp(f).metadata();
   assert.equal(m.width,w);assert.equal(m.height,Math.round(w*original.height/original.width));assert.ok(statSync(f).size<statSync('public'+s.desktop).size);
  }
 }
 const src=readFileSync('src/pages/gallery.astro','utf8'),view=readFileSync('src/components/VisualGallery.svelte','utf8');
 assert.match(src,/full:url\(item\.large\)/);assert.match(src,/full:art\.src/);assert.match(view,/src=\{current\.full\}/);assert.match(view,/srcset=\{item\.cardSrcset\?\?/);
});
test('3G stops speculative model/book fetches while regular cover loading remains',()=>{
 for(const f of ['src/scripts/page-init.ts','src/components/WorksTimeline.svelte'])assert.match(readFileSync(f,'utf8'),/\^3g\$/);
 assert.match(readFileSync('src/components/WorksTimeline.svelte','utf8'),/src=\{url\(novelCovers\[v\]\.cover\)\}/);
});
test('large exhibit images and gallery enlargement use native sources',async()=>{
 const club=readFileSync('src/pages/club.astro','utf8'),quotes=readFileSync('src/pages/quotes.astro','utf8'),hero=readFileSync('src/components/HomeHero.astro','utf8'),gallery=readFileSync('src/pages/gallery.astro','utf8');
 assert.match(club,/srcset=\{roomSrcset\}/);assert.match(club,/club-restored\.webp/);assert.equal((await sharp("src/assets/images/exhibition/club-restored.webp").metadata()).width,1672);assert.equal((await sharp("src/assets/images/exhibition/club.webp").metadata()).width,832);assert.match(quotes,/src=\{quoteArt\.src\}/);
 assert.match(hero,/\$\{wideArt\.src\} \$\{wideArt\.width\}w/);assert.match(hero,/src=\{wideArt\.src\} width=\{wideArt\.width\}/);
 assert.match(gallery,/full:item\.image\.src/);
 assert.equal((await sharp('src/assets/images/wide-art.webp').metadata()).width,2400);
});
