/**
 * Keep the outgoing page intact while Swup fetches HTML and route CSS.
 * The head plugin normally removes the old styles before awaiting new ones;
 * that can expose an unstyled outgoing page on a slow connection.
 */
const installed = new WeakSet<object>();
const styles = 'link[rel="stylesheet"],style';
const buildId = (doc: Document) => doc.querySelector<HTMLMetaElement>('meta[name="site-build"]')?.content;
const CACHE_AGE = 120_000;
let pendingLink: Element | undefined;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;
let activeVisit: number | undefined;

function feedback(visit: any) {
 clearFeedback();
 activeVisit=visit.id;
 pendingLink=visit.trigger?.el;
 pendingLink?.setAttribute('data-nav-active','');
 // The fixed navbar survives soft navigation. Close its mobile flyout when
 // a destination is accepted so the next tap opens, rather than closes, it.
 if(pendingLink?.closest('#nav-menu-panel')){
  document.getElementById('nav-menu-panel')?.classList.add('float-panel-closed');
 }

 document.documentElement.setAttribute('data-nav-pending','');
 document.querySelector('main')?.setAttribute('aria-busy','true');
 pendingTimer=setTimeout(()=>{
  if(activeVisit!==visit.id)return;
  const status=document.getElementById('nav-loading-status');
  if(status){status.hidden=false;status.textContent='正在打开…';}
 },140);
}
function clearFeedback(visit?: any){
 if(visit!==undefined&&activeVisit!==visit.id)return;
 clearTimeout(pendingTimer);pendingTimer=undefined;
 pendingLink?.removeAttribute('data-nav-active');pendingLink=undefined;
 activeVisit=undefined;
 document.documentElement.removeAttribute('data-nav-pending');
 document.querySelector('main')?.removeAttribute('aria-busy');
 const status=document.getElementById('nav-loading-status');
 if(status){status.hidden=true;status.textContent='';}
}
function reloadDestination(visit:any): never {
 // Swup has already pushed the destination URL. Replace that history slot,
 // rather than adding a duplicate and breaking the back button.
 location.replace(visit.to.url+(visit.to.hash||''));
 // Swup 4 treats a falsy thrown value as an aborted visit; stop the old DOM swap.
 throw undefined;
}
export function installSmoothNavigation(swup:any) {
 if(!swup?.hooks||installed.has(swup))return;
 installed.add(swup);
 const bootBuild=buildId(document);
 const head=swup.findPlugin?.('SwupHeadPlugin');
 const oldStyles=new Map<number, Element[]>();
 const prewarmed=new Set<string>();
 let warmLinks:HTMLLinkElement[]=[];
 function clearWarm(){
  for(const link of warmLinks)link.remove();
  warmLinks=[];
 }
 // Swup already preloads HTML when the user hovers/touches a link. Warm at
 // most two missing, versioned stylesheets for that same navigation intent.
 // Do not prefetch images, private account data, or any unrelated page.
 swup.hooks.on('page:preload',(_visit:any,{page,url}:any)=>{
  if(!page?.html||!url||document.hidden)return;
  const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  if(connection?.saveData||/(^|-)2g$|3g/.test(connection?.effectiveType||''))return;
  const destination=new URL(url,location.href);
  if(destination.origin!==location.origin||destination.pathname===location.pathname||
   !['/','/works/','/quotes/','/club/','/articles/'].includes(destination.pathname))return;
  const doc=new DOMParser().parseFromString(page.html,'text/html');
  if(bootBuild&&buildId(doc)!==bootBuild)return;
  clearWarm();
  const active=new Set([...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map(l=>l.href));
  const missing=[...doc.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')]
   .map(l=>new URL(l.getAttribute('href')!,location.href))
   .filter(u=>u.origin===location.origin&&u.pathname.includes('/_astro/')&&u.pathname.endsWith('.css')&&!active.has(u.href)&&!prewarmed.has(u.href)).slice(0,2);
  for(const u of missing){
   const link=document.createElement('link');link.rel='preload';link.as='style';link.href=u.href;link.fetchPriority='low';
   link.dataset.routeCssWarm='';
   link.addEventListener('error',()=>{prewarmed.delete(u.href);link.remove();},{once:true});
   prewarmed.add(u.href);warmLinks.push(link);document.head.append(link);
  }
  // Browsers may evict an unused preload; don't grow a permanent warming cache.
  if(prewarmed.size>12)prewarmed.clear();
 });

 if(head?.options){
  // Persist ONLY styles during the head update; prune after content replacement.
  const previous=head.options.persistTags;
  head.options.persistTags=(el:Element)=>el.matches(styles)||
   (typeof previous==='function'?previous(el):typeof previous==='string'?el.matches(previous):Boolean(previous));
 }
 swup.hooks.on('cache:set',(_v:any,{page}:any)=>swup.cache.update(page.url,{siteCachedAt:Date.now()}));
 swup.hooks.on('visit:start',(visit:any)=>{
  // Soft navigation should not add artificial fade-out/slide-in waits.
  visit.animation.animate=false;
  const now=Date.now();
  swup.cache.prune((_url:string,page:any)=>typeof page.siteCachedAt==='number'&&now-page.siteCachedAt>CACHE_AGE);
  feedback(visit);
 });
 swup.hooks.before('content:replace',(visit:any)=>{
  const next:Document|undefined=visit.to.document;
  const nextBuild=next&&buildId(next);
  if(bootBuild&&nextBuild&&bootBuild!==nextBuild){clearWarm();swup.cache.clear();reloadDestination(visit);}
  if(head?.options&&next)oldStyles.set(visit.id,[...document.head.querySelectorAll(styles)]);
 },{priority:-100});
 swup.hooks.before('content:replace',(visit:any)=>{
  // The head plugin awaits stylesheet readiness, but it times out after 3s.
  // Never insert an unstyled page after a failed route CSS load.
  const next:Document|undefined=visit.to.document;
  if(!next)return;
  const required=new Set([...next.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')].map(el=>el.getAttribute('href')));
  const unready=[...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')]
    .some(el=>required.has(el.getAttribute('href'))&&el.getAttribute('href')?.includes('/_astro/')&&!el.sheet);
  if(unready){swup.cache.clear();reloadDestination(visit);}
 },{priority:100});
 swup.hooks.on('content:replace',(visit:any)=>{
  const next:Document|undefined=visit.to.document;
  const old=oldStyles.get(visit.id);
  oldStyles.delete(visit.id);
  if(old&&next){
   const target=new Set([...next.head.querySelectorAll(styles)].map(el=>el.outerHTML));
   for(const el of old)if(el.isConnected&&!target.has(el.outerHTML))el.remove();
  }
 },{priority:-100});
 swup.hooks.on('visit:end',(visit:any)=>{oldStyles.delete(visit.id);clearWarm();clearFeedback(visit);});
 swup.hooks.on('visit:abort',(visit:any)=>{oldStyles.delete(visit.id);clearFeedback(visit);});
 // A foreground tab returning after a while should fetch fresh HTML rather
 // than display a previous deployment indefinitely. Assets remain browser-cached.
 let hiddenAt=0;
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)hiddenAt=Date.now();
  else if(hiddenAt&&Date.now()-hiddenAt>CACHE_AGE)swup.cache.clear();
 });
 window.addEventListener('pageshow',e=>{if(e.persisted)swup.cache.clear();});
}
