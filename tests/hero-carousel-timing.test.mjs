import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initHeroWallpaper} from '../src/scripts/hero-wallpaper.ts';

const realScenes=JSON.parse(readFileSync(new URL('../src/data/hero-wallpapers.json',import.meta.url),'utf8'));
// Exercise the actual controller and timers without a browser decoder, GPU,
// Cloudflare, or wall-clock delays. Only video/scene rendering is stubbed.
function setup(t,{auto=true,motion=true,fail=[]}={}){
 t.mock.timers.enable({apis:['setTimeout']});
 class Element extends EventTarget{
  constructor(){super();this.dataset={};this.hidden=false;this.attributes={};this.children=[];this.style={setProperty(){}};this.classes=new Set();this.classList={add:n=>this.classes.add(n),remove:n=>this.classes.delete(n)}}
  setAttribute(k,v){this.attributes[k]=String(v)}
  getAttribute(k){return this.attributes[k]??null}
  removeAttribute(k){delete this.attributes[k]}
  querySelector(){return null}
  querySelectorAll(){return []}
  replaceChildren(...children){this.children=children}
  append(){ }
  focus(){ }
  remove(){ }
 }
 const scenes=realScenes.map(x=>({...x,effect:''}));
 const controls=new Map(),root=new Element(),frames=[new Element(),new Element()],selects=scenes.map(()=>new Element());
 const control=(s)=>{if(!controls.has(s))controls.set(s,new Element());return controls.get(s)};
 root.dataset.wallpapers=JSON.stringify(scenes);root.clientWidth=1440;root.clientHeight=900;
 root.getBoundingClientRect=()=>({top:0,bottom:900,height:900});
 root.querySelector=control;
 root.querySelectorAll=s=>s==='[data-wallpaper-frame]'?frames:s==='[data-wallpaper-select]'?selects:[];
 control('[data-wallpaper-panel]').hidden=true;
 const win=new EventTarget();win.innerHeight=900;win.scrollY=0;win.scrollTo=()=>{};
 const doc=new EventTarget();doc.hidden=false;doc.documentElement=new Element();doc.querySelector=()=>root;
 class Img extends Element{
  decode(){requests.push(this.src);return fail.some(scene=>this.src.includes(scene+'-'))?Promise.reject(Error('unavailable')):Promise.resolve()}
 }
 class Video extends Element{
  constructor(){super();this.currentTime=0;this.paused=true}
  pause(){}
  load(){}
  canPlayType(){return 'probably'}
  play(){return Promise.reject(new DOMException('video failed','NotSupportedError'))}
 }
 doc.createElement=()=>new Video();
 let preferences={auto,motion},observer;
 const connection=new EventTarget();connection.effectiveType='4g';
 const requests=[];
 const globals={window:win,document:doc,navigator:{onLine:true,connection},localStorage:{getItem:()=>JSON.stringify(preferences),setItem:(_k,v)=>preferences=JSON.parse(v)},devicePixelRatio:1,matchMedia:()=>Object.assign(new EventTarget(),{matches:false}),IntersectionObserver:class {constructor(fn){observer=fn}observe(){}disconnect(){}},Image:Img,location:{hostname:'preview.oregairu.top'}};
 const originals=new Map();
 for(const [k,v] of Object.entries(globals)){originals.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true})}
 initHeroWallpaper();
 t.after(()=>{doc.querySelector=()=>null;initHeroWallpaper();for(const [k,old] of originals){if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k]}});
 const advance=async ms=>{t.mock.timers.tick(ms);await new Promise(setImmediate)};
 const click=(node)=>node.dispatchEvent(new Event('click'));
 return {advance,click,selects,control,connection,doc,root,requests,preferences:()=>preferences,scene:()=>root.dataset.wallpaperScene,setVisible(v){observer([{intersectionRatio:v?1:0}])}};
}

test('auto interval remains 12 seconds through long or failed rain-motion, all six scenes cycle',async t=>{
 const h=setup(t);
 assert.equal(h.scene(),'sakura');
 for(const scene of ['club','rain','bridge','sea','ensemble','sakura']){
  await h.advance(11999);
  assert.notEqual(h.scene(),scene,'must not switch early');
  await h.advance(1);
  assert.equal(h.scene(),scene,'must rotate on time even with failed video');
 }
 assert.ok(h.requests.every(url=>url.includes('?rev=')),'preview still images get media version stamp');
});

test('selecting a scene does not disable an enabled carousel; disabled preference remains off',async t=>{
 const h=setup(t,{motion:false});
 h.click(h.selects[4]);await h.advance(0);
 assert.equal(h.scene(),'sea');assert.equal(h.preferences().auto,true);
 assert.equal(h.control('[data-wallpaper-auto]').getAttribute('aria-pressed'),'true');
 await h.advance(11999);assert.equal(h.scene(),'sea');
 await h.advance(1);assert.equal(h.scene(),'ensemble');
 h.click(h.control('[data-wallpaper-auto]'));
 h.click(h.selects[2]);await h.advance(0);
 assert.equal(h.scene(),'rain');assert.equal(h.preferences().auto,false);
 await h.advance(24000);assert.equal(h.scene(),'rain');
});

test('failed automatic image skips forward from sea, keeps current good frame and recovers',async t=>{
 const h=setup(t,{motion:false,fail:['ensemble']});
 h.click(h.selects[4]);await h.advance(0);
 assert.equal(h.scene(),'sea');
 await h.advance(12000);assert.equal(h.scene(),'sea');
 assert.ok(h.requests.some(url=>url.includes('ensemble-')));
 const failures=h.requests.filter(url=>url.includes('ensemble-')).length;
 await h.advance(2500);assert.equal(h.scene(),'sakura');
 assert.equal(h.requests.filter(url=>url.includes('ensemble-')).length,failures,'do not repeat failed destination');
 await h.advance(12000);assert.equal(h.scene(),'club');
});

test('incidental network changes do not keep resetting an armed timer; genuine visibility pause cancels it',async t=>{
 const h=setup(t,{motion:false});
 for(let i=0;i<11;i++){await h.advance(1000);h.connection.dispatchEvent(new Event('change'));}
 assert.equal(h.scene(),'sakura');
 await h.advance(1000);assert.equal(h.scene(),'club');
 h.setVisible(false);await h.advance(24000);assert.equal(h.scene(),'club');
 h.setVisible(true);await h.advance(11999);assert.equal(h.scene(),'club');
 await h.advance(1);assert.equal(h.scene(),'rain');
});
