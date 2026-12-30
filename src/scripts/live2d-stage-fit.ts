/**
 * Fit the visible Cubism character, not the transparent texture canvas.
 * The six shipped model/outfit pairs occupy roughly y=.109–.691 of
 * the 1280×2000 model. The common lower visible bound .666 is used
 * as a virtual stage floor: the cut-off legs touch the stage boundary,
 * including narrower models, instead of floating above it.
 * Scale is limited by headroom and horizontal motion room, and is
 * computed only on load/resize so pose motion does not jitter.
 */
export function mobileStageFit(w: number, h: number, mw: number, mh: number) {
 if (![w,h,mw,mh].every(n=>Number.isFinite(n)&&n>0)) return null;
 const top=Math.min(27,h*.2), minY=.08, floorY=.666;
 const available=Math.max(1,h-top);
 const scale=Math.min(w/(mw*.82),available/(mh*(floorY-minY)));
 // 2px of overscan avoids a one-pixel gap from fractional rendering.
 return {scale,x:w/2,y:h+2-(floorY-.5)*mh*scale};
}
