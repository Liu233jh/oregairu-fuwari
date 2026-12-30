import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
const root=process.argv[2]||"dist/client";
const path=join(root,"404.html");
assert.ok(existsSync(path),"Top-level 404.html required: Cloudflare Pages otherwise renders index.html with 200");
const html=readFileSync(path,"utf8");
assert.match(html,/<meta[^>]*name="robots"[^>]*content="noindex, nofollow"/);
assert.match(html,/<main[^>]*id="not-found-page"/);
assert.match(html,/<body[^>]*data-pagefind-ignore="all"/);
assert.match(html,/<form[^>]*action="(?:\/oregairu-fuwari)?\/archive\/"[^>]*method="get"/);
assert.match(html,/name="q"/);
assert.doesNotMatch(html,/id="(?:swup-container|config-carrier|quote-grid)"|<meta[^>]*http-equiv="refresh"/);
const urls=JSON.parse(readFileSync(join(root,"_routes.json"),"utf8"));
assert.deepEqual(urls,{version:1,include:["/api","/api/*"],exclude:[]});
for(const name of readdirSync(root).filter(n=>/^sitemap(?:-\d+)?\.xml$/.test(n))){
  assert.doesNotMatch(readFileSync(join(root,name),"utf8"),/<loc>[^<]*\/404(?:\.html)?\/?<\/loc>/,"404 page must not be present in sitemap");
}
console.log("404.html, self-contained search/links, noindex, routes manifest and sitemap verified.");
