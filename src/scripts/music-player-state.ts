export interface ViewportBounds { left: number; top: number; right: number; bottom: number }
export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export interface Placement { left: number; top?: number; bottom?: number; width: number; maxHeight: number }
const clamp = (value: number, lo: number, hi: number) => Math.min(Math.max(value, lo), Math.max(lo, hi));
export function normalizedPoint(point: Point): Point {
 return {x: clamp(Number.isFinite(point.x) ? point.x : 0, 0, 1), y: clamp(Number.isFinite(point.y) ? point.y : 1, 0, 1)};
}
export function containBall(point: Point, bounds: ViewportBounds, size: Size): Point {
 return {x: clamp(point.x, bounds.left, bounds.right - size.width), y: clamp(point.y, bounds.top, bounds.bottom - size.height)};
}
export function restoreBall(position: Point, bounds: ViewportBounds, size: Size): Point {
 const p = normalizedPoint(position);
 return containBall({x: bounds.left + p.x * Math.max(0, bounds.right - bounds.left - size.width), y: bounds.top + p.y * Math.max(0, bounds.bottom - bounds.top - size.height)}, bounds, size);
}
export function rememberBall(point: Point, bounds: ViewportBounds, size: Size): Point {
 const p = containBall(point, bounds, size);
 return normalizedPoint({x: (p.x-bounds.left)/Math.max(1,bounds.right-bounds.left-size.width), y: (p.y-bounds.top)/Math.max(1,bounds.bottom-bounds.top-size.height)});
}
export function placePanel(ball: Point, bounds: ViewportBounds, size: Size, layoutHeight: number): Placement {
 const gap=10, width=Math.min(340,Math.max(0,bounds.right-bounds.left));
 const above=Math.max(0,ball.y-bounds.top-gap), below=Math.max(0,bounds.bottom-ball.y-size.height-gap);
 const leftRoom=ball.x-bounds.left-gap, rightRoom=bounds.right-ball.x-size.width-gap;
 const fullHeight=Math.max(0,bounds.bottom-bounds.top);
 if (Math.max(above,below)<270 && Math.max(leftRoom,rightRoom)>=width) {
  return {left: rightRoom>=leftRoom ? ball.x+size.width+gap : ball.x-width-gap, top:bounds.top,width,maxHeight:Math.min(620,fullHeight)};
 }
 const left=clamp(ball.x+size.width/2-width/2,bounds.left,bounds.right-width);
 if (above>=below) return {left, bottom:layoutHeight-ball.y+gap, width, maxHeight:above};
 return {left, top:ball.y+size.height+gap, width, maxHeight:below};
}
export function articleRoute(pathname: string, search: string, base = "/"): "static"|"online"|null {
 const root=base.replace(/\/$/,"");
 if (pathname.startsWith(root+"/posts/") && pathname.slice((root+"/posts/").length).replace(/\/+$/,"")) return "static";
 if (pathname.replace(/\/$/,"")===root+"/articles" && !!new URLSearchParams(search).get("slug")?.trim()) return "online";
 return null;
}
export function nextReadingId(tracks: readonly {id:string;kind:string}[], currentId="", random=Math.random): string {
 const all=tracks.filter(t=>t.kind==="instrumental");
 if (!all.length) return "";
 const options=all.filter(t=>t.id!==currentId);
 const pool=options.length?options:all;
 return pool[Math.min(pool.length-1,Math.max(0,Math.floor(random()*pool.length)))].id;
}
