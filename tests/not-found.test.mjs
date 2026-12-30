import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,readdirSync,existsSync } from "node:fs";
import { onRequest as unmatchedApi } from "../functions/api/[[path]].js";
import { onRequest as rootApi } from "../functions/api/index.js";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("custom 404 is a standalone Astro error document, not a client-side homepage redirect",()=>{
 const page=read("src/pages/404.astro");
 assert.match(page,/Astro.response.status\s*=\s*404/);
 assert.match(page,/<meta name="robots" content="noindex, nofollow"\s*\/>/);
 assert.match(page,/<main id="not-found-page">/);
 assert.match(page,/data-pagefind-ignore="all"/);
 assert.match(page,/<form[^>]*action=\{url\("\/archive\/"\)\}[^>]*method="get"[^>]*>/);
 assert.match(page,/name="q"/);
 assert.match(page,/href=\{url\("\/"\)\}/);
 for(const route of ["/works/","/quotes/","/club/","/articles/","/commissions/"])assert.ok(page.includes('url("'+route+'")'));
 assert.doesNotMatch(page,/MainGridLayout|MusicPlayer|AuthButton|location\.(?:assign|replace)|http-equiv=["']refresh|https?:\/\/(?!docs\.astro\.build)/);
 assert.match(page,/localStorage.getItem\("theme"\)/);
 assert.match(page,/prefers-color-scheme:dark/);
 assert.match(page,/max-width:640px/);
});
test("API wildcard and namespace root return genuine 404 JSON without database access or request reflection",async()=>{
 for(const handle of [unmatchedApi,rootApi]){
  for(const method of ["GET","POST","PUT","DELETE","OPTIONS","HEAD"]){
   const response=await handle({request:new Request("https://preview.oregairu.top/api/private/nonexistent?token=do-not-reflect",{method})});
   assert.equal(response.status,404);
   assert.match(response.headers.get("content-type"),/^application\/json/);
   assert.equal(response.headers.get("cache-control"),"no-store");
   assert.match(response.headers.get("x-robots-tag"),/noindex/);
   assert.equal(response.headers.get("x-content-type-options"),"nosniff");
   if(method==="HEAD")assert.equal(await response.text(),"");
   else assert.deepEqual(await response.json(),{error:"接口不存在",code:"NOT_FOUND"});
  }
 }
});
test("Pages invocation manifest covers every existing Function while leaving static/error assets native",()=>{
 const routes=JSON.parse(read("public/_routes.json"));
 assert.deepEqual(routes,{version:1,include:["/api","/api/*"],exclude:[]});
 const functions=new URL("../functions/",import.meta.url);
 assert.deepEqual(readdirSync(functions).filter(name=>!name.startsWith(".")),["api"]);
 assert.ok(existsSync(new URL("api/[[path]].js",functions)));
 assert.ok(existsSync(new URL("api/index.js",functions)));
 assert.ok(existsSync(new URL("api/articles.js",functions)));
 assert.ok(existsSync(new URL("api/auth/request-code.js",functions)));
 assert.ok(existsSync(new URL("api/admin/overview.js",functions)));
 assert.ok(!existsSync(new URL("../public/_redirects",import.meta.url))||!/^\s*\/\*\s+\/index\.html\s+200\b/m.test(read("public/_redirects")));
 const headers=read("public/_headers");
 assert.match(headers,/\/404\s+X-Robots-Tag: noindex, nofollow\s+Cache-Control: no-store/);
 assert.match(headers,/\/404\.html\s+X-Robots-Tag: noindex, nofollow\s+Cache-Control: no-store/);
});
test("search destination consumes the exact q query without extra client redirect code",()=>{
 const archive=read("src/scripts/archive-index.ts");
 assert.match(archive,/keyword:\s*params.get\("q"\)/);
 const panel=read("src/components/ArchivePanel.svelte");
 assert.match(panel,/parseArchiveFilters\(location.search\)/);
});
