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
test("rectangular capsule bounds clamp and survive desktop/mobile resizing",()=>{
 const bounds={left:8,top:12,right:392,bottom:780};
 const capsule={width:204,height:54};
 assert.deepEqual(containBall({x:-20,y:900},bounds,capsule),{x:8,y:726});
 assert.deepEqual(containBall({x:900,y:-20},bounds,capsule),{x:188,y:12});
 const ratio=rememberBall({x:98,y:369},bounds,capsule);
 const larger={left:8,top:8,right:808,bottom:900};
 assert.deepEqual(restoreBall(ratio,larger,{width:216,height:56}),{x:300,y:426});
 assert.deepEqual(restoreBall({x:4,y:-1},bounds,capsule),{x:188,y:12});
 assert.deepEqual(restoreBall({x:1,y:1},bounds,capsule),{x:188,y:726});
});
test("panel stays on-screen above/below or alongside the full capsule",()=>{
 const bounds={left:8,top:8,right:382,bottom:780};
 const capsule={width:204,height:54};
 const bottom=placePanel({x:8,y:726},bounds,capsule,788);
 assert.equal(bottom.bottom,72);
 assert.ok(bottom.left>=8 && bottom.left+bottom.width<=382);
 const top=placePanel({x:178,y:8},bounds,capsule,788);
 assert.equal(top.top,72);
 assert.ok(top.maxHeight<=780-72);
 const side=placePanel({x:480,y:200},{left:8,top:8,right:990,bottom:440},{width:216,height:56},448);
 assert.equal(side.top,8);
 assert.ok(side.left+side.width<=480-10);
 const right=placePanel({x:180,y:200},{left:8,top:8,right:990,bottom:440},{width:216,height:56},448);
 assert.equal(right.left,406);
 assert.equal(right.top,8);
});
