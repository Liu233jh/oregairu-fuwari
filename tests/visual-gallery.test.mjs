import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const page=readFileSync("src/pages/gallery.astro","utf8");
const component=readFileSync("src/components/VisualGallery.svelte","utf8");
test("visual archive has three distinct source-aware sections using local art",()=>{
 for(const name of ["wallpapers","posters","illustrations"])assert.ok(page.includes('id:"'+name+'"'));
 assert.match(page,/data\.map/);assert.match(page,/seasons\[i\]\.source/);
 assert.match(page,/AI 绘制同人/);assert.match(page,/并非官方授权原画全集/);
 assert.doesNotMatch(page,/<img\s+src=["']https?:/);
});
test("gallery uses lazy thumbnail cards and a single native dialog, with a no-JS fallback",()=>{
 assert.match(component,/loading="lazy"/);
 assert.match(component,/<a href=\{item.full\} target="_blank"/);
 assert.equal((component.match(/<dialog /g)||[]).length,1);
 assert.match(component,/#if current[\s\S]*src=\{current.full\}/);
 assert.match(component,/ArrowLeft/);assert.match(component,/ArrowRight/);
 assert.match(component,/trigger\?\.focus/);
});
