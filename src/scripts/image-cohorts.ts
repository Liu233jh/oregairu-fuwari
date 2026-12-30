// Small, related image groups reveal together if none was already painted.
// Do not hold page text, LCP hero, Live2D canvas, or off-screen images.
// Cached images remain visible; weak connections fall back after 550ms.
const GROUP = '[data-image-cohort]';
const MAX_WAIT = 550;
const seen = new WeakSet<HTMLElement>();
const watching = new Set<HTMLElement>();
const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
const visible = (group: HTMLElement) => group.getBoundingClientRect().bottom >= 0 && group.getBoundingClientRect().top <= innerHeight + 180;
const images = (group: HTMLElement) => Array.from(group.querySelectorAll<HTMLImageElement>('img[src], img[srcset]')).filter(i => !i.hidden);
function finish(group: HTMLElement) {
 const timer = timers.get(group);
 if (timer) clearTimeout(timer);
 timers.delete(group);
 group.removeAttribute('data-image-wait');
 watching.delete(group);
 observer?.unobserve(group);
}
function check(group: HTMLElement) {
 if (!group.isConnected || images(group).every(i => i.complete)) finish(group);
}
function start(group: HTMLElement) {
 if (seen.has(group) || !group.isConnected) return;
 const list = images(group);
 if (list.length < 2) return;
 seen.add(group);
 // Never turn already displayed images invisible. Error completion counts
 // as ready, so a bad URL never blocks the other images.
 if (list.some(i => i.complete && i.naturalWidth > 0) || list.every(i => i.complete)) return;
 group.setAttribute('data-image-wait', '');
 watching.add(group);
 timers.set(group, setTimeout(() => finish(group), MAX_WAIT));
}
const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
 for (const e of entries) if (e.isIntersecting) { observer?.unobserve(e.target); start(e.target as HTMLElement); }
}, { rootMargin: '180px' }) : null;
function scan(root: Element) {
 const groups = root.matches(GROUP) ? [root] : Array.from(root.querySelectorAll(GROUP));
 for (const group of groups as HTMLElement[]) {
  if (seen.has(group)) continue;
  if (visible(group)) start(group);
  else observer?.observe(group);
 }
}
function imageEvent(event: Event) {
 if (!(event.target instanceof HTMLImageElement)) return;
 const group=event.target.closest<HTMLElement>(GROUP);
 if (group && watching.has(group)) check(group);
}
let booted=false;
export function initImageCohorts() {
 if (!booted) {
  booted=true;
  document.addEventListener('load', imageEvent, true);
  document.addEventListener('error', imageEvent, true);
  // Account editing and other client-only components can add groups after
  // Astro hydration. Observe additions only, never style/attribute mutations.
  new MutationObserver(records => {
   for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) {
    scan(node);
    const parent=node.closest<HTMLElement>(GROUP);
    if(parent&&!seen.has(parent))scan(parent);
   }
   for(const group of watching) if(!group.isConnected)finish(group);
  }).observe(document.body,{childList:true,subtree:true});
 }
 const main=document.querySelector('main');
 if(main)scan(main);
}
