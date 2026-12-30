import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {quoteShareUrl,quoteShareMarkup,copyShareLink} from "../src/scripts/quote-share.ts";
test("permanent links contain only canonical public IDs, never private filters",()=>{
 const c=JSON.parse(readFileSync(new URL("../src/data/quote-curation.json",import.meta.url),"utf8"));
 for(const id of c.active){
  const link=new URL(quoteShareUrl(id,"https://preview.oregairu.top/","/quotes/?scope=favorites&source=pending&char=yui&page=8#private"));
  assert.equal(link.origin,"https://preview.oregairu.top");
  assert.equal(link.pathname,"/quotes/");
  assert.deepEqual([...link.searchParams],[["quote",id]]);
  assert.equal(link.hash,"");
 }
 assert.equal(quoteShareUrl("q0001","https://example.test","/oregairu-fuwari/quotes/"),"https://example.test/oregairu-fuwari/quotes/?quote=q0001");
 assert.throws(()=>quoteShareUrl("q001?scope=favorites","https://preview.oregairu.top"));
 assert.throws(()=>quoteShareUrl("f0000","https://example.test","//evil.test/quotes/"));
 assert.throws(()=>quoteShareUrl("f0000","javascript:alert(1)"));
});
test("share markup remains a keyboard-accessible button, rejects injected IDs",()=>{
 const markup=quoteShareMarkup("f0000");
 assert.match(markup,/<button type="button"/);
 assert.match(markup,/data-qshare="f0000"/);
 assert.match(markup,/aria-label="复制该条语录的分享链接"/);
 assert.equal(quoteShareMarkup('f0000" onclick="x'),"");
});
test("clipboard succeeds once or falls back without falsely claiming success",async()=>{
 let writes=0,fallbacks=0;
 assert.equal(await copyShareLink("https://example.test/quotes/?quote=f0000",{writeText:async value=>{assert.match(value,/quote=f0000/);writes++}},()=>{fallbacks++;return true}),true);
 assert.equal(writes,1);assert.equal(fallbacks,0);
 assert.equal(await copyShareLink("link",{writeText:async()=>{throw Error("denied")}},()=>{fallbacks++;return false}),false);
 assert.equal(fallbacks,1);
 assert.equal(await copyShareLink("link",undefined,()=>true),true);
 assert.equal(await copyShareLink("link",undefined,()=>{throw Error("unsupported")}),false);
});
test("share card uses public resolver and text nodes, not favorite or account data",()=>{
 const module=readFileSync(new URL("../src/scripts/quote-share.ts",import.meta.url),"utf8");
 assert.match(module,/resolveQuote\?\.\(button\.dataset\.qshare/);
 assert.match(module,/textContent="「"\+item\.text/);
 assert.doesNotMatch(module,/fetch\(|localStorage\.|favoriteIds|location\.searchParams/);
 assert.match(module,/selectLink\(\)/);
 assert.match(module,/dialog\.showModal\(\)/);
 assert.match(module,/restoreFocus\(id\)/);
 const css=readFileSync(new URL("../src/styles/quote-share.css",import.meta.url),"utf8");
 assert.match(css,/max-height:min\(88dvh,42rem\)/);
 assert.match(css,/var\(--card-bg\)/);
 assert.match(css,/:focus-visible/);
 assert.match(css,/@media\(pointer:coarse\)/);
});
