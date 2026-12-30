import { readWallpaperSpectrum } from "./wallpaper-spectrum.ts";
import { wallpaperMediaUrl } from "./wallpaper-media.ts";
export type SceneEffect = "sakura"|"snow"|"ensemble"|"sea";
export type EffectHandle = { dispose:()=>void; refresh:()=>void };
type EffectOptions={focused:()=>boolean;image:()=>HTMLImageElement|null;allowGpu?:boolean;onState?:(state:"playing"|"interactive"|"error",detail?:string)=>void};
const TAU=Math.PI*2;
const cap=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

/** Map the visible rectangle to the original normalized image. */
export function wallpaperTextureView(width:number,height:number,imageWidth:number,imageHeight:number,fit:"cover"|"contain",px=.5,py=.5) {
 const scale=fit==="contain"?Math.min(width/imageWidth,height/imageHeight):Math.max(width/imageWidth,height/imageHeight);
 const w=imageWidth*scale,h=imageHeight*scale;
 return {x:-(width-w)*px/w,y:-(height-h)*py/h,sx:width/w,sy:height/h};
}
function makeCanvas(root:HTMLElement,kind:SceneEffect){
 const el=document.createElement("canvas");el.className="hero-scene-effect";el.dataset.effect=kind;el.setAttribute("aria-hidden","true");
 root.querySelector(".hero-wallpaper-stack")?.append(el);return el;
}
function dimensions(root:HTMLElement,canvas:HTMLCanvasElement,budget=1050000){
 const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight);
 // Never exceed 1.05 MP, even on 4K phones and desktops.
 const dpr=Math.min(1.4,devicePixelRatio||1,Math.sqrt(budget/(w*h)));
 const x=Math.round(w*dpr),y=Math.round(h*dpr);
 if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y;}
 return {w,h,dpr};
}
// Source values transcribed from snowperspective.json, leaves5.json and Cherry_Blossoms_2.json.
// Engine world units are projected onto the actual visible artwork; mobile cropping limits area, not velocity.
export const SCENE_PARTICLE_PRESETS={
 snow:{rate:25,life:[8,20],size:[2,30],velocityX:[-37,-10],velocityY:[50,90],max:360,frequency:[.8,1],oscillation:[20,35],start:15},
 sakura:{rate:20*.74,life:[8,10],size:[20*.71,50*.71],velocityX:[-100,-50],velocityY:[15,100],max:200,turbulence:[35,100],start:3},
 ensemble:{rate:100,life:[1,2.25],size:[30,40],max:1000,speed:1.51,gravity:50,drag:1,vortex:300,threshold:50,repel:600,attract:500}
} as const;
type Particle={x:number;y:number;vx:number;vy:number;life:number;max:number;size:number;angle:number;spin:number;phase:number;color:number;shade:number;freq:number;osc:number};
const range=(lo:number,hi:number)=>lo+Math.random()*(hi-lo);
function particleEffect(root:HTMLElement,kind:"snow"|"ensemble"|"sakura",opts:EffectOptions):EffectHandle {
 const canvas=makeCanvas(root,kind),ctx=canvas.getContext("2d",{alpha:true});
 if(!ctx){canvas.remove();throw Error("canvas2d unavailable");}
 canvas.dataset.renderer="canvas2d";
 const small=root.clientWidth<768;let budget=small?320000:620000,interval=small?45:36,slowFrames=0,announced=false;
 let dim=dimensions(root,canvas,budget),running=true,raf=0,last=0,time=0,accumulator=0,particles:Particle[]=[];
 let cursor:{x:number;y:number;until:number}|null=null,clockStamp=-1,clock="";
 let rect={x:0,y:0,w:dim.w,h:dim.h,scale:dim.h/(kind==="snow"?1440:2160),fraction:1};
 const preset=SCENE_PARTICLE_PRESETS[kind];
 function refresh(){
  dim=dimensions(root,canvas,budget);const im=opts.image();
  if(!im?.naturalWidth)return;
  const style=getComputedStyle(im),contain=style.objectFit==="contain";
  const ratio=contain?Math.min(dim.w/im.naturalWidth,dim.h/im.naturalHeight):Math.max(dim.w/im.naturalWidth,dim.h/im.naturalHeight);
  const w=im.naturalWidth*ratio,h=im.naturalHeight*ratio;
  const pos=style.objectPosition.split(" ").map(v=>parseFloat(v)/100);
  const x=(dim.w-w)*(Number.isFinite(pos[0])?pos[0]:.5),y=(dim.h-h)*(Number.isFinite(pos[1])?pos[1]:.5);
  rect={x,y,w,h,scale:h/(kind==="snow"?1440:2160),fraction:Math.min(1,Math.max(.65,dim.w/(h*16/9)))};
 }
 refresh();const observer=typeof ResizeObserver==="function"?new ResizeObserver(()=>{refresh();kick();}):undefined;observer?.observe(root);
 const max=()=> Math.min(preset.max,budget<220000?70:small?110:220);
 const sprite=document.createElement("canvas");sprite.width=sprite.height=64;const sp=sprite.getContext("2d");
 if(sp){const grad=sp.createRadialGradient(32,32,0,32,32,32);grad.addColorStop(0,"rgba(255,255,255,1)");grad.addColorStop(.3,"rgba(255,255,255,.76)");grad.addColorStop(.76,"rgba(255,255,255,.18)");grad.addColorStop(1,"rgba(255,255,255,0)");sp.fillStyle=grad;sp.fillRect(0,0,64,64);}
 // Cache the unchanged petal silhouette once instead of constructing paths per frame.
 const palette=["#ffc0f8","#ffcce8","#f9b5c6","#ffd6ff","#ffadcf","#fff0fa"];
 const petalSprites=palette.map(color=>{const c=document.createElement("canvas");c.width=c.height=48;const g=c.getContext("2d");if(g){g.translate(24,24);const z=18;g.fillStyle=color;g.beginPath();g.moveTo(0,-z);g.bezierCurveTo(z*1.2,-z*.8,z*.85,z*.85,0,z);g.bezierCurveTo(-z*.85,z*.6,-z*1.1,-z*.5,0,-z);g.fill();}return c;});
 function spawn(x:number,y:number,age=0){
  if(particles.length>=max())return;
  const s=rect.scale,speed=kind==="ensemble"?SCENE_PARTICLE_PRESETS.ensemble.speed:1;
  const life=range(preset.life[0],preset.life[1])/speed;
  const size=Math.max(kind==="snow"?2:5,range(preset.size[0],preset.size[1])*s);
  const vx=kind==="ensemble"?range(-20,20)*s*speed:range(SCENE_PARTICLE_PRESETS[kind].velocityX[0],SCENE_PARTICLE_PRESETS[kind].velocityX[1])*s;
  const vy=kind==="ensemble"?range(-100,-20)*s*speed:range(SCENE_PARTICLE_PRESETS[kind].velocityY[0],SCENE_PARTICLE_PRESETS[kind].velocityY[1])*s;
  if(age>=life)return;
  const color=Math.floor(Math.random()*palette.length);
  particles.push({x:x+vx*age,y:y+vy*age,vx,vy,life:life-age,max:life,size,angle:Math.random()*TAU,spin:kind==="sakura"?range(-5,5):range(-1.2,1.2),phase:Math.random()*TAU,color,shade:kind==="snow"?range(95,255)/255:1,freq:range(.8,1),osc:range(20,35)*s});
 }
 function ambientSpawn(age=0){
  const x0=Math.max(0,rect.x),x1=Math.min(dim.w,rect.x+rect.w);
  // Original emitters spread snow near the upper edge, Sakura drifts down-left.
  spawn(range(x0,x1)+((kind==="sakura"?100:37)*rect.scale*age),rect.y+rect.h*(kind==="snow" ? .118 : 0)-8,age);
 }
 if(kind!=="ensemble"){
  const warm=Math.min(max(),Math.ceil(preset.rate*rect.fraction*SCENE_PARTICLE_PRESETS[kind].start));
  for(let i=0;i<warm;i++)ambientSpawn(Math.random()*SCENE_PARTICLE_PRESETS[kind].start);
 }else{
  // A brief preview of the original pointer emitter; afterward it responds only to pointer/touch.
  cursor={x:dim.w*.5,y:dim.h*.35,until:performance.now()+650};
 }
 const move=(e:PointerEvent)=>{
  if(kind!=="ensemble"||!running)return;
  if(e.target instanceof Element&&e.target.closest("[data-wallpaper-controls],button,a,#navbar-wrapper"))return;
  if(e.pointerType==="touch"&&e.type!=="pointerdown"&&!e.isPrimary)return;
  const b=root.getBoundingClientRect();
  cursor={x:e.clientX-b.left,y:e.clientY-b.top,until:e.pointerType==="touch"?performance.now()+850:Infinity};kick();
 };
 const leave=(e:PointerEvent)=>{if(e.pointerType!=="touch")cursor=null;};
 root.addEventListener("pointermove",move,{passive:true});root.addEventListener("pointerdown",move,{passive:true});root.addEventListener("pointerleave",leave,{passive:true});
 function drawClock(){
  if(!ctx||kind!=="ensemble"||!opts.focused())return;
  // Source Clock at (3635.41406, 2100.38208) of 3840×2160, Arial 33, #faacfa.
  const now=new Date(),stamp=Math.floor(now.getTime()/60000);
  if(clockStamp!==stamp){clockStamp=stamp;clock=now.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",hour12:false});}
  ctx.save();ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font=`${Math.max(10,33*1.05024*rect.scale)}px Arial,sans-serif`;ctx.fillStyle="rgb(250,172,250)";
  ctx.fillText(clock,cap(rect.x+rect.w*3635.41406/3840,30,dim.w-30),cap(rect.y+rect.h*(1-2100.38208/2160),10,dim.h-10));
  const audio=document.querySelector<HTMLAudioElement>(".spring-music audio"),bins=readWallpaperSpectrum(audio);
  if(bins){
   // Source audio circle center (2000.19,1092.17), radius 432.37, 64 bars,
   // width property 3 and amplitude scale 24. Don't invent a decorative dial.
   const x=rect.x+rect.w*2000.19/3840,y=rect.y+rect.h*(1-1092.17/2160);
   const radius=432.37*rect.scale;ctx.translate(x,y);ctx.strokeStyle="rgba(255,255,255,.88)";ctx.lineWidth=Math.max(.7,12*rect.scale);
   for(let i=0;i<64;i++){const angle=i*TAU/64,r=radius,len=bins[i]*96*rect.scale;
    ctx.beginPath();ctx.moveTo(Math.cos(angle)*(r-len/2),Math.sin(angle)*(r-len/2));ctx.lineTo(Math.cos(angle)*(r+len/2),Math.sin(angle)*(r+len/2));ctx.stroke();}
   canvas.dataset.spectrum="active";
  }else delete canvas.dataset.spectrum;
  ctx.restore();
 }
 function kick(){if(running&&!raf){last=0;raf=requestAnimationFrame(tick);}}
 function tick(ts:number){
  if(!running||!ctx)return;raf=requestAnimationFrame(tick);if(ts-last<interval)return;
  const begin=performance.now();
  const dt=last?Math.min(.1,(ts-last)/1000):.04;
  if(last&&ts-last>100)slowFrames++;last=ts;time+=dt;
  const {w,h,dpr}=dim;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const activeCursor=cursor&&ts<cursor.until?cursor:null;
  if(kind==="ensemble"&&!activeCursor&&particles.length===0&&!opts.focused()){cancelAnimationFrame(raf);raf=0;return;}
  const rate=kind==="ensemble"?(activeCursor?preset.rate*SCENE_PARTICLE_PRESETS.ensemble.speed:0):preset.rate*rect.fraction;
  accumulator+=dt*rate;
  while(accumulator>=1){accumulator-=1;if(kind==="ensemble"){if(activeCursor)spawn(activeCursor.x,activeCursor.y);}else ambientSpawn();}
  ctx.save();ctx.beginPath();ctx.rect(Math.max(0,rect.x),Math.max(0,rect.y),Math.min(w,rect.x+rect.w)-Math.max(0,rect.x),Math.min(h,rect.y+rect.h)-Math.max(0,rect.y));ctx.clip();
  for(const p of particles){
   p.life-=dt;p.angle+=p.spin*dt;
   if(kind==="ensemble"){
    const e=SCENE_PARTICLE_PRESETS.ensemble,scale=rect.scale;
    p.vy+=e.gravity*scale*e.speed*dt;
    if(activeCursor){
     const dx=p.x-activeCursor.x,dy=p.y-activeCursor.y,r=Math.max(1,Math.hypot(dx,dy)),threshold=e.threshold*scale;
     if(r<threshold){p.vx+=(dx/r*e.repel-dy/r*e.vortex)*scale*dt;p.vy+=(dy/r*e.repel+dx/r*e.vortex)*scale*dt;}
     else{p.vx-=dx/r*e.attract*scale*.19*dt;p.vy-=dy/r*e.attract*scale*.19*dt;}
    }
    const drag=Math.exp(-e.drag*dt);p.vx*=drag;p.vy*=drag;
   }
   p.x+=p.vx*dt;p.y+=p.vy*dt;
   const age=p.max-p.life,frac=age/p.max;
   const fade=kind==="ensemble"?cap(Math.min(frac/.05,(1-frac)/.8),0,1):cap(Math.min(frac/.1,(1-frac)/.1),0,1);
   if(fade<=0)continue;
   const ox=kind==="snow"?Math.sin(time*p.freq*TAU+p.phase)*p.osc:kind==="sakura"?Math.sin(time*.8+p.phase)*p.size*2:0;
   const oy=kind==="snow"?Math.cos(time*p.freq*TAU+p.phase)*p.osc*.5:0;
   ctx.save();ctx.translate(p.x+ox,p.y+oy);ctx.rotate(p.angle);
   if(kind==="snow"){
    // Built-in chromaticdot texture isn't bundled; reproduce its soft additive sprite.
    ctx.globalCompositeOperation="lighter";ctx.globalAlpha=fade*p.shade*.82;
    ctx.drawImage(sprite,-p.size/2,-p.size/2,p.size,p.size);
   }else{
    // Original built-in rosepetals atlas isn't bundled. Shape is the nearest local vector equivalent.
    const size=p.size/2*(kind==="ensemble"?Math.min(1,frac/.05,(1-frac)/.8):1);
    ctx.globalAlpha=fade*.8;ctx.drawImage(petalSprites[p.color],-size*1.3,-size*1.3,size*2.6,size*2.6);
   }
   ctx.restore();
  }
  ctx.restore();
  particles=particles.filter(p=>p.life>0&&p.y<h+100&&p.x>-150&&p.x<w+150);
  if(!opts.focused())delete canvas.dataset.spectrum;drawClock();
  if(!announced){announced=true;opts.onState?.(kind==="ensemble"?"interactive":"playing",kind==="ensemble"?"轻触画面或移动鼠标，樱花会跟随指尖。":undefined);}
  if(performance.now()-begin>9)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
  if(slowFrames>=5&&budget>180000){budget=180000;interval=62;particles=particles.slice(0,70);slowFrames=0;refresh();canvas.dataset.quality="adaptive";}else if(slowFrames>=12&&budget<=180000&&performance.now()-begin>16){running=false;cancelAnimationFrame(raf);opts.onState?.("error","设备绘制吃力，已暂停动效以保持网站流畅。");}

 }
 kick();
 return{refresh:()=>{refresh();kick();},dispose:()=>{running=false;cancelAnimationFrame(raf);observer?.disconnect();root.removeEventListener("pointermove",move);root.removeEventListener("pointerdown",move);root.removeEventListener("pointerleave",leave);canvas.remove();particles=[];}};
}

const VERTEX=`attribute vec2 a;varying vec2 v;void main(){gl_Position=vec4(a,0.,1.);v=vec2((a.x+1.)*.5,(1.-a.y)*.5);}`;
// Ported from the supplied waterripple.vert/.frag, shake.frag and iris_follow_cursor.vert/.frag.
// Same six source textures, strength/speed/scale and mask-selected displacement; no synthetic motion noise.
const FRAGMENT=`precision highp float;varying vec2 v;
uniform sampler2D u_image,u_mask,u_sway,u_normal;uniform vec4 u_view,u_crop;uniform vec2 u_pointer;uniform float u_t;
vec2 shakeOffset(vec2 flow,float speed,float strength){
 float offset=sin(u_t*speed)*.996;
 return offset*strength*strength*(flow-vec2(.498))*2.;
}
void main(){
 vec2 uv=u_view.xy+v*u_view.zw;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=vec4(0.);return;}
 vec2 original=u_crop.xy+uv*u_crop.zw;
 // The engine renders bokeh -> water -> shake1 -> iris -> shake2.
 // Back-trace through the original ordered mask passes to the prefiltered color.
 vec2 pos=original;
 vec4 shake=texture2D(u_sway,pos);
 pos+=shakeOffset(shake.ba,1.04,.076);
 float iris=texture2D(u_mask,pos).g;
 pos-=u_pointer*.0005*iris;
 pos+=shakeOffset(texture2D(u_sway,pos).rg,1.,.1);
 float mask=texture2D(u_mask,pos).r;
 vec2 coord1=(pos+u_t*.11*.11)*vec2(1.7777778,1.);
 vec2 coord2=(pos*1.333-u_t*.11*.11)*vec2(1.7777778,1.);
 vec3 n1=texture2D(u_normal,fract(coord1)).rgb*2.-1.;
 vec3 n2=texture2D(u_normal,fract(coord2)).rgb*2.-1.;
 vec3 normal=normalize(vec3(n1.xy+n2.xy,n1.z));
 pos+=normal.xy*.1*.1*mask;
 vec2 sampleUV=clamp((pos-u_crop.xy)/u_crop.zw,0.,1.);
 gl_FragColor=vec4(texture2D(u_image,sampleUV).rgb,1.);
}`;
// Bokeh has no time uniform in the source. Compute its mask and medium-quality 22 tap
// kernel once, rather than repeat the seven engine passes every animation frame.
const BOKEH_VERTEX=`attribute vec2 a;varying vec2 v;void main(){gl_Position=vec4(a,0.,1.);v=(a+1.)*.5;}`;
const BOKEH_FRAGMENT=`precision highp float;varying vec2 v;uniform sampler2D u_image,u_mask;uniform vec4 u_crop;
vec3 toneMap(vec3 color,float highlights){return color/(1.+dot(color,vec3(.2126,.7152,.0722))*highlights);}
void main(){
 vec2 original=u_crop.xy+v*u_crop.zw;
 float depth=texture2D(u_mask,original).b;
 vec3 base=texture2D(u_image,v).rgb;
 if(depth<=.01){gl_FragColor=vec4(base,1.);return;}
 // Source 4x downsample, Aperture=1, Gamma=1, Highlights=1; 22-point kernel.
 vec2 stepSize=vec2(6./960.,6./540.)*depth/u_crop.zw;
 vec3 accum=toneMap(base,-.999);
 for(int i=0;i<7;i++){float a=float(i)*6.2831853/7.;vec2 offset=vec2(cos(a),sin(a))*.53333336*stepSize;accum+=toneMap(texture2D(u_image,clamp(v+offset,0.,1.)).rgb,-.999);}
 for(int i=0;i<14;i++){float a=float(i)*6.2831853/14.;vec2 offset=vec2(cos(a),sin(a))*stepSize;accum+=toneMap(texture2D(u_image,clamp(v+offset,0.,1.)).rgb,-.999);}
 vec3 blurred=toneMap(accum/22.,.999);
 float alpha=clamp(min(.15,depth*.36)*9.,0.,1.);
 gl_FragColor=vec4(mix(base,blurred,alpha),1.);
}`;
const maskPaths=["/hero-wallpapers/v1/sea-effect-masks.png","/hero-wallpapers/v1/sea-sway-masks.png","/hero-wallpapers/v1/sea-water-normal.png"];
let maskPromise:Promise<HTMLImageElement[]>|undefined;
function loadMasks(){
 if(!maskPromise){maskPromise=Promise.all(maskPaths.map(src=>new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();const timeout=setTimeout(()=>{im.src="";reject(Error("mask timeout"));},6500);im.onload=()=>{clearTimeout(timeout);resolve(im);};im.onerror=()=>{clearTimeout(timeout);reject(Error("mask unavailable: "+src));};im.src=wallpaperMediaUrl(src);}))).catch(e=>{maskPromise=undefined;throw e;});}
 return maskPromise;
}
// Low-power / no-WebGL fallback. Only masked pixels are repainted at a bounded
// resolution, leaving the untouched high-resolution poster underneath.
function seaSoftwareEffect(root:HTMLElement,opts:EffectOptions,im:HTMLImageElement,masks:HTMLImageElement[]):EffectHandle{
 const canvas=makeCanvas(root,"sea"),ctx=canvas.getContext("2d",{alpha:true});if(!ctx){canvas.remove();throw Error("no canvas2d");}
 function pixels(image:HTMLImageElement,max=960){
  const c=document.createElement("canvas"),r=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));c.width=Math.max(1,Math.round(image.naturalWidth*r));c.height=Math.max(1,Math.round(image.naturalHeight*r));
  const g=c.getContext("2d",{willReadFrequently:true})!;g.drawImage(image,0,0,c.width,c.height);return {w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data};
 }
 const source=pixels(im,720),[mask,sway,normal]=masks.map(m=>pixels(m,720));
 type Pixels=typeof source;
 const at=(p:Pixels,x:number,y:number)=>((cap(Math.floor(y*p.h),0,p.h-1)*p.w+cap(Math.floor(x*p.w),0,p.w-1))*4);
 const frac=(x:number)=>x-Math.floor(x);
 const portrait=im.naturalWidth<im.naturalHeight,cx=portrait?.3758:0,cw=portrait?.3164:1;
 let running=true,raf=0,last=0,start=performance.now(),tx=0,ty=0,px=0,py=0,announced=false,interval=95,budget=root.clientWidth<768?50000:80000,slowFrames=0;
 let frame:ImageData,points:{i:number;x:number;y:number;alpha:number}[]=[];
 function refresh(){
  dimensions(root,canvas,budget);frame=ctx!.createImageData(canvas.width,canvas.height);points=[];
  const style=getComputedStyle(im),p=style.objectPosition.split(" ").map(v=>parseFloat(v)/100);
  const view=wallpaperTextureView(root.clientWidth,root.clientHeight,im.naturalWidth,im.naturalHeight,style.objectFit==="contain"?"contain":"cover",Number.isFinite(p[0])?p[0]:.5,Number.isFinite(p[1])?p[1]:.5);
  for(let j=0;j<canvas.height;j++)for(let i=0;i<canvas.width;i++){
   const u=view.x+(i+.5)/canvas.width*view.sx,v=view.y+(j+.5)/canvas.height*view.sy;
   if(u<0||v<0||u>1||v>1)continue;
   const x=cx+u*cw,y=v,m=at(mask,x,y),a=at(sway,x,y);
   const mag=Math.max(Math.abs(sway.d[a]-127),Math.abs(sway.d[a+1]-127),Math.abs(sway.d[a+2]-127),Math.abs(sway.d[a+3]-127));
   const alpha=cap(Math.max(mask.d[m]*3,mask.d[m+1]*3,mag*7)-7,0,255);
   if(alpha>0)points.push({i:(j*canvas.width+i)*4,x,y,alpha});
  }
 }
 const move=(e:PointerEvent)=>{const b=root.getBoundingClientRect();tx=cap((e.clientX-b.left)/b.width*2-1,-1,1);ty=cap((e.clientY-b.top)/b.height*2-1,-1,1);};
 const leave=()=>{tx=ty=0;};
 refresh();const observer=typeof ResizeObserver==="function"?new ResizeObserver(refresh):undefined;observer?.observe(root);
 root.addEventListener("pointermove",move,{passive:true});root.addEventListener("pointerdown",move,{passive:true});root.addEventListener("pointerleave",leave,{passive:true});
 canvas.dataset.renderer="canvas2d-masked";
 function tick(now:number){if(!running)return;raf=requestAnimationFrame(tick);if(now-last<interval)return;const begin=performance.now();last=now;px+=(tx-px)*.18;py+=(ty-py)*.18;
  const t=(now-start)/1000,shake2=Math.sin(t*1.04)*.996*.076*.076*2,shake1=Math.sin(t)*.996*.1*.1*2,k=t*.0121,d=frame.data;
  for(const z of points){
   let x=z.x,y=z.y,a=at(sway,x,y);x+=shake2*(sway.d[a+2]/255-.498);y+=shake2*(sway.d[a+3]/255-.498);
   const iris=mask.d[at(mask,x,y)+1]/255;x-=px*.0005*iris;y-=py*.0005*iris;
   a=at(sway,x,y);x+=shake1*(sway.d[a]/255-.498);y+=shake1*(sway.d[a+1]/255-.498);
   const water=mask.d[at(mask,x,y)]/255;
   if(water>.002){const n1=at(normal,frac((x+k)*1.7777778),frac(y+k)),n2=at(normal,frac((x*1.333-k)*1.7777778),frac(y*1.333-k));
    const nx=(normal.d[n1]+normal.d[n2])/127.5-2,ny=(normal.d[n1+1]+normal.d[n2+1])/127.5-2,nz=normal.d[n1+2]/127.5-1;
    const len=Math.hypot(nx,ny,nz)||1;x+=nx/len*.01*water;y+=ny/len*.01*water;
   }
   const q=at(source,(x-cx)/cw,y),i=z.i;d[i]=source.d[q];d[i+1]=source.d[q+1];d[i+2]=source.d[q+2];d[i+3]=z.alpha;
  }
  ctx!.putImageData(frame,0,0);
  if(!announced){announced=true;opts.onState?.("playing","轻量海面动效 · 触摸可互动。");}
  const cost=performance.now()-begin;if(cost>8&&budget>30000){budget=30000;interval=125;refresh();canvas.dataset.quality="adaptive";}else if(cost>16){if(++slowFrames>=5){running=false;cancelAnimationFrame(raf);opts.onState?.("error","设备绘制吃力，已暂停海面动效。");}}else slowFrames=0;

 }
 raf=requestAnimationFrame(tick);
 return{refresh,dispose:()=>{running=false;cancelAnimationFrame(raf);observer?.disconnect();root.removeEventListener("pointermove",move);root.removeEventListener("pointerdown",move);root.removeEventListener("pointerleave",leave);canvas.remove();points=[];}};
}
function seaEffect(root:HTMLElement,opts:EffectOptions):EffectHandle{
 const canvas=makeCanvas(root,"sea");let running=true,raf=0,observer:ResizeObserver|undefined,fallback:EffectHandle|undefined,loadedMasks:HTMLImageElement[]|undefined;
 let gl:WebGLRenderingContext|null=null,program:WebGLProgram|null=null,buffer:WebGLBuffer|null=null,textures:WebGLTexture[]=[],shaders:WebGLShader[]=[];
 let refresh=()=>fallback?.refresh();let target=[0,0],pointer=[0,0];
 const move=(e:PointerEvent)=>{const b=root.getBoundingClientRect();target=[cap((e.clientX-b.left)/b.width*2-1,-1,1),cap((e.clientY-b.top)/b.height*2-1,-1,1)];};
 const leave=()=>{target=[0,0];};
 function disposeGL(){
  cancelAnimationFrame(raf);observer?.disconnect();if(gl){textures.forEach(t=>gl!.deleteTexture(t));shaders.forEach(s=>gl!.deleteShader(s));if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);gl.getExtension("WEBGL_lose_context")?.loseContext();}
  canvas.remove();root.removeEventListener("pointermove",move);root.removeEventListener("pointerleave",leave);root.removeEventListener("pointerdown",move);
 }
 function useFallback(error?:unknown){
  if(!running||fallback)return;disposeGL();if(error!==undefined)root.dataset.wallpaperEffectError=error instanceof Error?error.message:String(error);
  const im=opts.image();
  if(im?.complete&&im.naturalWidth&&loadedMasks){try{fallback=seaSoftwareEffect(root,opts,im,loadedMasks);root.dataset.wallpaperEffectFallback="software";return;}catch(e){console.warn("Wallpaper software fallback",e);}}
  fallback={refresh:()=>{},dispose:()=>{}};root.dataset.wallpaperEffectFallback="static";opts.onState?.("error","海面动效未能载入，已保留原图。");
 }
 (async()=>{
  try{
   const im=opts.image();if(!im)throw Error("static frame unavailable");if(!im.complete||!im.naturalWidth){if(typeof im.decode==="function")await im.decode();else await new Promise<void>((resolve,reject)=>{im.addEventListener("load",()=>resolve(),{once:true});im.addEventListener("error",()=>reject(Error("image unavailable")),{once:true});});}if(!running)return;
   const masks=await loadMasks();loadedMasks=masks;if(!running)return;
   // Default to the CPU mask renderer on every device; WebGL is only an explicit future quality option.
   if(!opts.allowGpu){useFallback();return;}
   gl=canvas.getContext("webgl",{alpha:true,premultipliedAlpha:false,antialias:false,powerPreference:"low-power"});if(!gl)throw Error("no WebGL");
   const g=gl;
   function shader(type:number,code:string){const sh=g.createShader(type)!;shaders.push(sh);g.shaderSource(sh,code);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh)||"shader");return sh;}
   function makeProgram(vertex:string,fragment:string){
    const p=g.createProgram()!;g.attachShader(p,shader(g.VERTEX_SHADER,vertex));g.attachShader(p,shader(g.FRAGMENT_SHADER,fragment));g.linkProgram(p);
    if(!g.getProgramParameter(p,g.LINK_STATUS)){g.deleteProgram(p);throw Error("link");}return p;
   }
   buffer=g.createBuffer()!;g.bindBuffer(g.ARRAY_BUFFER,buffer);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),g.STATIC_DRAW);
   function bindProgram(p:WebGLProgram){
    g.useProgram(p);g.bindBuffer(g.ARRAY_BUFFER,buffer);const attr=g.getAttribLocation(p,"a");g.enableVertexAttribArray(attr);g.vertexAttribPointer(attr,2,g.FLOAT,false,0,0);
   }
   const portrait=im.naturalWidth<im.naturalHeight,crop=[portrait ? .3758 : 0,0,portrait ? .3164 : 1,1];
   [im,...masks].forEach((image,i)=>{
    const tex=g.createTexture()!;textures.push(tex);g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,tex);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL,g.NONE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,i===3?g.REPEAT:g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,i===3?g.REPEAT:g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,image);
   });
   // Cache the nonanimated Bokeh pass into a texture, then use only one lightweight draw per frame.
   const bokeh=makeProgram(BOKEH_VERTEX,BOKEH_FRAGMENT),fbo=g.createFramebuffer()!,blur=g.createTexture()!;
   const ratio=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight),Math.sqrt(1050000/(im.naturalWidth*im.naturalHeight))),bw=Math.round(im.naturalWidth*ratio),bh=Math.round(im.naturalHeight*ratio);
   try{
    g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,blur);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,bw,bh,0,g.RGBA,g.UNSIGNED_BYTE,null);
    g.bindFramebuffer(g.FRAMEBUFFER,fbo);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,blur,0);
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error("bokeh buffer");
    bindProgram(bokeh);g.uniform1i(g.getUniformLocation(bokeh,"u_image"),0);g.uniform1i(g.getUniformLocation(bokeh,"u_mask"),1);g.uniform4fv(g.getUniformLocation(bokeh,"u_crop"),crop);
    g.viewport(0,0,bw,bh);g.drawArrays(g.TRIANGLE_STRIP,0,4);
    textures.push(blur);
   }catch(e){g.deleteTexture(blur);throw e;}finally{g.bindFramebuffer(g.FRAMEBUFFER,null);g.deleteFramebuffer(fbo);g.deleteProgram(bokeh);}
   program=makeProgram(VERTEX,FRAGMENT);bindProgram(program);
   const u=(name:string)=>g.getUniformLocation(program!,name);
   g.uniform1i(u("u_image"),4);g.uniform1i(u("u_mask"),1);g.uniform1i(u("u_sway"),2);g.uniform1i(u("u_normal"),3);
   g.uniform4fv(u("u_crop"),crop);
   const viewU=u("u_view"),pointerU=u("u_pointer"),timeU=u("u_t");
   let budget=root.clientWidth<600?850000:1050000,slowFrames=0;
   refresh=()=>{
    if(!running)return;const d=dimensions(root,canvas,budget),style=getComputedStyle(im);
    const values=style.objectPosition.split(" ").map(p=>parseFloat(p)/100);
    const view=wallpaperTextureView(d.w,d.h,im.naturalWidth,im.naturalHeight,style.objectFit==="contain"?"contain":"cover",Number.isFinite(values[0])?values[0]:.5,Number.isFinite(values[1])?values[1]:.5);
    g.viewport(0,0,canvas.width,canvas.height);g.uniform4f(viewU,view.x,view.y,view.sx,view.sy);
   };
   refresh();observer=new ResizeObserver(refresh);observer.observe(root);
   root.addEventListener("pointermove",move,{passive:true});root.addEventListener("pointerdown",move,{passive:true});root.addEventListener("pointerleave",leave,{passive:true});
   let last=0,start=performance.now(),announced=false;canvas.dataset.renderer="webgl";
   function tick(t:number){if(!running)return;raf=requestAnimationFrame(tick);if(t-last<(budget<700000?48:40))return;
    if(last&&t-last>68)slowFrames++;else slowFrames=Math.max(0,slowFrames-1);
    if(slowFrames>=10&&budget>600000){budget=600000;slowFrames=0;refresh();canvas.dataset.quality="adaptive";}
    last=t;
    pointer=pointer.map((v,i)=>v+(target[i]-v)*.14);g.uniform2f(pointerU,pointer[0],pointer[1]);g.uniform1f(timeU,(t-start)/1000);g.drawArrays(g.TRIANGLE_STRIP,0,4);if(!announced){announced=true;opts.onState?.("playing","原始海面遮罩动效 · GPU 渲染。");}
   }
   raf=requestAnimationFrame(tick);
  }catch(error){useFallback(error);}
 })();
 return{refresh:()=>refresh(),dispose:()=>{running=false;fallback?.dispose();disposeGL();maskPromise=undefined;delete root.dataset.wallpaperEffectFallback;delete root.dataset.wallpaperEffectError;}};
}

export function createHeroSceneEffect(root:HTMLElement,kind:SceneEffect,opts:EffectOptions):EffectHandle{
 root.dataset.wallpaperEffectActive=kind;
 const delegate=kind==="sea"?seaEffect(root,opts):particleEffect(root,kind,opts);
 return{refresh:delegate.refresh,dispose:()=>{delegate.dispose();delete root.dataset.wallpaperEffectActive;}};
}
