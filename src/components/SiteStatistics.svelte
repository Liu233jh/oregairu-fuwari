<script>
 import {onMount} from 'svelte';
 export let articleCount=0;
 export let quoteCount=0;
 export let startDate='2026-09-22';
 let traffic={status:'loading'},days=Math.max(0,Math.floor((Date.now()-Date.parse(startDate+'T00:00:00+08:00'))/86400000));
 const fmt=n=>typeof n==='number'?n.toLocaleString('zh-CN'):'—';
 let abort;
 async function load(){
  abort?.abort();abort=new AbortController();let signal=abort.signal;
  traffic={status:'loading'};
  try{const r=await fetch('/api/site-stats',{signal,cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(!signal.aborted)traffic=d;}
  catch{if(!signal.aborted)traffic={status:'unavailable'};}
 }
 onMount(()=>{load();return()=>abort?.abort()});
 $: detail=traffic.status==='ready'||traffic.status==='stale'?'更新于 '+new Date(traffic.updatedAt).toLocaleString('zh-CN',{hour12:false}):traffic.status==='unconfigured'?'访问统计尚未接入':traffic.status==='loading'||traffic.status==='pending'?'正在同步访问统计…':'暂未取得访问统计';
</script>
<section id="site-statistics" class="site-statistics card-base" aria-label="站点统计">
 <header><div><span class="eyebrow">ARCHIVE IN NUMBERS · 馆藏统计</span><h2>这间奉仕部的足迹。</h2><p>自 {startDate} 建站，记录每一份相遇。</p></div><span class="scope">当前站点 · 近 30 天</span></header>
 <div class="metrics">
  <div><strong>{fmt(days)}<small> 天</small></strong><span>建站至今</span></div>
  <div><strong>{fmt(articleCount)}<small> 篇</small></strong><span>馆藏文章</span></div>
  <div><strong>{fmt(quoteCount)}<small> 条</small></strong><span>精选语录</span></div>
  <div><strong>{fmt(traffic.pageviews)}</strong><span>页面浏览量</span></div>
  <div><strong>{fmt(traffic.visits)}</strong><span>访问次数</span></div>
 </div>
 <footer><span role="status">{detail}{traffic.status==='stale'?' · 上次有效记录':''}</span>{#if ['unavailable','pending','stale'].includes(traffic.status)}<button on:click={load}>重新读取</button>{/if}<span>Cloudflare Web Analytics · 访问次数并非独立人数。</span></footer>
</section>
<style>
 .site-statistics{padding:clamp(1rem,2.8vw,2rem);margin:1rem 0;border:1px solid var(--line-divider);border-radius:var(--radius-large);scroll-margin-top:6rem}
 header{display:flex;justify-content:space-between;align-items:flex-start;gap:.65rem;flex-wrap:wrap} .eyebrow{font-size:.7rem;letter-spacing:.1em;font-weight:800;color:var(--accent-ink)}
 h2{font-size:clamp(1.35rem,2.5vw,1.8rem);font-weight:800;margin:.2rem 0}p,.scope{font-size:.8rem;color:var(--text-75)}
 .scope{border:1px solid var(--line-divider);border-radius:2rem;padding:.3rem .65rem}
 .metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.7rem;margin:1.1rem 0}
 .metrics div{display:grid;gap:.25rem;border-left:2px solid var(--primary);padding:.45rem .65rem;min-width:0;background:var(--btn-regular-bg);border-radius:.35rem .6rem .6rem .35rem}
 strong{font-size:clamp(1.2rem,2.2vw,1.7rem);font-weight:800;line-height:1.25;color:var(--accent-ink);overflow-wrap:anywhere}strong small,.metrics span{font-size:.72rem;font-weight:600;color:var(--text-75)}
 footer{display:flex;gap:.6rem;flex-wrap:wrap;justify-content:space-between;font-size:.74rem;color:var(--text-75)}button{color:var(--accent-ink);text-decoration:underline}
 @media(max-width:640px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
