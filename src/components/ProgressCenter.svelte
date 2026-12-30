<script>
 import {onMount} from 'svelte';
 import {subscribeProgress,getGuestCounts,enableProgress,disableProgress,refreshProgress,removeReading} from '../scripts/progress-sync';
 import {url} from '../utils/url-utils';
 let s={userId:null,enabled:false,checked:[],reading:[],loading:true,busy:false,error:''},guest={checked:0,reading:0},importGuest=false,confirmDisable=false,notice='';
 const href=slug=>slug.startsWith('article:')?url('/articles/?slug='+encodeURIComponent(slug.slice(8))):url('/posts/'+encodeURIComponent(slug)+'/');
 const labels={'about-yahari':'关于春物','car-accident-hidden-line':'车祸暗线','character-guide':'人物图鉴','core-concepts':'核心概念：伪物、真物与共依存','faq':'常见问题','how-quotes-were-built':'语录档案的构建','intro-and-watch-order':'作品介绍与观看顺序','oregairu-studies':'春学导读','reviews-and-legacy':'评价与影响','season-1':'第一季导读','season-2':'第二季导读','season-3':'第三季导读','yui-analysis':'由比滨结衣：角色解析','yukino-analysis':'雪之下雪乃：角色解析'};
 $: episodes=s.checked.filter(k=>!k.startsWith('v-')).length;
 $: novels=s.checked.length-episodes;
 onMount(()=>subscribeProgress(next=>{if(s.userId!==next.userId){importGuest=false;confirmDisable=false;notice=''}s=next;guest=getGuestCounts()}));
 async function enable(){notice=await enableProgress(importGuest)?'已开启账号同步。':'未能确认同步结果。';importGuest=false}
 async function disable(){if(!confirmDisable){confirmDisable=true;return}notice=await disableProgress()?'账号云端记录已清除；本机记录未改动。':'未能确认清理结果。';confirmDisable=false}
</script>
<section class="card-base progress-center" aria-label="追番与阅读足迹">
 <a href={url('/me/')} class="link">← 个人中心</a><p class="kicker">MY CHRONICLE / 阅读足迹</p><h1>我的春物旅程</h1>
 <p>追番、原著进度与文章阅读足迹，可由你选择是否同步到当前账号。</p>
 {#if s.loading}<p role="status">正在确认账号状态…</p>{:else if s.error}<p role="alert">{s.error} <button on:click={refreshProgress}>重试</button></p>
 {:else if s.userId===null}<p>当前使用本机记录。登录后可以主动开启跨设备同步。</p><button on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录 / 注册</button>
 {:else if !s.enabled}<div class="settings"><strong>账号同步未开启</strong><p>本机记录不会自动上传，开启后其他设备可访问此账号的进度。</p><label><input type="checkbox" bind:checked={importGuest} disabled={s.busy}> 同时合并本机记录（{guest.checked} 项作品、{guest.reading} 篇文章）</label><p class="muted">合并采用已看/已读并集，文章取较高阅读百分比；不会删除本机记录。共享电脑请勿勾选他人的本机记录。</p><button disabled={s.busy} on:click={enable}>开启账号同步</button></div>
 {:else}<div class="settings"><strong>✓ 已开启账号同步</strong><p>新设备直接读取此账号的记录；不会上传其他设备上的本机记录。逐项勾选与取消以最后成功操作为准，阅读百分比取最高。</p>{#if guest.checked||guest.reading}<label><input type="checkbox" bind:checked={importGuest} disabled={s.busy}> 本机记录属于我，愿意合并至当前账号</label><button disabled={s.busy||!importGuest} on:click={enable}>合并本机进度</button>{/if}<button disabled={s.busy} on:click={disable}>{confirmDisable?'确认关闭并清除云端足迹':'关闭同步并清除云端记录'}</button>{#if confirmDisable}<button disabled={s.busy} on:click={()=>confirmDisable=false}>取消</button>{/if}</div>{/if}
 {#if notice}<p role="status">{notice}</p>{/if}
 <div class="counts"><a href={url('/works/')}><strong>{episodes}/41</strong> 动画 · 已看</a><a href={url('/works/?view=novel#novel-books')}><strong>{novels}/18</strong> 原著 · 已读</a></div>
 <h2>最近阅读 · {s.enabled?'账号记录':'本机记录'}</h2><p class="muted">最多保留 30 篇；只记录文章编号、最高阅读百分比与更新时间。正文中滚动后开始记录，可在文章顶部继续阅读。</p>
 {#each s.reading as r (r.slug)}<div class="foot"><a href={href(r.slug)}><strong>{labels[r.slug]||r.slug.replace(/^article:/,'')}</strong><span>{r.percent}% · {new Date(r.updatedAt).toLocaleDateString()}</span></a><button disabled={s.busy||s.loading||!!s.error} on:click={()=>removeReading(r.slug)}>移除</button></div>{:else}<p class="muted">暂无阅读足迹。</p>{/each}
</section>
<style>
 .progress-center{padding:clamp(1rem,3vw,2rem);display:grid;gap:1rem;color:var(--text-100)}h1{font-size:clamp(1.5rem,3vw,2.25rem);font-weight:800}h2{font-weight:750;font-size:1.2rem}.kicker,.link{color:var(--primary);font-weight:700}.kicker{font-size:.7rem;letter-spacing:.12em}.settings,.counts a,.foot{padding:1rem;border:1px solid var(--line-divider);border-radius:.7rem;background:color-mix(in srgb,var(--primary) 4%,var(--card-bg))}.settings{display:grid;gap:.65rem}.muted,.foot span{font-size:.85rem;color:var(--text-75)}.counts{display:grid;grid-template-columns:1fr 1fr;gap:.8rem}.counts strong{display:block;font-size:1.5rem;color:var(--primary)}.foot{display:flex;align-items:center;justify-content:space-between;gap:.5rem}.foot a{display:grid;gap:.25rem;min-width:0;overflow-wrap:anywhere}button{width:max-content;max-width:100%;padding:.55rem .9rem;border-radius:.55rem;background:var(--btn-regular-bg);color:var(--btn-content);font-weight:650}button:disabled{opacity:.5}
</style>
