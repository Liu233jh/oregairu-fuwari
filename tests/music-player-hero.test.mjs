import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroPlayerMode,avoidPlayerControls,restoreBall} from '../src/scripts/music-player-state.ts';
test('hero player mode has distinct enter and exit thresholds',()=>{
 assert.equal(heroPlayerMode(1),true);
 assert.equal(heroPlayerMode(.5),false);
 assert.equal(heroPlayerMode(.5,true),true);
 assert.equal(heroPlayerMode(.34,true),false);
 assert.equal(heroPlayerMode(0),false);
});
test('mobile first screen leaves room for arrow/rail and preserves preferred corner',()=>{
 const bounds={left:8,top:8,right:382,bottom:836};
 const arrow={left:175,top:741,right:215,bottom:781},rail={left:198,top:84,right:382,bottom:128};
 const size={width:173,height:45}, controls=[arrow,rail];
 const corner=restoreBall({x:0,y:1},bounds,size);
 assert.deepEqual(avoidPlayerControls(corner,bounds,size,controls),corner);
 const colliding=avoidPlayerControls({x:145,y:749},bounds,size,controls);
 assert.ok(colliding.y+size.height<=733||colliding.y>=789||colliding.x+size.width<=167||colliding.x>=223);
 const top=avoidPlayerControls({x:209,y:86},bounds,size,controls);
 assert.ok(top.y+size.height<=76||top.y>=136||top.x+size.width<=190);
});
test('desktop player constrained only by actual overlapping controls',()=>{
 const bounds={left:8,top:8,right:1352,bottom:928},size={width:184,height:45};
 const controls=[{left:650,top:850,right:694,bottom:895},{left:1050,top:852,right:1328,bottom:900}];
 assert.deepEqual(avoidPlayerControls({x:8,y:883},bounds,size,controls),{x:8,y:883});
 const p=avoidPlayerControls({x:1120,y:864},bounds,size,controls);
 assert.ok(p.y>=908||p.y+size.height<=844||p.x+size.width<=1042||p.x>=1336);
});
test('visual mode preserves one audio element, Swup observer reset, and explicit opt-in',()=>{
 const component=readFileSync('src/components/MusicPlayer.svelte','utf8');
 assert.equal((component.match(/<audio\b/g)||[]).length,1);
 assert.match(component,/<audio bind:this=\{audio\} preload="none"/);
 assert.match(component,/let readingMode = false/);
 assert.match(component,/class:hero-mode=\{heroMode\}/);
 assert.match(component,/data-hero-wallpaper-focus=true/);
 assert.match(component,/heroObserver\?\.disconnect\(\)/);
 assert.match(component,/data-hero-scroll\], \[data-wallpaper-controls/);
 assert.match(component,/quick-play.*on:click=\{togglePlayback\}/);
 assert.match(component,/data-wallpaper-gallery/);
});
