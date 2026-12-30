<script>
 import { onMount, tick } from 'svelte';
 import { articleProgress, activeArticleHeading } from '../scripts/article-reader-state';
 import '../styles/article-reading.css';

 let root, tocButton, entries=[], headings=[], body, shell;
 let ready=false, expanded=false, focusMode=false, progress=0, active=-1;
 let frame=0;
 const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const readTop=()=>Math.max(16,root?.getBoundingClientRect().bottom+12 || 80);
 const readBottom=()=>window.innerHeight-20;

 function update(){
  frame=0;
  if(!body?.isConnected)return;
  const rect=body.getBoundingClientRect();
  const top=readTop();
  const nextProgress=articleProgress(rect.top,rect.bottom,top,readBottom());
  if(progress!==nextProgress)progress=nextProgress;
  const nextActive=activeArticleHeading(headings.map(h=>h.getBoundingClientRect().top),top+10);
  if(active!==nextActive)active=nextActive;
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update)}
 function resolve(){
  if(!body)return;
  // Headings are actual rendered Markdown anchors, or stable IDs assigned by the online editor page.
  headings=Array.from(body.querySelectorAll('h2[id],h3[id],h4[id],h1[id]'));
  entries=headings.map(h=>({id:h.id,text:h.textContent?.replace(/\s*#\s*$/,'').trim()||h.id,depth:Number(h.tagName[1])}));
  ready=true;schedule();
 }
 function closeToc(restore=false){expanded=false;if(restore)tocButton?.focus({preventScroll:true})}
 function onOutside(e){if(expanded&&!root?.contains(e.target))closeToc(false)}
 function onKey(e){if(e.key==='Escape'&&expanded){e.stopPropagation();closeToc(true)}}
 function jump(e,id){
  const target=headings.find(h=>h.id===id);
  if(!target)return;
  e.preventDefault();
  closeToc();
  // Use an actual heading target and preserve the native deep-link URL.
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  const y=Math.max(0,window.scrollY+target.getBoundingClientRect().top-72);
  window.scrollTo({top:y,behavior:reduced()?'instant':'smooth'});
  try { history.replaceState(history.state,'','#'+encodeURIComponent(id)); } catch {}
  schedule();
 }
 async function toggleFocus(){
  if(!shell||!body)return;
  closeToc();
  // Widening/reflowing text should keep the current paragraph in the viewport.
  const start=readTop();
  const visible=Array.from(body.querySelectorAll('p,h1,h2,h3,h4,li,blockquote,pre')).find(
   el=>el.getBoundingClientRect().bottom>start
  );
  const oldY=visible?.getBoundingClientRect().top;
  focusMode=!focusMode;
  shell.dataset.readerFocus=String(focusMode);
  await tick();
  if(visible&&oldY!==undefined&&oldY<window.innerHeight){
   const shift=visible.getBoundingClientRect().top-oldY;
   if(Math.abs(shift)>2)window.scrollBy({top:shift,behavior:'instant'});
  }
  schedule();
 }
 onMount(()=>{
  shell=root?.closest('[data-reader-shell]');
  body=shell?.querySelector('[data-reader-content]');
  if(!shell||!body)return;
  resolve();
  const controller=new AbortController();
  const opts={passive:true,signal:controller.signal};
  window.addEventListener('scroll',schedule,opts);
  window.addEventListener('resize',schedule,opts);
  window.addEventListener('hashchange',schedule,opts);
  document.addEventListener('pointerdown',onOutside,opts);
  document.addEventListener('keydown',onKey,{signal:controller.signal});
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
  observer?.observe(body);observer?.observe(root);
  document.fonts?.ready.then(()=>{if(root?.isConnected)schedule()});
  // Astro's page swap can cache a former island; do not leave focus styling on
  // an article that has been detached or keep global scroll listeners alive.
  const detach=()=>{if(!root?.isConnected)cleanup()};
  let disposed=false;
  function cleanup(){
   if(disposed)return;disposed=true;
   controller.abort();observer?.disconnect();if(frame)cancelAnimationFrame(frame);
   if(shell)delete shell.dataset.readerFocus;
   document.removeEventListener('swup:content:replace',detach);
  }
  document.addEventListener('swup:content:replace',detach);
  return cleanup;
 });
</script>

<div class="spring-reader" bind:this={root}>
 <div class="reader-panel">
  <div class="reader-status">
   <span class="reader-kicker">春学志 · 阅读</span>
   <div class="reader-meter" role="progressbar" aria-label="文章正文阅读进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}>
    <span class="reader-meter-value" style:transform={'scaleX('+progress/100+')'}></span>
   </div>
   <strong class="reader-percent">{progress}%</strong>
  </div>
  <div class="reader-actions">
   {#if entries.length}
    <button type="button" bind:this={tocButton} class="reader-button" aria-expanded={expanded} aria-controls="spring-reader-toc" on:click={()=>expanded=!expanded}>
     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/></svg><span>目录</span>
    </button>
   {/if}
   <button type="button" class="reader-button" aria-pressed={focusMode} disabled={!ready} on:click={toggleFocus}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M9 10h6m-6 4h6"/></svg><span>{focusMode?'退出专注':'专注阅读'}</span>
   </button>
  </div>
 </div>
 {#if entries.length}
  <nav id="spring-reader-toc" class="reader-toc" aria-label="本文目录" hidden={!expanded}>
   <div class="reader-toc-title"><div><small>CONTENTS · {entries.length} 节</small><strong>本文目录</strong></div><button type="button" class="reader-close" aria-label="关闭目录" on:click={()=>closeToc(true)}>×</button></div>
   <ol>
    {#each entries as entry,i (entry.id)}
     <li class:subsection={entry.depth>2}>
      <a href={'#'+encodeURIComponent(entry.id)} data-no-swup="true" aria-current={i===active?'location':undefined} on:click={e=>jump(e,entry.id)}>
       <span class="reader-section-number">{String(i+1).padStart(2,'0')}</span><span>{entry.text}</span>
       {#if i===active}<span class="reader-now" aria-hidden="true">正在阅读</span>{/if}
      </a>
     </li>
    {/each}
   </ol>
  </nav>
 {/if}
</div>
