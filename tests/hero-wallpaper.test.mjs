import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {wrapWallpaper,wallpaperAutoAllowed} from '../src/scripts/hero-wallpaper.ts';
const data=JSON.parse(readFileSync('src/data/hero-wallpapers.json','utf8'));
test('wallpaper sources are local, unique and budgeted',()=>{
 assert.equal(data.length,6); assert.equal(data[0].id,'sakura');
 assert.equal(new Set(data.map(x=>x.id)).size,6);
 for(const item of data){for(const key of ['mobile','thumb','desktop','large','ultra']){
  const src=item[key];if(!src){assert.equal(item.id,'sakura');continue;}
  assert.match(src,/^\/hero-wallpapers\/v1\/[\w-]+\.webp$/);
  const max={thumb:28000,mobile:320000,desktop:450000,large:650000,ultra:1100000}[key];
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
  assert.match(x.motion,/^\/hero-wallpapers\/v1\/[\w-]+-motion-hd\.mp4$/);
  assert.ok(statSync('public'+x.motion).size<(x.id==='rain'?25_000_000:6_000_000),x.id);
 }
 const portrait=active.find(x=>x.id==='bridge').motionMobile;
 assert.match(portrait,/^\/hero-wallpapers\/v1\/bridge-motion-mobile-hd\.mp4$/);
 assert.ok(statSync('public'+portrait).size<4_000_000);
 const base={visible:true,hidden:false,panel:false,reduced:false,saveData:false,online:true,enabled:true,busy:false,hasMotion:true};
 assert.equal(wallpaperMotionAllowed(base),true);
 for(const [key,value] of Object.entries(base))assert.equal(wallpaperMotionAllowed({...base,[key]:!value}),false,key);
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8'), html=readFileSync('src/components/HomeHero.astro','utf8');
 assert.match(js,/pref\.motion !== false/);
 assert.match(js,/muted=true;current\.defaultMuted=true;current\.playsInline=true;current\.loop=true/);
 assert.match(js,/suspendMotion\(true\)/);
 assert.match(html,/data-wallpaper-motion aria-pressed="false"/);
 assert.doesNotMatch(html,/<video/);
});

test('wide wallpapers fill mobile with the original art and retain complete-image pure view',()=>{
 const wide=data.filter(x=>x.mobileTreatment==='cover');
 assert.deepEqual(wide.map(x=>x.id),['club','bridge','ensemble']);
 for(const scene of wide){assert.notEqual(scene.mobile,scene.desktop);assert.ok(scene.mobilePosition>=0&&scene.mobilePosition<=100)}
 const styles=readFileSync('src/styles/custom.css','utf8');
 assert.match(styles,/data-wallpaper-framing=cover\]\{object-fit:cover/);
 assert.match(styles,/data-wallpaper-focus=true[^\n]+[\s\S]{0,180}object-fit:contain/);
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(js,/chooseWallpaperVideo\(scene,mobile\.matches&&\(!focused/);
});

test('all six motion exhibits use native video or an independent scene effect',async()=>{
 const {wallpaperTextureView,SCENE_PARTICLE_PRESETS}=await import('../src/scripts/hero-scene-effects.ts');
 assert.ok(data.every(s=>Boolean(s.motion||s.effect)));
 assert.deepEqual(data.filter(s=>s.effect).map(s=>s.effect),['sakura','snow','sea','ensemble']);
 assert.equal(SCENE_PARTICLE_PRESETS.snow.rate,25);assert.equal(SCENE_PARTICLE_PRESETS.sakura.rate,20*.74);assert.equal(SCENE_PARTICLE_PRESETS.ensemble.rate,100);
 const cover=wallpaperTextureView(390,844,1280,720,'cover');
 assert.ok(cover.sx<1&&cover.sy===1&&cover.x>0);
 const contain=wallpaperTextureView(390,844,1280,720,'contain');
 assert.equal(contain.sx,1);assert.ok(contain.y<0&&contain.sy>1);
 for(const asset of ['sea-effect-masks.png','sea-sway-masks.png','sea-water-normal.png'])assert.ok(statSync('public/hero-wallpapers/v1/'+asset).size<250000);
 const script=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(script,/createHeroSceneEffect/);assert.match(script,/disposeEffect\(\)/);
 const player=readFileSync('src/components/MusicPlayer.svelte','utf8');assert.doesNotMatch(player,/wallpaper-spectrum|prepareWallpaperSpectrum/);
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
 assert.match(js,/if\(motionEnabled\)\{closePanel\(\)/);
 assert.match(js,/current\.setAttribute\("playsinline",""\)/);
 assert.match(js,/videoDeadline=setTimeout/);
 assert.match(js,/NotAllowedError"\?"tap":"error"/);
 assert.match(js,/on\(retry,"click"/);
 assert.match(fx,/if\(!opts.allowGpu\)/);
 assert.match(js,/import\("\.\/hero-scene-effects\.ts"\)/);
 assert.ok(statSync('public'+data.find(s=>s.id==='rain').motionMobile).size<15_000_000);
 assert.ok(statSync('public'+data.find(s=>s.id==='bridge').motionMobile).size<4_000_000);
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

test('original Sakura uses 26 CSS petals without a Canvas particle renderer',()=>{
 const component=readFileSync('src/components/HomeHero.astro','utf8'),styles=readFileSync('src/styles/custom.css','utf8'),js=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(component,/const PETALS = Array.from\(\{ length: 26 \}/);
 assert.match(component,/PETALS.map/);
 assert.match(styles,/border-radius: 100% 0 100% 0/);
 assert.match(styles,/linear-gradient\(135deg, #ffe6f1 0%, #ffb4d2 55%, #ff8fbb 100%\)/);
 assert.match(styles,/showcase-sakura-fall/);
 assert.doesNotMatch(styles,/hero-full \.hero-full-sakura\{display:none!important\}/);
 assert.match(js,/if\(scene.effect==="sakura"\)\{[\s\S]{0,300}原版樱花/);
});
test('water overlay is transparent in every non-water pixel, preserving portrait and sky',async()=>{
 const {seaWaterAlpha}=await import('../src/scripts/hero-scene-effects.ts');
 assert.equal(seaWaterAlpha(0),0);assert.equal(seaWaterAlpha(6),0);
 assert.ok(seaWaterAlpha(100)>0);assert.ok(seaWaterAlpha(255)<=153);
 const script=readFileSync('src/scripts/hero-scene-effects.ts','utf8');
 assert.match(script,/seaWaterAlpha\(mask.d\[m\]\)/);
 assert.match(script,/float water=texture2D\(u_mask,pos\).r/);
 assert.match(script,/if\(alpha<=0.\)\{gl_FragColor=vec4\(0.\)/);
 assert.doesNotMatch(script,/u_sway|u_pointer|BOKEH_FRAGMENT|sea-sway-masks/);
});
test('ensemble is pointer trail only and stops rendering when idle',()=>{
 const fx=readFileSync('src/scripts/hero-scene-effects.ts','utf8'),js=readFileSync('src/scripts/hero-wallpaper.ts','utf8'),player=readFileSync('src/components/MusicPlayer.svelte','utf8');
 assert.doesNotMatch(fx,/drawClock|readWallpaperSpectrum|canvas.dataset.spectrum/);
 assert.doesNotMatch(js,/prepareWallpaperSpectrum|prepareSpectrum/);
 assert.doesNotMatch(player,/wallpaper-spectrum/);
 assert.match(fx,/if\(kind==="ensemble"&&!activeCursor&&particles.length===0\)/);
});

test('every new home entry starts on Sakura, light motion defaults on and auto-rotation requires opt-in',()=>{
 const js=readFileSync('src/scripts/hero-wallpaper.ts','utf8');
 assert.match(js,/spring-hero-wallpaper-v2/);
 assert.match(js,/let idx=0, desired=0/);
 assert.match(js,/let enabled = pref.auto === true/);
 assert.match(js,/let motionEnabled = pref.motion !== false && \(!reduced.matches\|\|reducedOverride\)/);
 assert.doesNotMatch(js,/pref.fixed|fixed:enabled/);
});

test('native wallpaper sources remain sharp when effects start, including mobile portrait and pure view',async()=>{
 const {chooseWallpaperImage,wallpaperFrameAdequate}=await import('../src/scripts/hero-wallpaper.ts');
 for(const s of data){
  assert.equal(chooseWallpaperImage(s,true,false,390,844,3),s.mobile);
  assert.equal(chooseWallpaperImage(s,false,false,2560,1440,1),s.large);
  if(s.mobileTreatment==='cover')assert.equal(chooseWallpaperImage(s,true,true,390,844,3),s.desktop);
 }
 assert.equal(wallpaperFrameAdequate(360,640,390,844,'cover'),false);
 assert.equal(wallpaperFrameAdequate(900,1600,390,844,'cover'),true);
 assert.equal(wallpaperFrameAdequate(1920,1080,1920,1080,'cover'),true);
 assert.equal(wallpaperFrameAdequate(640,360,1920,1080,'cover'),false);
 assert.equal(wallpaperFrameAdequate(1920,1080,390,844,'contain'),true);
 assert.match(readFileSync('src/scripts/hero-scene-effects.ts','utf8'),/root.append\(el\)/);
});
