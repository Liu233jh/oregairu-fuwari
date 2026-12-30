<script>
 import {onMount} from 'svelte';
 export let articleCount=0;
 export let quoteCount=0;
 // Original About page records the day; the domain activation is recorded
 // in the 2026-12-29 site handover at 19:54 China time.
 const startDate='2026-09-22', domainDate='2026-12-29';
 const projectStart=Date.parse(startDate+'T00:00:00+08:00');
 const domainStart=Date.parse(domainDate+'T19:54:00+08:00');
 const HOUR=3600000, DAY=24*HOUR, POLL=5*60000;
 const cacheKey='oregairu-site-stats-v2';
 let root,now=Date.now(),traffic={status:'loading'},visible=false,busy=false;
 let abort,observer,tick,timer,quickRetries=0;
 const fmt=n=>typeof n==='number'?n.toLocaleString('zh-CN'):'—';
 const pad=n=>String(n).padStart(2,'0');
 const duration=(since,time)=>{
  const n=Math.max(0,Math.floor((time-since)/1000));
  return {days:Math.floor(n/86400),clock:pad(Math.floor(n/3600)%24)+':'+pad(Math.floor(n/60)%60)+':'+pad(n%60)};
 };
 const valid=d=>d&&Number.isSafeInteger(d.pageviews)&&d.pageviews>=0&&Number.isSafeInteger(d.visits)&&d.visits>=0&&Number.isFinite(Date.parse(d.updatedAt));
 const timeLabel=v=>Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)):'';
 const dayLabel=v=>Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit'}).format(new Date(v)):'';
 $: project=duration(projectStart,now);
 $: domain=duration(domainStart,now);
 $: detail=valid(traffic)?'统计更新于 '+timeLabel(traffic.updatedAt)+(traffic.status==='stale'?' · 上次有效记录':''):traffic.status==='unconfigured'?'访问统计尚未接入':traffic.status==='loading'||traffic.status==='pending'?'正在同步访问统计…':'暂未取得访问统计';
 $: windowLabel=dayLabel(traffic.windowStart)&&dayLabel(traffic.windowEnd)?dayLabel(traffic.windowStart)+' – '+dayLabel(traffic.windowEnd):'近 30 天';
 const active=()=>visible&&!document.hidden;
 function schedule(ms){clearTimeout(timer);if(active())timer=setTimeout(load,ms);}
 async function load(){
  if(busy||!active())return;
  busy=true;abort=new AbortController();const signal=abort.signal;
  let retry=false;
  try{
   const r=await fetch('/api/site-stats',{signal,cache:'no-store'});if(!r.ok)throw Error();
   const d=await r.json();if(signal.aborted)return;
   if(valid(d)){
    traffic=d;
    try{sessionStorage.setItem(cacheKey,JSON.stringify(d));}catch{}
   }else if(valid(traffic))traffic={...traffic,status:'stale'};
   else traffic=d;
   retry=d.status==='pending'||d.refreshing===true;
  }catch{if(!signal.aborted)traffic=valid(traffic)?{...traffic,status:'stale'}:{status:'unavailable'};}
  finally{
   busy=false;
   if(!signal.aborted){if(retry&&quickRetries<2){quickRetries++;schedule(8000);}else{quickRetries=0;schedule(POLL);}}
   else if(active())schedule(0);
  }
 }
 function updateActivity(){
  clearInterval(tick);clearTimeout(timer);
  if(!active()){abort?.abort();return;}
  now=Date.now();tick=setInterval(()=>now=Date.now(),1000);
  quickRetries=0;load();
 }
 onMount(()=>{
  try{const cached=JSON.parse(sessionStorage.getItem(cacheKey)||'null');if(valid(cached))traffic={...cached,status:Date.now()-Date.parse(cached.updatedAt)>2*HOUR?'stale':cached.status};}catch{}
  const onVisibility=()=>updateActivity();
  document.addEventListener('visibilitychange',onVisibility);
  if('IntersectionObserver' in window){
   observer=new IntersectionObserver(([entry])=>{if(visible!==entry.isIntersecting){visible=entry.isIntersecting;updateActivity();}});
   observer.observe(root);
  }else{visible=true;updateActivity();}
  return()=>{visible=false;observer?.disconnect();abort?.abort();clearInterval(tick);clearTimeout(timer);document.removeEventListener('visibilitychange',onVisibility);};
 });
</script>
<section bind:this={root} id="site-statistics" class="site-statistics card-base" aria-label="站点统计">
 <header><div><span class="eyebrow">ARCHIVE IN NUMBERS · 馆藏统计</span><h2>这间奉仕部的足迹。</h2><p>从 GitHub Pages 的第一间部室，到今天的独立站。</p></div><span class="scope">站点纪年</span></header>
 <div class="clocks">
  <div class="clock-panel"><span class="clock-label">01 / 建站至今</span><div class="elapsed"><strong>{fmt(project.days)}<small> 天</small></strong><span class="clock">{project.clock}</span></div><span class="since">始于 {startDate} · 含历史静态版</span></div>
  <div class="clock-panel"><span class="clock-label">02 / 独立域名启用至今</span><div class="elapsed"><strong>{fmt(domain.days)}<small> 天</small></strong><span class="clock">{domain.clock}</span></div><span class="since">启用于 {domainDate} · oregairu.top</span></div>
 </div>
 <div class="metrics-heading"><h3>馆藏与访问记录</h3><span class="scope">本环境 · 近 30 天访问</span></div>
 <div class="metrics">
  <div><strong>{fmt(articleCount)}<small> 篇</small></strong><span>馆藏文章</span></div>
  <div><strong>{fmt(quoteCount)}<small> 条</small></strong><span>精选语录</span></div>
  <div><strong>{fmt(traffic.pageviews)}</strong><span>页面浏览量</span></div>
  <div><strong>{fmt(traffic.visits)}</strong><span>访问次数</span></div>
 </div>
 <footer><div class="refresh"><span role="status">{detail}</span>{#if ['unavailable','pending','stale'].includes(traffic.status)}<button disabled={busy} on:click={load}>重新读取</button>{/if}</div><span>访问统计区间：{windowLabel} · 北京时间</span><p>Cloudflare Web Analytics 汇总；访问次数不是独立人数，也不包含老站历史流量。访问时自动检查，每小时最多更新一次；纪年不等于无故障运行时长。</p></footer>
</section>
<style>
 .site-statistics{padding:clamp(1rem,2.8vw,2rem);margin:1rem 0;border:1px solid var(--line-divider);border-radius:var(--radius-large);scroll-margin-top:6rem}
 header{display:flex;justify-content:space-between;align-items:flex-start;gap:.65rem;flex-wrap:wrap} .eyebrow{font-size:.7rem;letter-spacing:.1em;font-weight:800;color:var(--accent-ink)}
 h2{font-size:clamp(1.35rem,2.5vw,1.8rem);font-weight:800;margin:.2rem 0}p,.scope{font-size:.8rem;color:var(--text-75)}
 .scope{border:1px solid var(--line-divider);border-radius:2rem;padding:.3rem .65rem}
 .clocks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem;margin:1rem 0}
 .clock-panel{border:1px solid var(--line-divider);border-radius:.75rem;padding:.8rem 1rem;background:color-mix(in oklab,var(--btn-regular-bg) 55%,var(--card-bg));min-width:0}
 .clock-label{display:block;font-size:.76rem;font-weight:750;color:var(--accent-ink);letter-spacing:.03em}
 .elapsed{display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap;margin:.35rem 0 .25rem;font-variant-numeric:tabular-nums}
 .elapsed strong{font-size:clamp(1.55rem,3.2vw,2.25rem);line-height:1.15}
 .clock{font-size:clamp(.8rem,1.75vw,1.2rem);font-weight:600;color:var(--text-75);white-space:nowrap}
 .since{font-size:.72rem;color:var(--text-75)}
 .metrics-heading{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin-top:1.1rem}
 h3{font-size:.93rem;font-weight:800}
 .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.7rem;margin:.7rem 0 1rem}
 .metrics div{display:grid;gap:.25rem;border-left:2px solid var(--primary);padding:.45rem .65rem;min-width:0;background:var(--btn-regular-bg);border-radius:.35rem .6rem .6rem .35rem}
 strong{font-size:clamp(1.2rem,2.2vw,1.7rem);font-weight:800;line-height:1.25;color:var(--accent-ink);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}strong small,.metrics span{font-size:.72rem;font-weight:600;color:var(--text-75)}
 footer{display:flex;gap:.35rem .6rem;flex-wrap:wrap;justify-content:space-between;font-size:.74rem;color:var(--text-75)}
 footer p{flex-basis:100%;font-size:.74rem;line-height:1.55}
 .refresh{display:flex;gap:.5rem;align-items:baseline;flex-wrap:wrap}
 button{color:var(--accent-ink);text-decoration:underline}button:disabled{opacity:.55}
 @media(max-width:640px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.clock-panel{padding:.65rem}.elapsed{gap:.25rem}.elapsed .clock{flex-basis:100%}.since{display:block;line-height:1.4}}
</style>
