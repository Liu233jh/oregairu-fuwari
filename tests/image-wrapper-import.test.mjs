import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

test("dynamic image wrapper never imports route, component, CSS or JS modules", () => {
 const text=readFileSync(new URL("../src/components/misc/ImageWrapper.astro",import.meta.url),"utf8");
 const glob=text.match(/import\.meta\.glob<ImageMetadata>\("\.\.\/\.\.\/\*\*\/\*\.\{([^}]+)\}"/);
 assert.ok(glob,"ImageWrapper must restrict glob to filename extensions");
 assert.deepEqual(new Set(glob[1].split(",").map(s=>s.toLowerCase())),new Set(["avif","webp","png","jpg","jpeg","gif","svg","tiff"]));
 assert.doesNotMatch(text,/import\.meta\.glob<ImageMetadata>\("\.\.\/\.\.\/\*\*"/);
 assert.match(text,/if \(!file\) \{[\s\S]*?\} else \{\s*img = await file\(\);/);
});

test('shared base style dependencies are explicit after narrowing the image glob',()=>{
 const layout=readFileSync(new URL('../src/layouts/Layout.astro',import.meta.url),'utf8');
 for(const name of ['variables.styl','main.css','markdown.css','markdown-extend.styl','expressive-code.css','photoswipe.css','scrollbar.css','transition.css','custom.css']){
  assert.ok(layout.includes('import "../styles/'+name+'"'),name);
 }
});
