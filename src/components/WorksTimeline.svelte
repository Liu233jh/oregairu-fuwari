<script lang="ts">
 import { onMount,tick } from "svelte";
 import { seasons, volumes, milestones, episodeKeys, volumeKeys } from "../data/works-timeline";
 import { url } from "../utils/url-utils";
 import {subscribeProgress,setWatchProgress,refreshProgress,useLocalProgress,type ProgressState} from "../scripts/progress-sync";
 import novelCovers from "../data/novel-covers.json";
 let syncState:ProgressState;
 let checked=new Set<string>();
 let tab:"anime"|"novel"="anime";
 let mounted=false, ready=false, resetPending=false, storageFailed=false;
 let done=0, total=41, percent=0, nextKey:string|undefined, nextName="", nextAnchor="";

 const keys=(t:"anime"|"novel")=>t==="anime"?episodeKeys:volumeKeys;
 const num=(ids:readonly string[], state:Set<string>)=>ids.filter(k=>state.has(k)).length;
 const seasonKeys=(id:string,count:number)=>Array.from({length:count},(_,i)=>id+"-"+(i+1));
 $: total=keys(tab).length;
 $: done=num(keys(tab),checked);
 $: percent=Math.round(done/total*100);
 $: nextKey=keys(tab).find(k=>!checked.has(k));
 $: { if(!nextKey){nextName=tab==="anime"?"全部看完啦！":"全部读完啦！";nextAnchor="";}else if(nextKey.startsWith("v-")){nextName="第 "+nextKey.slice(2)+" 卷";nextAnchor="novel-books";}else{const season=seasons.find(s=>nextKey===s.ova.id||nextKey?.startsWith(s.id+"-"));nextName=season?(nextKey===season.ova.id?season.ova.title:"第 "+season.id.slice(1)+" 季 · 第 "+nextKey.split("-")[1]+" 话"):"";nextAnchor=season?.id||"";} }
 async function change(ids:readonly string[],active:boolean){storageFailed=!(await setWatchProgress([...ids],active));}
 function toggle(k:string){void change([k],!checked.has(k));}
 function setAll(ids:readonly string[]){void change(ids,!ids.every(k=>checked.has(k)));}
 function reset(){if(!resetPending){resetPending=true;return}void change(keys(tab),false);resetPending=false;}
 function go(){if(!nextAnchor)return;document.getElementById(nextAnchor)?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
 // Warm just the first phone row after idle or clear intent. The remote
 // Local and versioned; warm only likely next assets, not third-party URLs.
 let warmStarted=false;
 let warmImages:HTMLImageElement[]=[];
 let warmTimer:ReturnType<typeof setTimeout>|undefined;
 let idleId:number|undefined;
 function allowWarm(){
  const c=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
  return !document.hidden && !c?.saveData && !/(^|-)2g$|^3g$/.test(c?.effectiveType||"");
 }
 function warmFirstRow(){
  if(warmStarted||tab==="novel"||!allowWarm())return;
  warmStarted=true;
  for(const v of volumes.slice(0,3)){const img=new Image();img.referrerPolicy="no-referrer";img.decoding="async";img.fetchPriority="low";img.src=url(novelCovers[v].cover);warmImages.push(img)}
 }
 function cancelWarmSchedule(){if(warmTimer!==undefined){clearTimeout(warmTimer);warmTimer=undefined}if(idleId!==undefined&&"cancelIdleCallback" in window){window.cancelIdleCallback(idleId);idleId=undefined}}
 function choose(t:"anime"|"novel"){if(t==="novel")cancelWarmSchedule();tab=t;resetPending=false}
 onMount(()=>{
  mounted=true;
  if(new URLSearchParams(location.search).get("view")==="novel"){choose("novel");void tick().then(()=>{const hash=location.hash.slice(1);if(hash==="novel-books"||hash.startsWith("volume-"))document.getElementById(hash)?.scrollIntoView({block:"start"})});}
  const unsubscribe=subscribeProgress(s=>{syncState=s;checked=new Set(s.checked);ready=!s.loading&&!s.busy&&!s.error;});
  warmTimer=setTimeout(()=>{if("requestIdleCallback" in window){idleId=window.requestIdleCallback(warmFirstRow,{timeout:1200})}else warmFirstRow()},450);
  return()=>{unsubscribe();cancelWarmSchedule();warmImages=[];};
 });
</script>

<section class="timeline" aria-labelledby="timeline-title">
 <div class="archive-opening">
  <header class="timeline-head">
   <div class="timeline-copy">
    <p class="kicker"><span>01 /</span> 作品档案 <span class="archive-meta">· OREGAIRU CHRONICLE</span></p>
    <h1 id="timeline-title"><span>从初见，</span><span>直到真物<span class="title-dot">。</span></span></h1>
    <p class="timeline-lead">以发行与播出顺序，沿着《春物》走过的时光。</p>
    <div class="archive-year"><strong>2013</strong><span aria-hidden="true"></span><strong>2023</strong><small>十年动画印记</small></div>
   </div>
   <div class="timeline-film">
    <div class="film-header"><span>THE ANIMATED CHRONICLE</span><span>TV · 01 — 03</span></div>
    <div class="timeline-poster-stack" data-image-cohort>{#each seasons as s,i}<figure style="--season:{s.accent}"><div class="film-frame"><img src={s.art} alt={s.title+" 季度封面"} loading="eager" decoding="async"/></div><figcaption><strong>{s.subtitle}</strong><span>{s.year}</span></figcaption></figure>{/each}</div>
    <div class="film-footer"><span>ORIGINAL SEASON ARTWORK</span><span>38 TV EP. + 3 OVA</span></div>
   </div>
  </header>
  <div class="viewer-desk">
   <div class="view-controls"><p class="kicker">浏览方式 <span> / VIEW</span></p><div class="mode" role="group" aria-label="作品视图"><button disabled={!mounted} class:active={tab==="anime"} aria-pressed={tab==="anime"} on:click={()=>choose("anime")}><strong>动画编年</strong><span>41 话</span></button><button disabled={!mounted} class:active={tab==="novel"} aria-pressed={tab==="novel"} on:click={()=>choose("novel")} on:pointerenter={warmFirstRow} on:focus={warmFirstRow}><strong>原著书架</strong><span>18 卷</span></button></div></div>
   <div class="progress-panel" aria-busy={!ready}>
    <div class="progress-main"><div class="progress-heading"><h3>{tab==="anime"?"我的追番进度":"我的原著进度"}</h3><strong>{done}<span> / {total} {tab==="anime"?"话":"卷"}</span></strong><span class="progress-percent">{ready?percent:0}%</span></div><div class="track" role="progressbar" aria-valuenow={done} aria-valuemin="0" aria-valuemax={total} aria-label="完成进度"><span style="width:{percent}%"></span></div><p class="next">下一站：<strong>{nextName}</strong> <span>· {syncState?.enabled?"已开启账号同步":"仅保存在当前浏览器"} <a href={url("/me/progress/")}>同步设置 ↗</a></span></p></div>
    <div class="progress-actions">{#if nextAnchor}<button disabled={!mounted} class="continue" on:click={go}>继续{tab==="anime"?"追番":"阅读"} ↓</button>{/if}<button disabled={!ready} class="reset" on:click={reset}>{resetPending?"确认清空":"重置进度"}</button>{#if resetPending}<button disabled={!ready} class="reset" on:click={()=>resetPending=false}>取消</button>{/if}</div>
   </div>
  </div>
 </div>
 {#if syncState?.loading}<p class="warning" role="status">正在确认同步状态… <button on:click={useLocalProgress}>先用本机记录</button></p>{/if}
 {#if storageFailed||syncState?.error}<p class="warning">{syncState?.error||"未能保存进度。"} <button on:click={()=>{storageFailed=false;void refreshProgress()}}>重试</button> <button on:click={()=>{storageFailed=false;useLocalProgress()}}>仅使用本机</button></p>{/if}
 {#if tab==="anime"}
  <div class="timeline-caption"><span>RELEASE ORDER / 2013 — 2023</span><span>三季 · 三部 OVA · 41 话</span></div>
  <div class="rail">
  {#each seasons as s}
    <article class="season" id={s.id} style="--season:{s.accent}">
     <aside class="year"><span class="year-dot"></span><strong>{s.year}</strong><small>{s.date.slice(5)}</small></aside>
     <div class="chapter">
      <div class="season-content">
       <div class="poster"><img src={s.art} alt={s.title+" 季度封面"} loading="lazy"/><span>{s.phase}</span></div>
       <div class="season-info"><p class="season-kicker">{s.subtitle} <span>{s.date} · {s.episodes} 话</span></p><h3>{s.title}</h3><p class="season-desc">{s.desc}</p>
        <div class="season-stat"><strong>{num(seasonKeys(s.id,s.episodes),checked)}/{s.episodes} 已看</strong><button disabled={!ready} on:click={()=>setAll(seasonKeys(s.id,s.episodes))}>{num(seasonKeys(s.id,s.episodes),checked)===s.episodes?"取消全选":"标记整季"}</button></div>
        <div class="episodes" role="group" aria-label={s.subtitle+"逐集进度"}>{#each seasonKeys(s.id,s.episodes) as k,i}<button disabled={!ready} class:watched={checked.has(k)} aria-pressed={checked.has(k)} aria-label={"第 "+(i+1)+" 话 · "+(checked.has(k)?"已观看":"未观看")} title={"第 "+(i+1)+" 话"} on:click={()=>toggle(k)}>{checked.has(k)?"✓":String(i+1).padStart(2,"0")}</button>{/each}</div>
        <div class="season-links"><a class="watch" href={s.watch} target="_blank" rel="noopener noreferrer">▶ B 站番剧 ↗</a><a href={url("/posts/"+s.guide+"/")}>剧情导读 ↗</a><a href={s.source} target="_blank" rel="noopener noreferrer">播出资料 ↗</a></div>
       </div>
      </div>
      <div class="ova"><span class="ova-thumb"><img src={s.ova.art} alt={s.ova.artLabel} loading="lazy"/></span><div><p class="ova-caption">EXTRA EPISODE · {s.ova.date}</p><h4>{s.ova.title} <span>1 话</span></h4><a class="ova-source" href={s.ova.source} target="_blank" rel="noopener noreferrer">{s.ova.artLabel} ↗</a></div><div class="ova-actions">{#if s.ova.watch}<a href={s.ova.watch} target="_blank" rel="noopener noreferrer">B 站 ↗</a>{:else}<a href={s.ova.source} target="_blank" rel="noopener noreferrer">发行资料 ↗</a>{/if}<button disabled={!ready} class:watched={checked.has(s.ova.id)} aria-pressed={checked.has(s.ova.id)} aria-label={s.ova.title+" · "+(checked.has(s.ova.id)?"已观看":"未观看")} on:click={()=>toggle(s.ova.id)}>{checked.has(s.ova.id)?"✓ 已看":"标记已看"}</button></div></div>
     </div>
    </article>
  {/each}
  </div>
  <p class="source-note">日本播出／发行顺序；第 1 季的 13 话含 TV 番外。B 站播放受地区及会员权限影响；第三季 OVA 未核实 B 站正版入口，列发行资料。三季封面由站长提供；OVA 采用对应发行方官方剧照或发行图，保留原有版权标识。</p>
 {:else}
  <div class="timeline-caption"><span>NOVEL CHRONICLE / 2011 — 2026</span><span>14 正卷 · 4 短篇／番外卷</span></div>
  <article id="novel-books" class="bookshelf">
   <div class="shelf-head"><div><p class="kicker">MAIN SERIES / GAGAGA BUNKO</p><h3>原著卷册收藏架</h3><p>日本原版 18 卷 · 点击封面标记已读，正卷与番外独立记录。</p></div><button disabled={!ready} on:click={()=>setAll(volumeKeys)}>{done===total?"取消全选":"标记全部"}</button></div>
   <div class="books">
    {#each volumes as v,i}
     <div class="book-slot" id={"volume-"+v}>
      <button disabled={!ready} class:read={checked.has("v-"+v)} class:extra={v.includes(".5")} style="--book-offset:{i%4}" aria-pressed={checked.has("v-"+v)} aria-label={"第 "+v+" 卷 · "+(checked.has("v-"+v)?"已读":"未读")} on:click={()=>toggle("v-"+v)}>
       <span class="cover-frame">
        <span class="cover-placeholder" aria-hidden="true"><small>{v.includes(".5")?"EXTRA":"NOVEL"}</small><strong>{v}</strong><small>GAGAGA BUNKO</small></span>
        <img src={url(novelCovers[v].cover)} width={novelCovers[v].width} height={novelCovers[v].height} alt={"《春物》第 "+v+" 卷日文版封面"} loading={i<6?"eager":"lazy"} fetchpriority={i<3?"high":i<6?"auto":"low"} decoding="async" referrerpolicy="no-referrer" on:error={e=>e.currentTarget.classList.add("cover-unavailable")} on:load={e=>{const img=e.currentTarget;if(img.naturalWidth>=10)img.classList.add("cover-ready");else img.classList.add("cover-unavailable")}} />
        {#if checked.has("v-"+v)}<span class="book-check" aria-hidden="true">✓</span>{/if}
       </span>
       <span class="book-meta"><strong>第 {v} 卷</strong><span class="book-state">{checked.has("v-"+v)?"✓ 已读":v.includes(".5")?"番外 · 未读":"未读"}</span></span>
      </button>
      <a class="book-publisher" href={novelCovers[v].publisher} target="_blank" rel="noopener noreferrer" aria-label={"第 "+v+" 卷 · 小学馆官方书目"}>官方书目 ↗</a>
     </div>
    {/each}
   </div>
   <div class="shelf-sources"><a href="https://e-comi.shogakukan.co.jp/books/09D180850000d0000000?page=2" target="_blank" rel="noopener noreferrer">小学馆原著卷册目录 ↗</a><span>日文版 ISBN 对应书影 · <a href="https://openlibrary.org/dev/docs/api/covers" target="_blank" rel="noopener noreferrer">Open Library</a> 版本对应书影，本站使用低分辨率 WebP 缩略图供书目识别，非授权声明。渡航 著 · ぽんかん⑧ 绘 · 小学馆 GAGAGA 文库；版权归权利人所有。</span></div>
  </article>
  <div class="novel-rail">{#each milestones as m}<article class="novel-node"><p>{m.year} <small>{m.date}</small></p><div><h3>{m.title}</h3><span>{m.desc}</span></div><a href={m.source} target="_blank" rel="noopener noreferrer">出版资料 ↗</a></article>{/each}</div>
 {/if}
</section>
<style>
 button:disabled{cursor:wait;opacity:.78}
 .book-slot{scroll-margin-top:6rem}
 .timeline{--ink:#367cb5;--edge:color-mix(in oklab,var(--primary) 18%,var(--line-divider));margin:.65rem 0 1.8rem;min-width:0}
 :global(.dark) .timeline{--ink:#a2cffa}
 .archive-opening{border:1px solid var(--edge);border-radius:1.15rem;overflow:hidden;background:var(--card-bg)}
 .timeline-head{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);align-items:stretch;gap:clamp(1rem,2.6vw,2.5rem);padding:clamp(1rem,2.3vw,2rem);background:linear-gradient(120deg,color-mix(in oklab,#8dbfea 20%,var(--card-bg)),var(--card-bg) 70%)}
 .timeline-copy{min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding-block:.4rem}
 .timeline-copy h1{font-weight:850;font-size:clamp(2.05rem,4.25vw,3.65rem);letter-spacing:-.045em;line-height:1.12;margin:.65rem 0 .72rem}
 .timeline-copy h1>span{display:block;white-space:nowrap}.title-dot{color:var(--ink)}
 .timeline-lead{font-size:clamp(.8rem,1.3vw,1rem);color:var(--text-75);max-width:24rem;line-height:1.7}
 .kicker{font-size:.65rem;font-weight:800;letter-spacing:.13em;color:var(--ink)}
 .archive-meta{letter-spacing:.06em}
 .archive-year{display:flex;align-items:center;gap:.55rem;color:var(--ink);margin-top:1.35rem;flex-wrap:wrap}
 .archive-year strong{font-size:clamp(.9rem,1.5vw,1.25rem);letter-spacing:-.04em}
 .archive-year>span{display:block;width:1.8rem;height:1px;background:currentColor;position:relative}
 .archive-year>span::before,.archive-year>span::after{content:"";position:absolute;top:-1px;background:currentColor;width:3px;height:3px;border-radius:50%}
 .archive-year>span::after{right:0}.archive-year small{font-size:.65rem;color:var(--text-75);font-weight:650}
 .timeline-film{display:flex;flex-direction:column;min-width:0;padding:.6rem .65rem .45rem;border-radius:.75rem;background:color-mix(in oklab,#172c44 94%,var(--card-bg));color:#fff;box-shadow:0 8px 20px #10203318}
 .film-header,.film-footer{display:flex;justify-content:space-between;align-items:center;font-size:clamp(.46rem,.63vw,.64rem);letter-spacing:.09em;color:#bacada;font-weight:700;gap:.4rem;padding:.25rem .15rem}
 .film-header{padding-bottom:.65rem}.film-footer{padding-top:.45rem}
 .timeline-poster-stack{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.55rem;position:relative}
 .timeline-poster-stack::before,.timeline-poster-stack::after{content:"";height:3px;position:absolute;left:0;right:0;background:repeating-linear-gradient(90deg,#9cb6ca86 0 8px,transparent 8px 17px);pointer-events:none}
 .timeline-poster-stack::before{top:-.35rem}.timeline-poster-stack::after{bottom:0}
 .timeline-poster-stack figure{min-width:0;margin:0;padding-bottom:.45rem}
 .film-frame{overflow:hidden;aspect-ratio:362/482;display:grid;place-items:center;border-radius:.28rem;background:#0e1b2a;border:1px solid color-mix(in srgb,var(--season) 75%,transparent)}
 .film-frame img{display:block;width:100%;height:100%;object-fit:contain}
 .timeline-poster-stack figcaption{display:flex;align-items:baseline;justify-content:space-between;gap:.25rem;padding:.42rem .12rem .2rem;white-space:nowrap;line-height:1.2}
 .timeline-poster-stack figcaption strong{color:#f3f5f8;font-size:clamp(.65rem,1.05vw,.83rem);font-weight:800}.timeline-poster-stack figcaption span{color:color-mix(in srgb,var(--season) 68%,white);font-size:clamp(.55rem,.85vw,.7rem)}
 .viewer-desk{display:grid;grid-template-columns:minmax(12rem,2fr) minmax(0,3fr);border-top:1px solid var(--edge);align-items:center;gap:clamp(.85rem,1.9vw,1.6rem);padding:1rem clamp(1rem,2.3vw,2rem);background:color-mix(in oklab,var(--primary) 3%,var(--card-bg))}
 .view-controls{min-width:0;padding-right:clamp(.65rem,2vw,1.6rem);border-right:1px solid var(--edge)}
 .view-controls .kicker{letter-spacing:.1em;margin-bottom:.45rem}.view-controls .kicker span{opacity:.72}
 .mode{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem;padding:.25rem;border:1px solid var(--edge);border-radius:.65rem;background:var(--card-bg)}
 .mode button{display:flex;align-items:baseline;justify-content:center;gap:.36rem;padding:.6rem .3rem;border-radius:.42rem;font-size:.82rem;white-space:nowrap;color:var(--ink);line-height:1.2;transition:background .15s,color .15s}
 .mode button span{font-size:.63rem;opacity:.85}.mode button.active{background:var(--ink);color:var(--card-bg);box-shadow:0 2px 6px #17284017}
 .progress-panel{min-width:0;display:flex;align-items:center;gap:.75rem}
 .progress-main{min-width:0;flex:1}
 .progress-heading{display:flex;align-items:baseline;flex-wrap:wrap;gap:.4rem;font-size:.8rem;color:var(--ink)}
 .progress-heading h3{font-size:.82rem;font-weight:800;color:var(--text-90)}
 .progress-heading>strong{font-size:1rem;line-height:1.1}.progress-heading strong span{font-size:.7rem;font-weight:600;opacity:.8}.progress-percent{margin-left:auto;font-size:.72rem;font-weight:800}
 .track{height:.33rem;background:color-mix(in oklab,var(--primary) 14%,var(--card-bg));border-radius:10rem;overflow:hidden;margin:.44rem 0}.track span{display:block;height:100%;background:var(--ink);border-radius:inherit;transition:width .25s}
 .next{font-size:.7rem;line-height:1.5}.next strong{color:var(--ink)}.next span{color:var(--text-75)}
 .progress-actions{flex:none;display:flex;flex-direction:column;gap:.3rem;align-items:stretch}.progress-actions button,.season-stat button,.shelf-head button{font-size:.73rem;font-weight:700;border:1px solid var(--edge);border-radius:.48rem;padding:.45rem .65rem;color:var(--ink)}.progress-actions .continue{background:var(--ink);color:var(--card-bg);border-color:transparent}.reset{opacity:.8}
 .warning,.source-note{font-size:.72rem;color:var(--ink);line-height:1.65;margin:.75rem 0}
 .timeline-caption{display:flex;justify-content:space-between;align-items:center;gap:.8rem;color:var(--ink);font-size:.68rem;font-weight:800;letter-spacing:.08em;margin:1.2rem 0 .8rem}
 .rail{display:grid;gap:.9rem}
 .season{display:grid;grid-template-columns:5.7rem minmax(0,1fr);position:relative;scroll-margin-top:6rem}
 .year{position:relative;display:flex;flex-direction:column;align-items:flex-start;padding:.75rem .2rem .8rem 1.25rem;color:var(--season);isolation:isolate}
 .year::before{content:"";position:absolute;top:0;bottom:-.9rem;left:.28rem;width:1px;background:color-mix(in srgb,var(--season) 65%,var(--line-divider))}
 .season:last-child .year::before{bottom:.5rem}
 .year-dot{position:absolute;left:0;top:1.22rem;width:.62rem;height:.62rem;border-radius:50%;border:2px solid var(--card-bg);box-shadow:0 0 0 1px var(--season);background:var(--season)}
 .year strong{font-size:1.55rem;letter-spacing:-.06em;font-weight:850}.year small{font-size:.68rem;font-weight:750}
 .chapter{min-width:0;background:var(--card-bg);border:1px solid color-mix(in srgb,var(--season) 35%,var(--edge));border-radius:1rem;overflow:hidden}
 .season-content{display:grid;grid-template-columns:clamp(118px,16vw,185px) minmax(0,1fr);gap:1.2rem;padding:1.05rem;background:linear-gradient(120deg,color-mix(in oklab,var(--season) 13%,var(--card-bg)),var(--card-bg) 60%)}
 .poster{position:relative;min-width:0;overflow:hidden;border-radius:.6rem;aspect-ratio:362/482;background:var(--season)}
 .poster img{display:block;width:100%;height:100%;object-fit:contain}.poster span{position:absolute;bottom:0;inset-inline:0;background:linear-gradient(transparent,#17263cdc);padding:1rem .45rem .45rem;color:white;font-size:.58rem;font-weight:800;letter-spacing:.06em}
 .season-info{min-width:0;display:flex;flex-direction:column;justify-content:center}
 .season-kicker{font-size:.75rem;font-weight:800;color:color-mix(in srgb,var(--season) 80%,var(--text-90));margin:.1rem 0 .25rem}
 .season-kicker span{font-size:.68rem;font-weight:600;opacity:.78;margin-left:.35rem}
 .season-info h3{font-size:clamp(1rem,2vw,1.55rem);font-weight:850;line-height:1.3;letter-spacing:-.02em}.season-desc{font-size:.79rem;opacity:.8;margin:.45rem 0 .55rem;line-height:1.55}
 .season-stat{display:flex;align-items:center;justify-content:space-between;gap:.4rem;margin:.12rem 0 .5rem}.season-stat strong{font-size:.76rem;color:var(--ink)}.season-stat button{color:var(--ink);padding:.28rem .5rem}
 .episodes{display:grid;grid-template-columns:repeat(auto-fit,minmax(2.05rem,1fr));gap:.3rem;max-width:31rem}
 .episodes button,.ova-actions button{border:1px solid color-mix(in srgb,var(--season) 35%,var(--line-divider));background:var(--card-bg);border-radius:.42rem;min-height:2.05rem;font-size:.72rem;font-weight:700;color:var(--ink);transition:background .15s}
 .episodes button:hover,.ova-actions button:hover{border-color:var(--season)}
 .episodes button.watched,.ova-actions button.watched{background:color-mix(in oklab,var(--season) 40%,var(--card-bg));border-color:var(--season);font-weight:850;color:var(--text-90)}
 .season-links{display:flex;align-items:center;gap:.45rem .85rem;flex-wrap:wrap;color:var(--ink);font-weight:750;font-size:.72rem;margin:.75rem 0 .05rem}.season-links .watch{padding:.4rem .65rem;background:color-mix(in oklab,var(--season) 20%,var(--card-bg));border:1px solid color-mix(in srgb,var(--season) 45%,var(--edge));border-radius:.45rem}
 .ova{position:relative;display:flex;align-items:center;gap:.75rem;padding:.7rem 1.1rem;border-top:1px solid var(--edge);background:color-mix(in oklab,var(--season) 5%,var(--card-bg))}
 .ova-thumb{display:grid;place-items:center;flex:none;width:6.3rem;height:3.65rem;border-radius:.42rem;overflow:hidden;background:color-mix(in oklab,var(--season) 16%,var(--card-bg));border:1px solid var(--edge)}.ova-thumb img{max-width:100%;width:100%;height:100%;object-fit:contain}.ova-source{font-size:.62rem;color:var(--ink);font-weight:650;display:block;margin-top:.15rem}.ova-caption{font-size:.6rem;letter-spacing:.07em;font-weight:750;color:var(--ink)}.ova h4{font-size:.86rem;font-weight:800}.ova h4 span{font-weight:500;font-size:.69rem;opacity:.75;margin-left:.3rem}.ova-actions{margin-left:auto;display:flex;align-items:center;gap:.65rem;font-size:.72rem;font-weight:700;color:var(--ink)}.ova-actions button{padding:.25rem .55rem;white-space:nowrap}
 .bookshelf{scroll-margin-top:6rem;padding:1.2rem;border-radius:.95rem;border:1px solid var(--edge);background:var(--card-bg)}
 .shelf-head{display:flex;align-items:center;justify-content:space-between;gap:.7rem}.shelf-head h3{font-size:1.3rem;font-weight:850;margin:.3rem 0}.shelf-head p:last-child{font-size:.77rem;opacity:.75}
 .books{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1rem .72rem;margin:1.05rem 0 1rem}
 .book-slot{display:flex;flex-direction:column;min-width:0;gap:.3rem}
 .books button{min-width:0;text-align:left;display:flex;flex-direction:column;position:relative;padding:.35rem;border:1px solid var(--edge);border-radius:.5rem;background:var(--card-bg);color:var(--ink);box-shadow:0 3px 10px #1020330b;transition:transform .18s,border-color .18s,box-shadow .18s}
 .books button:hover{transform:translateY(-2px);border-color:var(--ink);box-shadow:0 7px 16px #1020331c}
 .books button.extra{border-color:color-mix(in oklab,#ce9a4c 60%,var(--edge))}
 .books button.read{border-color:var(--ink);box-shadow:0 0 0 1px var(--ink)}
 .cover-frame{aspect-ratio:2/3;width:100%;position:relative;display:grid;place-items:center;overflow:hidden;border-radius:.22rem .36rem .36rem .22rem;background:color-mix(in oklab,var(--ink) 9%,var(--card-bg));isolation:isolate}
 .cover-placeholder{position:absolute;inset:0;display:flex;flex-direction:column;gap:.35rem;align-items:center;justify-content:center;background:linear-gradient(155deg,color-mix(in oklab,var(--ink) calc(14% + var(--book-offset)*4%),var(--card-bg)),var(--card-bg));border-left:4px solid color-mix(in oklab,var(--ink) 55%,var(--card-bg));color:var(--ink)}
 .cover-placeholder small{font-size:clamp(.38rem,.7vw,.58rem);font-weight:800;letter-spacing:.07em}
 .cover-placeholder strong{font-size:clamp(1.2rem,3vw,2rem);font-weight:850}
 .extra .cover-placeholder{border-left-color:#ce9a4c}
 .cover-frame img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain;background:var(--card-bg);opacity:0;transition:opacity .18s ease}
 .cover-frame img:global(.cover-ready){opacity:1}
 .cover-frame img:global(.cover-unavailable){display:none}
 @media(prefers-reduced-motion:reduce){.cover-frame img{transition:none}}
 .book-check{position:absolute;right:.25rem;top:.25rem;display:grid;place-items:center;color:#fff;background:#286da4;border:1px solid #fff;border-radius:50%;width:1.5rem;height:1.5rem;font-size:.8rem;font-weight:850;box-shadow:0 1px 5px #0004}
 .book-meta{display:flex;align-items:center;justify-content:space-between;gap:.18rem;padding:.48rem .2rem .28rem;line-height:1.2;flex-wrap:wrap}
 .book-meta strong{font-size:clamp(.7rem,1.1vw,.91rem);font-weight:800;color:var(--text-90)}
 .book-state{font-size:.62rem;font-weight:650;white-space:nowrap;color:var(--ink)}
 .book-publisher{align-self:flex-start;font-size:.61rem;color:var(--ink);font-weight:650;padding:0 .24rem}
 .shelf-sources{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.48rem;color:var(--text-75);font-size:.67rem;line-height:1.55}
 .shelf-sources>a,.shelf-sources span>a{font-weight:750;color:var(--ink)}
 @media(min-width:1250px){.books{grid-template-columns:repeat(9,minmax(0,1fr))}}
 @media(max-width:850px){.books{grid-template-columns:repeat(4,minmax(0,1fr))}}
 @media(max-width:640px){.bookshelf{padding:.8rem}.books{grid-template-columns:repeat(3,minmax(0,1fr));gap:.62rem .4rem}.books button{padding:.23rem}.book-meta{padding:.35rem .12rem .18rem;gap:.16rem}.book-state,.book-publisher{font-size:.58rem}.shelf-head h3{font-size:1.14rem}.shelf-head p:last-child{font-size:.7rem}.book-check{width:1.25rem;height:1.25rem;font-size:.64rem}}
 @media(prefers-reduced-motion:reduce){.books button{transition:none}}
 .novel-rail{display:grid;gap:.55rem;margin-top:.8rem}.novel-node{display:grid;grid-template-columns:5rem 1fr auto;gap:.9rem;align-items:center;padding:.8rem 1rem;border-left:3px solid var(--ink);background:var(--card-bg);border-radius:.5rem}.novel-node>p{font-size:1rem;font-weight:800;color:var(--ink)}.novel-node>p small{font-size:.65rem;display:block}.novel-node h3{font-size:1rem;font-weight:800}.novel-node span{font-size:.75rem;opacity:.75}.novel-node a{font-size:.74rem;color:var(--ink);font-weight:700}
 a:hover{text-decoration:underline;text-underline-offset:.2rem}button:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
 @media(max-width:800px){.viewer-desk{grid-template-columns:minmax(0,1fr);gap:.75rem}.view-controls{border-right:none;padding-right:0}.view-controls .kicker{margin-bottom:.3rem}.progress-panel{padding-top:.65rem;border-top:1px solid var(--edge)}}
 @media(max-width:640px){.timeline-head{padding:.9rem;gap:.9rem;grid-template-columns:minmax(0,1fr)}.timeline-copy{padding-block:.15rem}.timeline-copy h1{font-size:clamp(1.95rem,7.6vw,2.45rem);line-height:1.12;margin:.35rem 0 .45rem}.timeline-copy h1>span{display:inline}.timeline-copy h1>span:last-child{display:inline-block}.timeline-lead{font-size:.78rem}.archive-year{margin-top:.65rem;gap:.45rem}.archive-year small{font-size:.6rem}.timeline-film{padding:.42rem .42rem .38rem}.timeline-poster-stack{gap:.35rem}.timeline-poster-stack figcaption{flex-wrap:wrap;gap:.15rem;padding:.4rem .08rem .17rem}.film-header,.film-footer{font-size:.48rem}.film-header{padding-bottom:.5rem}.viewer-desk{padding:.8rem .9rem}.mode button{padding:.53rem .35rem}.progress-panel{gap:.5rem}.progress-main{min-width:0}.progress-actions button{padding:.35rem .45rem;font-size:.66rem}.progress-heading{gap:.28rem}.progress-heading h3{font-size:.76rem}.next{font-size:.65rem}.next span{display:block}.season{grid-template-columns:1fr}.year{flex-direction:row;align-items:baseline;gap:.5rem;padding:.2rem 0 .3rem 1.1rem;margin-left:.25rem}.year-dot{top:.7rem}.year::before{display:none}.year strong{font-size:1.25rem}.season-content{padding:.65rem;gap:.7rem;grid-template-columns:84px minmax(0,1fr)}.poster span{font-size:.42rem;padding:.6rem .2rem .25rem}.season-kicker span{display:block;margin:0}.season-desc{font-size:.73rem}.episodes{grid-column:1/-1;grid-template-columns:repeat(auto-fit,minmax(1.8rem,1fr));gap:.22rem}.episodes button{min-height:1.85rem}.season-links{gap:.35rem .6rem}.ova{padding:.5rem .65rem;gap:.4rem}.ova-thumb{width:3.5rem;height:2.65rem}.ova-caption{font-size:.5rem}.ova h4{font-size:.75rem}.ova-source{font-size:.55rem}.ova-actions{gap:.35rem}.ova-actions button{padding:.2rem .35rem;font-size:.68rem}.novel-node{grid-template-columns:3.8rem 1fr;gap:.4rem .6rem;padding:.6rem .75rem}.novel-node a{grid-column:2}.timeline-caption{font-size:.6rem}.source-note{font-size:.68rem}}
 @media(prefers-reduced-motion:reduce){.track span,.episodes button,.mode button{transition:none}}
</style>
