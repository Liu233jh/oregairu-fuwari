import test from "node:test";
import assert from "node:assert/strict";
import { articleRoute, nextReadingId, containBall, rememberBall, restoreBall, placePanel } from "../src/scripts/music-player-state.ts";
test("only actual article routes are eligible",()=>{
 assert.equal(articleRoute("/posts/vol1/",""),"static");
 assert.equal(articleRoute("/articles/","?slug=foo"),"online");
 for(const path of ["/","/club/","/articles/","/posts/","/admin/","/archive/"]) assert.equal(articleRoute(path,""),null);
});
test("random reading selection alternates approved instrumentals",()=>{
 const tracks=[{id:"a",kind:"instrumental"},{id:"b",kind:"instrumental"},{id:"c",kind:"op"}];
 assert.equal(nextReadingId(tracks,"",()=>0),"a");
 assert.equal(nextReadingId(tracks,"",()=>.999),"b");
 assert.equal(nextReadingId(tracks,"a",()=>0),"b");
 assert.equal(nextReadingId(tracks,"b",()=>.9),"a");
 assert.equal(nextReadingId([tracks[2]]),"");
});
test("drag positions clamp and survive resizing as normalized coordinates",()=>{
 const bounds={left:8,top:12,right:392,bottom:780};
 assert.deepEqual(containBall({x:-20,y:900},bounds,48),{x:8,y:732});
 const ratio=rememberBall({x:176,y:372},bounds,48);
 const larger={left:8,top:8,right:808,bottom:900};
 assert.deepEqual(restoreBall(ratio,larger,48),{x:384,y:430});
 assert.deepEqual(restoreBall({x:4,y:-1},bounds,48),{x:344,y:12});
});
test("panel stays on-screen above/below or alongside the ball",()=>{
 const bounds={left:8,top:8,right:382,bottom:780};
 const bottom=placePanel({x:8,y:732},bounds,48,788);
 assert.equal(bottom.bottom,66);
 assert.ok(bottom.left>=8 && bottom.left+bottom.width<=382);
 const top=placePanel({x:335,y:8},bounds,48,788);
 assert.equal(top.top,66);
 assert.ok(top.maxHeight<=780-66);
 const side=placePanel({x:480,y:200},{left:8,top:8,right:990,bottom:440},48,448);
 assert.equal(side.top,8);
 assert.ok(side.left+side.width<=990);
});
