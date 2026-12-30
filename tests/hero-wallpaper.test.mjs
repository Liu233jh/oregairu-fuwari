import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {wrapWallpaper,wallpaperAutoAllowed} from '../src/scripts/hero-wallpaper.ts';
const data=JSON.parse(readFileSync('src/data/hero-wallpapers.json','utf8'));
test('wallpaper sources are local, unique and budgeted',()=>{
 assert.equal(data.length,6); assert.equal(data[0].id,'sakura');
 assert.equal(new Set(data.map(x=>x.id)).size,6);
 for(const item of data){for(const key of ['mobile','thumb','desktop','large']){
  const src=item[key];if(!src){assert.equal(item.id,'sakura');continue;}
  assert.match(src,/^\/hero-wallpapers\/v1\/[\w-]+\.webp$/);
  const max={thumb:28000,mobile:165000,desktop:165000,large:235000}[key];
  assert.ok(statSync('public'+src).size<=max,src);
 }}
});
test('wraps correctly and stops automatic requests when not visible or reduced',()=>{
 assert.equal(wrapWallpaper(-1,6),5);assert.equal(wrapWallpaper(6,6),0);
 const base={visible:true,hidden:false,panel:false,reduced:false,saveData:false,online:true,enabled:true};
 assert.equal(wallpaperAutoAllowed(base),true);
 for(const [key,value] of Object.entries(base))assert.equal(wallpaperAutoAllowed({...base,[key]:!value}),false,key);
});
test('SSR uses one loading image and deferred thumbnail URLs',()=>{
 const component=readFileSync('src/components/HomeHero.astro','utf8');
 assert.equal((component.match(/data-wallpaper-frame/g)||[]).length,2);
 assert.match(component,/data-src=\{scene.thumb\}/);
 assert.match(component,/fetchpriority="high"/);
 assert.match(component,/data-hero-scroll/);
 assert.match(component,/id="home-next"/);
});

test('motion assets are opt-in, local and narrowly budgeted', async()=>{
 const {wallpaperMotionAllowed}=await import('../src/scripts/hero-wallpaper.ts');
 const active=data.filter(x=>x.motion);
 assert.deepEqual(active.map(x=>x.id),['rain','bridge']);
 for(const x of active){
  assert.match(x.motion,/^\/hero-wallpapers\/v1\/[\w-]+-motion-(?:full|lite)\.mp4$/);
  assert.ok(statSync('public'+x.motion).size<(x.id==='rain'?10_000_000:3_000_000),x.id);
 }
 const portrait=active.find(x=>x.id==='bridge').motionMobile;
 assert.match(portrait,/^\/hero-wallpapers\/v1\/bridge-motion-mobile-lite\.mp4$/);
 assert.ok(statSync('public'+portrait).size<2_000_000);
 const base={visible:true,hidden:false,panel:false,reduced:false,saveData:false,online:true,enabled:true,busy:false,hasMotion:true};
 assert.equal(wallpaperMotionAllowed(base),true);
 for(const [key,value] of Object.entries(base))assert.equal(wallpaperMotionAllowed({...base,[key]:!value}),false,key);
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8'), html=readFileSync('src/components/HomeHero.astro','utf8');
 assert.match(js,/pref\.motion === true/);
 assert.match(js,/muted=true;current\.defaultMuted=true;current\.playsInline=true;current\.loop=true/);
 assert.match(js,/suspendMotion\(true\)/);
 assert.match(html,/data-wallpaper-motion aria-pressed="false"/);
 assert.doesNotMatch(html,/<video/);
});

test('wide wallpapers fill mobile with the original art and retain complete-image pure view',()=>{
 const wide=data.filter(x=>x.mobileTreatment==='cover');
 assert.deepEqual(wide.map(x=>x.id),['club','bridge','ensemble']);
 for(const scene of wide){assert.equal(scene.mobile,scene.desktop);assert.ok(scene.mobilePosition>=0&&scene.mobilePosition<=100)}
 const styles=readFileSync('src/styles/custom.css','utf8');
 assert.match(styles,/data-wallpaper-framing=cover\]\{object-fit:cover/);
 assert.match(styles,/data-wallpaper-focus=true[^\n]+[\s\S]{0,180}object-fit:contain/);
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(js,/chooseWallpaperVideo\(scene,mobile\.matches&&!focused/);
});

test('all six motion exhibits use native video or an independent scene effect',async()=>{
 const {wallpaperTextureView,SCENE_PARTICLE_PRESETS}=await import('../src/scripts/hero-scene-effects.ts');
 const {spectrumBins}=await import('../src/scripts/wallpaper-spectrum.ts');
 assert.ok(data.every(s=>Boolean(s.motion||s.effect)));
 assert.deepEqual(data.filter(s=>s.effect).map(s=>s.effect),['sakura','snow','sea','ensemble']);
 assert.equal(SCENE_PARTICLE_PRESETS.snow.rate,25);assert.equal(SCENE_PARTICLE_PRESETS.sakura.rate,20*.74);assert.equal(SCENE_PARTICLE_PRESETS.ensemble.rate,100);
 const cover=wallpaperTextureView(390,844,1280,720,'cover');
 assert.ok(cover.sx<1&&cover.sy===1&&cover.x>0);
 const contain=wallpaperTextureView(390,844,1280,720,'contain');
 assert.equal(contain.sx,1);assert.ok(contain.y<0&&contain.sy>1);
 assert.deepEqual(spectrumBins(new Uint8Array(128)),Array(64).fill(0));
 assert.deepEqual(spectrumBins(new Uint8Array(128).fill(255)),Array(64).fill(1));
 for(const asset of ['sea-effect-masks.png','sea-sway-masks.png','sea-water-normal.png'])assert.ok(statSync('public/hero-wallpapers/v1/'+asset).size<250000);
 const script=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(script,/createHeroSceneEffect/);assert.match(script,/disposeEffect\(\)/);
 const player=readFileSync('src/components/MusicPlayer.svelte','utf8');assert.match(player,/prepareWallpaperSpectrum\(audio,isWallpaperSpectrumRequested\(\)\)/);
});

test('sea fallback uses original masks with a bounded CPU pixel and frame budget',()=>{
 const script=readFileSync('src/scripts/hero-scene-effects.ts','utf8');
 assert.match(script,/budget=root.clientWidth<768\?50000:80000/);
 assert.match(script,/interval=95/);
 assert.match(script,/canvas2d-masked/);
 assert.match(script,/seaSoftwareEffect\(root,opts,im,loadedMasks\)/);
});

test('manual motion starts immediately, exposes real playback state and never silences local effects on 3G',()=>{
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 const fx=readFileSync('src/scripts/hero-scene-effects.ts','utf8');
 assert.match(js,/saveData:false/);
 assert.match(js,/if\(motionEnabled\)\{prepareSpectrum\(\);closePanel\(\)/);
 assert.match(js,/current\.setAttribute\("playsinline",""\)/);
 assert.match(js,/videoDeadline=setTimeout/);
 assert.match(js,/NotAllowedError"\?"tap":"error"/);
 assert.match(js,/on\(retry,"click"/);
 assert.match(fx,/if\(!opts.allowGpu\)/);
 assert.match(js,/import\("\.\/hero-scene-effects\.ts"\)/);
 assert.ok(statSync('public'+data.find(s=>s.id==='rain').motionMobile).size<2_500_000);
 assert.ok(statSync('public'+data.find(s=>s.id==='bridge').motionMobile).size<800_000);
});

test('video source selection progressively falls back by device and codec',async()=>{
 const {chooseWallpaperVideo}=await import('../src/scripts/hero-wallpaper.ts');
 const scene=data.find(s=>s.id==='rain');
 assert.equal(chooseWallpaperVideo(scene,true,true,true),scene.motionMobile);
 assert.equal(chooseWallpaperVideo(scene,false,true,true),scene.motion);
 assert.equal(chooseWallpaperVideo(scene,true,false,true),scene.motionCompat);
 assert.equal(chooseWallpaperVideo(scene,false,false,false),undefined);
 for(const s of data.filter(s=>s.motion))assert.ok(statSync('public'+s.motionCompat).size<2_500_000);
});

test('preview-only media revision avoids stale wrong-content responses while production stays cacheable',async()=>{
 const {wallpaperMediaUrl,WALLPAPER_MEDIA_REV}=await import('../src/scripts/wallpaper-media.ts');
 const src='/hero-wallpapers/v1/rain-motion-lite.mp4';
 assert.equal(wallpaperMediaUrl(src,'preview.oregairu.top'),src+'?rev='+WALLPAPER_MEDIA_REV);
 assert.equal(wallpaperMediaUrl(src,'oregairu.top'),src);
 assert.match(readFileSync('public/_headers','utf8'),/https:\/\/preview\.oregairu\.top\/hero-wallpapers\/v1\/\*\s+! Cache-Control\s+Cache-Control: public, max-age=0, must-revalidate/);
});
