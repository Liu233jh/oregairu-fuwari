<script lang="ts">
 import {onMount,tick} from "svelte";
 export let groups:{id:string;no:string;label:string;title:string;description:string;layout:string;items:{id:string;title:string;caption:string;thumb:string;medium:string;full:string;thumbWidth:number;mediumWidth:number;cardSrcset?:string;width:number;height:number;source:string}[]}[];
 let currentGroup=-1,currentIndex=-1,dialog:HTMLDialogElement,ready=false,trigger:HTMLElement|null=null;
 $: current=groups[currentGroup]?.items[currentIndex];
 $: count=groups[currentGroup]?.items.length||0;
 onMount(()=>{ready=true;return()=>{if(dialog?.open)dialog.close();}});
 async function open(event:MouseEvent,g:number,i:number){
  if(!ready||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault(); trigger=event.currentTarget as HTMLElement;
  currentGroup=g;currentIndex=i;await tick();
  if(dialog&&!dialog.open)dialog.showModal();
 }
 function step(delta:number){if(count>0)currentIndex=((currentIndex+delta)%count+count)%count;}
 function close(){if(dialog?.open)dialog.close();}
 function reset(){currentGroup=-1;currentIndex=-1;trigger?.focus({preventScroll:true});trigger=null;}
 function keys(e:KeyboardEvent){if(e.key==="ArrowLeft"){e.preventDefault();step(-1)}else if(e.key==="ArrowRight"){e.preventDefault();step(1)}}
</script>
{#each groups as group,g}
 <section id={group.id} class="visual-album" aria-labelledby={"album-"+group.id}>
  <header><div><p>{group.no} / {group.label}</p><h2 id={"album-"+group.id}>{group.title}</h2><span>{group.description}</span></div><b>{String(group.items.length).padStart(2,"0")} / IMAGES</b></header>
  <div class="visual-grid" class:poster={group.layout==="poster"}>
   {#each group.items as item,i}
    <article class="visual-card">
     <a href={item.full} target="_blank" rel="noopener" data-no-swup on:click={e=>open(e,g,i)} aria-label={"查看："+item.title} class="visual-photo">
      <img src={item.thumb} srcset={item.cardSrcset??(item.medium!==item.thumb?`${item.thumb} ${item.thumbWidth}w, ${item.medium} ${item.mediumWidth}w`:undefined)} sizes={group.layout==="poster"?"(max-width:700px) 30vw, (max-width:1240px) 31vw, 390px":"(max-width:700px) 46vw, (max-width:1240px) 31vw, 390px"} width={item.width} height={item.height} alt={item.title} loading="lazy" decoding="async" fetchpriority="low" />
      <span aria-hidden="true">↗</span>
     </a>
     <div class="visual-caption"><div><h3>{item.title}</h3><p>{item.caption}</p></div>{#if item.source}<a href={item.source} target="_blank" rel="noopener noreferrer" aria-label={item.title+"来源"}>来源 ↗</a>{/if}</div>
    </article>
   {/each}
  </div>
 </section>
{/each}
<dialog bind:this={dialog} class="visual-lightbox" aria-label="视觉档案图片查看器" on:close={reset} on:keydown={keys}>
 {#if current}
  <div class="visual-lightbox-top"><div><strong>{current.title}</strong><span>{currentIndex+1} / {count} · {current.caption}</span></div><button type="button" on:click={close} aria-label="关闭大图">×</button></div>
  {#key current.id}<img class="visual-full" src={current.full} alt={current.title} decoding="async"/>{/key}
  <div class="visual-lightbox-bottom"><button type="button" on:click={()=>step(-1)} aria-label="上一张">← 上一张</button>{#if current.source}<a href={current.source} target="_blank" rel="noopener noreferrer">查看来源 ↗</a>{:else}<span>馆藏图片</span>{/if}<button type="button" on:click={()=>step(1)} aria-label="下一张">下一张 →</button></div>
 {/if}
</dialog>
<style>
 .visual-album{scroll-margin-top:5.5rem;margin-bottom:1.6rem}
 .visual-album header{display:flex;align-items:end;justify-content:space-between;gap:.65rem;margin-bottom:.75rem}
 .visual-album header p{font-size:.67rem;font-weight:800;letter-spacing:.12em;color:var(--accent-ink);margin-bottom:.15rem}
 .visual-album h2{font-size:clamp(1.4rem,2.5vw,2rem);line-height:1.35;font-weight:850}
 .visual-album header span{font-size:.8rem;color:var(--text-75);line-height:1.55}
 .visual-album header b{font-size:.64rem;color:var(--accent-ink);white-space:nowrap;font-weight:750;padding-bottom:.15rem}
 .visual-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem}
 .visual-card{overflow:hidden;border:1px solid color-mix(in oklab,var(--primary) 18%,transparent);border-radius:.8rem;background:var(--card-bg);min-width:0}
 .visual-photo{position:relative;display:block;overflow:hidden;margin:.35rem;border-radius:.52rem;background:color-mix(in oklab,var(--card-bg) 88%,var(--primary));aspect-ratio:16/9}
 .visual-photo img{display:block;width:100%;height:100%;object-fit:contain;transition:transform .25s ease}
 .visual-photo:hover img{transform:scale(1.025)}
 .visual-photo span{position:absolute;right:.35rem;bottom:.35rem;display:grid;place-items:center;width:1.85rem;height:1.85rem;background:#102335cf;color:#fff;border-radius:.4rem}
 .poster .visual-photo{aspect-ratio:3/4;background:#182632}
 .visual-caption{display:flex;justify-content:space-between;align-items:center;gap:.3rem;padding:.35rem .65rem .65rem}
 .visual-caption h3{font-size:.9rem;font-weight:800;line-height:1.4}
 .visual-caption p{font-size:.68rem;color:var(--text-75);line-height:1.45;margin-top:.12rem}
 .visual-caption a{font-size:.67rem;color:var(--accent-ink);white-space:nowrap;font-weight:650}
 .visual-lightbox{margin:auto;border:1px solid #67819d70;border-radius:1rem;background:#101a27;color:#e7f0f8;padding:.85rem;max-width:min(95vw,1100px);max-height:94svh;width:max-content;overflow:auto}
 .visual-lightbox::backdrop{background:#080e16dd}
 .visual-full{display:block;width:auto;max-width:100%;max-height:calc(90svh - 7rem);height:auto;object-fit:contain;margin:.5rem auto;border-radius:.4rem}
 .visual-lightbox-top,.visual-lightbox-bottom{display:flex;justify-content:space-between;align-items:center;gap:.5rem}
 .visual-lightbox-top strong{display:block;font-size:1rem}.visual-lightbox-top span,.visual-lightbox-bottom span{display:block;font-size:.7rem;color:#becfe0}
 .visual-lightbox button,.visual-lightbox-bottom a{display:inline-flex;align-items:center;justify-content:center;background:#d1e7fa12;border:1px solid #cde2ff35;border-radius:.5rem;min-height:44px;padding:.4rem .65rem;font-size:.78rem;color:#eaf1f6}
 .visual-lightbox-top button{font-size:1.5rem;min-width:44px}
 @media(max-width:700px){.visual-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}.visual-grid.poster{grid-template-columns:repeat(3,minmax(0,1fr))}.visual-caption{align-items:start;flex-direction:column;padding:.27rem .45rem .5rem}.visual-caption h3{font-size:.82rem}.visual-caption p{font-size:.63rem}.poster .visual-caption a{font-size:.62rem}.visual-album header b{font-size:.59rem}.visual-photo{margin:.25rem}.visual-lightbox{padding:.5rem}.visual-lightbox-top span{font-size:.62rem}}
 @media(prefers-reduced-motion:reduce){.visual-photo img{transition:none}.visual-photo:hover img{transform:none}}
</style>
