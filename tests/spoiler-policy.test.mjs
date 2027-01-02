import test from "node:test";
import assert from "node:assert/strict";
import {articleSpoilerRequirement,quoteSpoilerRequirement,quoteRelatedLinks,isSpoilerVisible} from "../src/scripts/spoiler-policy.ts";
const set=(...v)=>new Set(v);
test("default disabled never hides; unknown stays sealed even with progress",()=>{
 const r=articleSpoilerRequirement("unreviewed","online");
 assert.equal(isSpoilerVisible(r,set("v-14"),false),true);
 assert.equal(isSpoilerVisible(r,set("v-14"),true),false);
});
test("archival guide unlocks only when a supported progress route is complete",()=>{
 const r=articleSpoilerRequirement("car-accident-hidden-line");
 assert.equal(isSpoilerVisible(r,set("s1-9")),false);
 assert.equal(isSpoilerVisible(r,set(...Array.from({length:9},(_,i)=>"s1-"+(i+1)))),true);
 assert.equal(isSpoilerVisible(r,set(...Array.from({length:6},(_,i)=>"v-"+(i+1)))),true);
});
test("only audited location creates source links; pending legacy volume not evidence",()=>{
 const p={id:"q9999",volume:14,provenance:{status:"pending",location:"第14卷",reason:""}};
 assert.deepEqual(quoteRelatedLinks(p),[]);
 assert.equal(isSpoilerVisible(quoteSpoilerRequirement(p),set("v-14")),false);
 const q={id:"q9999",provenance:{status:"edition",location:"第14卷 · 对照",reason:""}};
 assert.equal(isSpoilerVisible(quoteSpoilerRequirement(q),set("v-14")),true);
 assert.equal(isSpoilerVisible(quoteSpoilerRequirement(q),set("s3-12")),false);
 assert.equal(quoteRelatedLinks(q)[0].path,"/works/?view=novel#volume-14");
});
test("verified opening is safe; multi-volume or malformed source is unconfirmed",()=>{
 const q={id:"f0000",provenance:{status:"verified",location:"第1卷开篇",reason:""}};
 assert.equal(isSpoilerVisible(quoteSpoilerRequirement(q),set()),true);
 assert.equal(quoteRelatedLinks(q).length,3);
 assert.deepEqual(quoteRelatedLinks({id:"q0000",provenance:{status:"edition",location:"第2卷或第3卷",reason:""}}),[]);
});

test("rechecked secondary scene uses exact episode gating without upgrading to original source verification",()=>{
 const item={id:"q0502",provenance:{status:"pending",attributionReviewed:true,excerpt:true,episodeKey:"s2-2",sourceUrl:"https://example.test/scene",reason:"secondary excerpt"}};
 const r=quoteSpoilerRequirement(item);
 assert.equal(isSpoilerVisible(r,set(),true),false);
 assert.equal(isSpoilerVisible(r,set("s1-2"),true),false);
 assert.equal(isSpoilerVisible(r,set("s2-2"),true),true);
 assert.match(quoteRelatedLinks(item)[0].path,/works\/#s2/);
 assert.equal(isSpoilerVisible(quoteSpoilerRequirement({id:"q0502",provenance:{status:"pending",episodeKey:"s2-2",reason:"unverified"}}),set("s2-2"),true),false);
});
