import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("site-wide OpenGraph and Twitter card use one original local 1200 × 630 image",()=>{
 const layout=readFileSync(new URL("../src/layouts/Layout.astro",import.meta.url),"utf8");
 assert.match(layout,/new URL\(url\("\/social\/spring-archive-v1\.jpg"\), previewBuild \? "https:\/\/preview\.oregairu\.top" : canonical\.origin\)/);
 for(const field of ["og:image","og:image:width","og:image:height","og:image:alt","og:image:type"])assert.ok(layout.includes(`property="${field}"`));
 assert.match(layout,/name="twitter:image" content=\{socialImage.href\}/);
 assert.match(layout,/name="robots" content="noindex, nofollow"/);
 const img=readFileSync(new URL("../public/social/spring-archive-v1.jpg",import.meta.url));
 assert.ok(img.length<100*1024,"should not become a large preview asset");
 assert.equal(img.readUInt16BE(0),0xffd8);
 let pos=2,width=0,height=0;
 while(pos<img.length-8){
  if(img[pos++]!==0xff)continue;
  let marker=img[pos++];
  while(marker===0xff)marker=img[pos++];
  if(marker===0xd9||marker===0xda)break;
  if(marker===0xd8||(marker>=0xd0&&marker<=0xd7))continue;
  const length=img.readUInt16BE(pos);
  if([0xc0,0xc1,0xc2,0xc3].includes(marker)){height=img.readUInt16BE(pos+3);width=img.readUInt16BE(pos+5);break;}
  if(length<2)break;
  pos+=length;
 }
 assert.equal(width,1200);assert.equal(height,630);
});
