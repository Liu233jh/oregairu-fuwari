<script>
 let user=null,comments=[],likes=[],favorites=[],loading=true,tab='comments';
 const fmt=t=>{if(!t)return'';const d=new Date(String(t).replace(' ','T')+(String(t).includes('Z')?'':'Z'));if(isNaN(d))return'';const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`};
 async function load(){loading=true;try{const r=await fetch('/api/my-activity',{cache:'no-store'});const d=await r.json();if(r.ok){user=d.user;comments=d.comments||[];likes=d.likes||[];favorites=d.favorites||[]}else user=null}catch{user=null}loading=false}
 if(typeof window!=='undefined'){window.addEventListener('oregairu:auth',load);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()})}
 load();
</script>
<section class="card-base p-5 md:p-7" style="border-radius:var(--radius-large)">
 {#if loading}<p class="opacity-60">加载中…</p>
 {:else if !user}
  <h1 class="text-2xl font-bold">游客模式</h1>
  <p class="opacity-60 mt-2">不登录也能浏览全站文章、语录与角色页；登录后才能评论、点赞、收藏，并在个人中心回看。</p>
  <button class="primary" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:open-login'))}>登录 / 注册</button>
 {:else}
  <div class="flex items-center gap-4">
   <div class="avatar">{user.nickname?.slice(0,1)||'雪'}</div>
   <div class="min-w-0"><h1 class="text-2xl font-bold truncate">{user.nickname}{#if user.role==='admin'} <span class="badge">❄ 站长</span>{/if}</h1><p class="text-sm opacity-60 truncate">{user.email}</p></div>
  </div>
  <button class="account-security" on:click={()=>window.dispatchEvent(new CustomEvent('oregairu:password-reset'))}>设置 / 修改登录密码</button>
  <div class="stats">
   <button class:active={tab==='comments'} on:click={()=>tab='comments'}><b>{comments.length}</b><span>我的评论</span></button>
   <button class:active={tab==='likes'} on:click={()=>tab='likes'}><b>{likes.length}</b><span>♥ 点赞</span></button>
   <button class:active={tab==='favorites'} on:click={()=>tab='favorites'}><b>{favorites.length}</b><span>★ 收藏</span></button>
  </div>
  {#if tab==='comments'}
   {#if !comments.length}<p class="empty">还没有评论，去文章底部说点什么吧。</p>{/if}
   {#each comments as c}{#if c.href}<a class="item" href={c.href}><p>{c.content}</p><small>{c.title||c.slug} · {fmt(c.created_at)}</small></a>{:else}<div class="item"><p>{c.content}</p><small>原文章已下架</small></div>{/if}{/each}
  {:else if tab==='likes'}
   {#if !likes.length}<p class="empty">还没有点赞的文章。</p>{/if}
   {#each likes as a}{#if a.href}<a class="item" href={a.href}><p>♥ {a.title||a.slug}</p></a>{:else}<div class="item">♥ {a.title||a.slug} · 原文章已下架</div>{/if}{/each}
  {:else}
   {#if !favorites.length}<p class="empty">还没有收藏的文章。</p>{/if}
   {#each favorites as a}{#if a.href}<a class="item" href={a.href}><p>★ {a.title||a.slug}</p></a>{:else}<div class="item">★ {a.title||a.slug} · 原文章已下架</div>{/if}{/each}
  {/if}
 {/if}
</section>
<style>
 .avatar{width:3.5rem;height:3.5rem;border-radius:9999px;display:grid;place-items:center;font-weight:800;font-size:1.4rem;color:#fff;background:var(--primary);flex:none}
 .badge{font-size:.75rem;padding:.15rem .5rem;border-radius:9999px;background:var(--btn-regular-bg);color:var(--primary);vertical-align:middle}
 .primary{margin-top:1rem;padding:.7rem 1.4rem;border-radius:var(--r-sm);background:var(--primary);color:#fff;font-weight:800}
 .account-security{margin-top:.8rem;font-size:.85rem;color:var(--primary);font-weight:700}
 .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.6rem;margin:1.2rem 0}
 .stats button{padding:.8rem;border-radius:var(--r-lg);background:var(--btn-regular-bg);display:flex;flex-direction:column;gap:.15rem;transition:.15s}
 .stats button b{font-size:1.3rem}.stats button span{font-size:.8rem;opacity:.6}
 .stats button.active{outline:2px solid var(--primary)}
 .item{display:block;padding:.8rem 1rem;margin-top:.6rem;border-radius:var(--r-lg);background:var(--btn-regular-bg);transition:.15s;overflow-wrap:anywhere}
 .item:hover{transform:translateY(-1px);box-shadow:var(--sh-blue)}
 .item small{opacity:.55}
 .empty{opacity:.55;padding:1rem 0}
</style>
