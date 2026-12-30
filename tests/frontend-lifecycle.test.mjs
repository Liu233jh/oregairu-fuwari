import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

test("fixed hue has no hidden DisplaySettings island to hydrate", () => {
 const navbar=readFileSync(new URL("../src/components/Navbar.astro",import.meta.url),"utf8");
 assert.match(navbar,/\{!siteConfig\.themeColor\.fixed\s*&&\s*<DisplaySettings client:only="svelte">/);
 // Nonfixed builds still render both the picker and the trigger.
 assert.match(navbar,/\{!siteConfig\.themeColor\.fixed\s*&&\s*\(\s*<button aria-label="Display Settings"/);
});

test("page lifecycle dedupes repeated Swup events by main DOM identity, not pathname", () => {
 const script=readFileSync(new URL("../src/scripts/page-init.ts",import.meta.url),"utf8");
 assert.match(script,/document\.querySelector<HTMLElement>\("main"\);\s*if \(main === initializedMain\) return;\s*initializedMain = main;/);
 assert.ok(script.indexOf("initHeroTyping();") < script.indexOf("await quoteModule"),"hero initialization should not wait for quote chunk");
 assert.match(script,/if\s*\(version===dispatchVersion\)\s*await m\.initQuotes\(\)/);
 assert.match(script,/if \(version === dispatchVersion\) initializedMain = undefined;/);
 assert.match(script,/swup:page:view/);
 assert.match(script,/swup:content:replace/);
 assert.match(script,/popstate/);
});
