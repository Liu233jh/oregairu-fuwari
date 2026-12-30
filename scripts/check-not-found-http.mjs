// Run against an authorized preview deployment after the build has propagated.
// GET/HEAD only; deliberately absent randomized routes avoid stale CDN checks.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base=process.argv[2];
assert.ok(base,"Usage: node scripts/check-not-found-http.mjs https://preview.oregairu.top/");
const origin=new URL(base);
assert.equal(origin.protocol,"https:","Use HTTPS preview site");
if(origin.hostname==="oregairu.top"||origin.hostname==="www.oregairu.top")throw new Error("Use the preview site, not production");
const token="qa-missing-"+randomUUID().slice(0,8);
async function check(path,method="GET"){
 const response=await fetch(new URL(path,origin),{method,redirect:"follow",cache:"no-store",signal:AbortSignal.timeout(15000)});
 const type=response.headers.get("content-type")||"";
 console.log(method,path,response.status,type);
 return response;
}
for(const path of ["/"+token+"/","/posts/"+token+"/","/_astro/"+token+".css","/avatars/"+token+".webp"]){
 const response=await check(path);
 assert.equal(response.status,404,"Missing routes/assets must not be index.html HTTP 200");
 if((response.headers.get("content-type")||"").includes("text/html")){
  const html=await response.text();
  // Cached bundles use a deliberately lightweight asset-only 404.
  if (!path.startsWith("/_astro/")) assert.match(html,/id="not-found-page"/);
  assert.match(html,/<meta[^>]*name="robots"[^>]*content="noindex,\s*nofollow"/);
 }
}
assert.equal((await check("/"+token+"/","HEAD")).status,404);
for(const path of ["/api","/api/"+token,"/api/admin/"+token]){
 const response=await check(path);
 assert.equal(response.status,404);
 assert.match(response.headers.get("content-type"),/^application\/json/);
 assert.match(response.headers.get("cache-control"),/no-store/);
 assert.match(response.headers.get("x-robots-tag"),/noindex/);
 assert.equal((await response.json()).code,"NOT_FOUND");
}
assert.equal((await check("/api/"+token,"HEAD")).status,404);
for(const path of ["/","/archive/","/works/","/club/","/quotes/","/articles/"]){
 assert.equal((await check(path)).status,200,"Existing public route must remain available");
}
const api=await check("/api/articles");
assert.equal(api.status,200,"Concrete API remains routed before the catchall");
assert.match(api.headers.get("content-type"),/^application\/json/);
assert.ok(Array.isArray((await api.json()).articles));
console.log("Preview HTTP routing, real 404 and API specificity verified.");
