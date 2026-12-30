import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("Navbar paints one stationary glass surface without the animated top-edge filler",()=>{
 const navbar=read("src/components/Navbar.astro");
 assert.match(navbar,/<div id="navbar" class="relative z-50">/);
 assert.doesNotMatch(navbar,/<div id="navbar"[^>]*onload-animation|absolute h-8 left-0 right-0 -top-8/);
 assert.match(navbar,/"navbar-surface card-base !overflow-visible/);
 assert.match(navbar,/<NavMenuPanel links=\{links\}>/);
 assert.match(navbar,/<Search client:only="svelte">/);
 assert.match(navbar,/<AuthButton client:only="svelte">/);
});
test("Navbar frosts the direct pane only and never interpolates backdrop filters or its geometry",()=>{
 const css=read("src/styles/custom.css");
 const block=css.match(/#navbar > \.navbar-surface\s*\{([^}]+)\}/)?.[1]||"";
 assert.match(block,/backdrop-filter:\s*blur\(14px\) saturate\(1\.6\)/);
 assert.match(block,/transition-property:\s*background-color, border-color, color;/);
 assert.doesNotMatch(css,/#navbar > div:first-child\s*\{|#navbar \.card-base\s*\{/);
});
