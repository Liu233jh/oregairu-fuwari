/**
 * Unified stage framing uses the visible character area, not the transparent Cubism
 * canvas. Default visible geometry of the six shipped model/outfit pairs:
 * x ∈ [0.195, 0.780], y ∈ [0.109, 0.691] of their 1280×2000 canvas.
 * Reserve extra headroom/side room for idle movements and action poses.
 * Position once on load/resize (not per frame, avoiding jitter).
 */
export function mobileStageFit(w: number, h: number, mw: number, mh: number) {
 if (![w,h,mw,mh].every(n=>Number.isFinite(n)&&n>0)) return null;
 const top=27, bottom=12;
 const available=Math.max(1,h-top-bottom);
 const minY=.08, maxY=.73, centerY=(minY+maxY)/2;
 const scale=Math.min(w/(mw*.82),available/(mh*(maxY-minY)));
 return {scale,x:w/2,y:top+available/2+(.5-centerY)*mh*scale};
}
