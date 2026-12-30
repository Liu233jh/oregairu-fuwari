import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileStageFit} from '../src/scripts/live2d-stage-fit.ts';
test('unified responsive stage frames visible Cubism area while reserving label and motion room',()=>{
 for(const [w,h] of [[270,270],[320,300],[340,310],[390,365],[500,400],[820,500],[600,515],[1000,515],[420,515]]){
  let f=mobileStageFit(w,h,1280,2000);
  assert.ok(f && f.scale>0);
  for(const [lo,hi] of [[.121,.666],[.109,.691],[.128,.691]]){
   const y1=f.y+(lo-.5)*2000*f.scale,y2=f.y+(hi-.5)*2000*f.scale;
   assert.ok(y1>=26&&y2<h-11,JSON.stringify({w,h,y1,y2}));
   assert.ok(y2-y1>=h*.60);
  }
  assert.equal(f.x,w/2);
 }
 assert.equal(mobileStageFit(0,100,1280,2000),null);
});
