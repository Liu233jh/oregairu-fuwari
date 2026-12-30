<script lang="ts">
 import {onMount} from "svelte";
 import {url} from "../utils/url-utils";
 import {CLUB_DATES,clubCalendar,millisecondsUntilClubMidnight,type ClubOccurrence} from "../scripts/club-calendar";
 let calendar:ReturnType<typeof clubCalendar>|null=null;
 let timer:ReturnType<typeof setTimeout>|undefined;
 function refresh(){
  const now=new Date();
  calendar=clubCalendar(now);
  clearTimeout(timer);timer=setTimeout(refresh,millisecondsUntilClubMidnight(now)+80);
 }
 const dateLabel=(entry:ClubOccurrence)=>`${entry.date.year} 年 ${entry.date.month} 月 ${entry.date.day} 日`;
 const countdown=(entry:ClubOccurrence)=>entry.days===1?"明天":`还有 ${entry.days} 天`;
 const quoteHref=(character?:string)=>url(character?`/quotes/?char=${character}`:"/quotes/");
 onMount(()=>{
  // SSR intentionally renders a neutral calendar; a static build must not
  // freeze the current day. Mount, midnight, and returning from background
  // all use the user's clock converted to the documented calendar timezone.
  refresh();
  const visible=()=>{if(!document.hidden)refresh()};
  document.addEventListener("visibilitychange",visible);
  window.addEventListener("pageshow",refresh);
  return()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",visible);window.removeEventListener("pageshow",refresh)};
 });
</script>

<section class="club-calendar" id="club-calendar" aria-labelledby="club-calendar-title">
 <header class="calendar-head">
  <div class="calendar-title">
   <span class="calendar-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M7 3v4m10-4v4M3 10h18m-14 4h3m4 0h3m-10 4h3"/></svg></span>
   <div><p class="calendar-kicker">CLUBROOM / CALENDAR</p><h2 id="club-calendar-title">部室小日历</h2></div>
  </div>
  <p class="timezone">北京时间 · UTC+08:00{#if calendar}<span> · <time datetime={calendar.iso}>{calendar.date.month}月{calendar.date.day}日</time></span>{/if}</p>
 </header>

 {#if calendar?.today.length}
  <div class="today-cards" aria-label="今天的纪念日">
   {#each calendar.today as item (item.event.id)}
    <article class="celebrate" data-event={item.event.id}>
     <div class="celebrate-art">
      {#if item.event.avatar}
       <img src={url(item.event.avatar)} width="192" height="192" alt="" loading="lazy" decoding="async"/>
       <span class="card-stamp" aria-hidden="true">BIRTHDAY</span>
      {:else}
       <div class="anniversary-stamp" aria-hidden="true"><strong>{item.anniversary}</strong><span>ANNIVERSARY</span></div>
      {/if}
     </div>
     <div class="celebrate-copy">
      <p class="celebrate-kicker">{item.event.kind==="birthday"?"部室祝福 · 非官方贺卡":"作品纪念 · 部室记事"}</p>
      <h3>{item.event.kind==="birthday"?item.event.title.replace("生日","，生日快乐！"):`${item.event.title.replace("纪念日","")} ${item.anniversary} 周年`}</h3>
      <p>{item.event.description}</p>
      <a class="source" href={item.event.source} target="_blank" rel="noopener noreferrer">{item.event.sourceLabel} ↗</a>
     </div>
     <div class="celebrate-actions">
      {#if item.event.character}<a class="calendar-cta" href={quoteHref(item.event.character)}>阅读角色精选语录 <span aria-hidden="true">↗</span></a>
      {:else}<a class="calendar-cta" href={url("/works/")}>回顾作品档案 <span aria-hidden="true">↗</span></a><a class="secondary-link" href={quoteHref()}>浏览精选语录 ↗</a>{/if}
     </div>
    </article>
   {/each}
  </div>
 {/if}

 <div class="calendar-summary">
  {#if calendar}
   <div class="next-date">
    <div class="date-stamp" aria-hidden="true"><span>{String(calendar.nextBirthday.date.month).padStart(2,"0")}月</span><strong>{String(calendar.nextBirthday.date.day).padStart(2,"0")}</strong></div>
    <div class="next-copy"><p>下一位过生日 · <span>{countdown(calendar.nextBirthday)}</span></p><strong>{calendar.nextBirthday.event.title}</strong><time datetime={calendar.nextBirthday.iso}>{dateLabel(calendar.nextBirthday)}</time></div>
   </div>
   {#if calendar.nextEvent.event.id!==calendar.nextBirthday.event.id}
    <div class="next-event"><p>最近的作品纪念日 · {countdown(calendar.nextEvent)}</p><strong>{calendar.nextEvent.event.title}</strong><time datetime={calendar.nextEvent.iso}>{dateLabel(calendar.nextEvent)}</time></div>
   {/if}
  {:else}
   <p class="calendar-muted">往后每一年的生日与纪念日，按北京时间自动更新。</p>
  {/if}
  <details class="calendar-details">
   <summary><span>全年日期与出处</span><small>{CLUB_DATES.length} 个已核实日期</small><span class="detail-chevron" aria-hidden="true">⌄</span></summary>
   <ul>
    {#each CLUB_DATES as event (event.id)}
     <li class:today={calendar?.today.some(item=>item.event.id===event.id)}>
      <span class="annual-date">{String(event.month).padStart(2,"0")}.{String(event.day).padStart(2,"0")}</span>
      <div><strong>{event.title}</strong>{#if event.since}<small>{event.since} 年 · {event.id==="anime"?"官方周年日期":"首次出版"}</small>{/if}</div>
      <a class="source" href={event.source} target="_blank" rel="noopener noreferrer" aria-label={event.title+" · "+event.sourceLabel}>{event.sourceLabel} ↗</a>
     </li>
    {/each}
   </ul>
   <p class="calendar-foot">仅收录官方公开日期，以 TBS 及小学馆资料为准；展馆贺卡为非官方同人表达。</p>
  </details>
 </div>
</section>

<style>
 .club-calendar{--cal-ink:var(--accent-ink);--cal-line:color-mix(in oklab,var(--primary) 16%,var(--line-divider));border:1px solid var(--cal-line);border-radius:.8rem;background:var(--card-bg);padding:clamp(.75rem,2vw,1.1rem);margin:1.15rem 0 0;min-width:0;scroll-margin-top:6rem}
 .calendar-head,.calendar-title{display:flex;align-items:center;justify-content:space-between;gap:.65rem;min-width:0}
 .calendar-title{justify-content:flex-start}
 .calendar-icon{display:grid;place-items:center;width:2.15rem;height:2.15rem;flex:none;color:var(--cal-ink);border:1px solid var(--cal-line);border-radius:.55rem;background:color-mix(in oklab,var(--primary) 7%,var(--card-bg))}
 .calendar-icon svg{width:1.24rem;height:1.24rem}
 .calendar-kicker{font-size:.57rem;font-weight:800;letter-spacing:.12em;color:var(--cal-ink);line-height:1.3;margin:0 0 .18rem}
 .calendar-title h2{font-size:1.15rem;font-weight:850;line-height:1.2;color:var(--text-90)}
 .timezone{font-size:.68rem;line-height:1.5;color:var(--text-75);text-align:right;white-space:nowrap}
 .calendar-summary{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:.65rem .9rem;margin-top:.7rem}
 .calendar-summary:not(:has(.next-event)){grid-template-columns:1fr}
 .next-date,.next-event{display:flex;align-items:center;gap:.65rem;min-width:0}
 .date-stamp{display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--btn-regular-bg);color:var(--cal-ink);border:1px solid var(--cal-line);width:2.65rem;height:3.2rem;border-radius:.38rem;flex:none}
 .date-stamp span{font-size:.62rem;font-weight:750;line-height:1.15}
 .date-stamp strong{font-size:1.5rem;font-weight:850;line-height:1.1;font-variant-numeric:tabular-nums}
 .next-copy,.next-event{min-width:0}
 .next-copy p,.next-event p{font-size:.66rem;color:var(--text-75);line-height:1.35}
 .next-copy p span{font-weight:750;color:var(--cal-ink)}
 .next-copy strong,.next-event strong{display:block;font-size:.92rem;font-weight:800;line-height:1.35;overflow-wrap:anywhere;margin:.15rem 0;color:var(--text-90)}
 .next-copy time,.next-event time{display:block;color:var(--text-75);font-size:.69rem;line-height:1.35}
 .next-event{flex-direction:column;justify-content:center;align-items:flex-start;gap:.1rem;border-left:1px solid var(--cal-line);padding-left:.8rem}
 .calendar-muted{grid-column:1/-1;color:var(--text-75);font-size:.75rem;padding:.45rem 0}
 .calendar-details{grid-column:1/-1;border-top:1px solid var(--cal-line);min-width:0}
 .calendar-details summary{display:flex;align-items:center;gap:.65rem;cursor:pointer;list-style:none;min-height:44px;font-size:.79rem;font-weight:700;color:var(--cal-ink)}
 .calendar-details summary::-webkit-details-marker{display:none}
 .calendar-details summary small{font-size:.67rem;color:var(--text-75);font-weight:500}
 .detail-chevron{margin-left:auto;transform:rotate(0deg);font-size:1rem;line-height:1}
 .calendar-details[open] .detail-chevron{transform:rotate(180deg)}
 .calendar-details ul{list-style:none;padding:0;margin:0}
 .calendar-details li{display:grid;grid-template-columns:3.15rem minmax(0,1fr) auto;gap:.6rem;align-items:center;min-height:40px;padding:.35rem .45rem;border-bottom:1px solid var(--cal-line);min-width:0}
 .calendar-details li.today{background:var(--btn-regular-bg);border-radius:.4rem}
 .annual-date{font-size:.75rem;font-weight:750;color:var(--cal-ink);font-variant-numeric:tabular-nums}
 .calendar-details li strong{display:block;font-size:.8rem;color:var(--text-90);line-height:1.4}
 .calendar-details li small{display:block;font-size:.66rem;color:var(--text-75);margin-top:.12rem}
 .source,.secondary-link{font-size:.7rem;color:var(--cal-ink);line-height:1.5;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
 .calendar-foot{font-size:.68rem;color:var(--text-75);line-height:1.5;margin:.6rem 0 .15rem}
 .today-cards{display:grid;gap:.5rem}
 .celebrate{--celebrate-ink:var(--cal-ink);display:grid;grid-template-columns:5rem minmax(0,1fr) max-content;align-items:center;gap:1rem;margin-top:.85rem;border:1px solid color-mix(in oklab,var(--celebrate-ink) 30%,var(--line-divider));border-radius:.65rem;padding:.65rem .85rem;background:linear-gradient(115deg,color-mix(in oklab,var(--celebrate-ink) 9%,var(--card-bg)),var(--card-bg) 72%);min-width:0}
 .celebrate[data-event="yukino"]{--celebrate-ink:#367cb5}
 .celebrate[data-event="yui"]{--celebrate-ink:#b74f79}
 .celebrate[data-event="iroha"]{--celebrate-ink:#966b0f}
 .celebrate[data-event="hachiman"]{--celebrate-ink:#426d84}
 :global(.dark) .celebrate[data-event="yukino"]{--celebrate-ink:#9dcdf4}
 :global(.dark) .celebrate[data-event="yui"]{--celebrate-ink:#f5a6c2}
 :global(.dark) .celebrate[data-event="iroha"]{--celebrate-ink:#f1c481}
 :global(.dark) .celebrate[data-event="hachiman"]{--celebrate-ink:#a4c5d7}
 .celebrate-art{position:relative;aspect-ratio:1;min-width:0}
 .celebrate-art img{width:100%;height:100%;object-fit:cover;border-radius:.48rem;border:2px solid var(--card-bg)}
 .card-stamp{position:absolute;left:.15rem;right:.15rem;bottom:.15rem;text-align:center;background:#1e3246d9;color:#fff;font-size:.52rem;font-weight:800;letter-spacing:.1em;padding:.18rem;border-radius:.2rem}
 .anniversary-stamp{aspect-ratio:1;border:1px double var(--celebrate-ink);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--celebrate-ink);font-size:.44rem;font-weight:800;letter-spacing:.04em;background:var(--btn-regular-bg)}
 .anniversary-stamp strong{font-size:2rem;font-weight:850;line-height:1}
 .celebrate-copy{min-width:0}
 .celebrate-kicker{font-size:.64rem;font-weight:750;color:var(--celebrate-ink);letter-spacing:.05em}
 .celebrate-copy h3{font-size:clamp(1rem,2vw,1.32rem);font-weight:850;line-height:1.3;margin:.24rem 0;color:var(--text-90);overflow-wrap:anywhere}
 .celebrate-copy>p:not(.celebrate-kicker){font-size:.78rem;line-height:1.5;color:var(--text-75);margin:.12rem 0}
 .celebrate-actions{display:flex;flex-direction:column;align-items:stretch;gap:.28rem;min-width:0;text-align:center}
 .calendar-cta{min-height:44px;display:flex;align-items:center;justify-content:center;gap:.45rem;border:1px solid var(--cal-line);border-radius:.42rem;background:var(--btn-regular-bg);color:var(--cal-ink);font-size:.79rem;font-weight:750;padding:.5rem .7rem}
 .calendar-cta:hover{border-color:var(--primary)}
 .club-calendar :is(a,summary):focus-visible{outline:2px solid var(--primary);outline-offset:2px;border-radius:.3rem}
 @media(max-width:560px){
  .calendar-summary{grid-template-columns:1fr;gap:.55rem}
  .timezone{font-size:.59rem;white-space:normal}
  .next-event{border-left:0;border-top:1px dashed var(--cal-line);padding:.5rem 0 0}
  .calendar-details li{grid-template-columns:2.75rem minmax(0,1fr);gap:.25rem .55rem;padding:.4rem .15rem}
  .calendar-details li .source{grid-column:2;justify-self:start}
  .celebrate{grid-template-columns:3.9rem minmax(0,1fr);gap:.65rem;padding:.65rem}
  .celebrate-actions{grid-column:1/-1}
  .celebrate-copy>p:not(.celebrate-kicker){font-size:.73rem}
 }
</style>
