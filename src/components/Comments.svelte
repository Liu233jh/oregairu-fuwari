<script>
 export let slug='';
 let user=null,comments=[],likes=0,email='',code='',text='',msg='',busy=false,sent=false;
 async function load(){try{user=(await(await fetch('/api/me')).json()).user;const d=await(await fetch('/api/comments?slug='+encodeURIComponent(slug))).json();comments=d.comments||[];likes=d.likes||0}catch{}}
 async function sendCode(){if(!email.includes('@')){msg='先填正确的邮箱';return}busy=true;try{const d=await(await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email})})).json();msg=d.error||'验证码已发送';sent=!d.error}catch{msg='网络不太顺'}busy=false}
 async function login(){busy=true;try{const d=await(await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code})})).json();msg=d.error||'登录成功';await load()}catch{msg='网络不太顺'}busy=false}
 async function comment(){if(!text.trim()){msg='先写点什么吧';return}busy=true;try{const d=await(await fetch('/api/comments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,content:text.trim()})})).json();msg=d.error||'';if(!d.error)text='';await load()}catch{msg='发表失败，稍后再试'}busy=false}
 async function react(type){if(!user){msg='登录后才能点赞收藏';return}try{await fetch('/api/react',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,type})});await load()}catch{}}
 load();
</script>
<section class="card-base p-5 md:p-7 mt-4" style="border-radius:1.25rem">
 <div class="flex items-center justify-between flex-wrap gap-3">
  <h2 class="text-xl font-bold">评论 <span class="text-sm font-normal opacity-50">{comments.length} 条</span></h2>
  <div class="flex gap-2">
   <button class="chip" on:click={()=>react('like')}>♥ {likes}</button>
   <button class="chip" on:click={()=>react('favorite')}>☆ 收藏</button>
  </div>
 </div>
 {#if user}
  <div class="flex gap-3 mt-5">
   <div class="avatar">{user.nickname?.slice(0,1)||'雪'}</div>
   <div class="flex-1">
    <textarea class="field" rows="3" bind:value={text} maxlength="500" placeholder="说说你的想法…"></textarea>
    <div class="flex items-center justify-between mt-2">
     <span class="text-xs opacity-50">{text.length}/500</span>
     <button class="primary" disabled={busy} on:click={comment}>{busy?'发表中…':'发表评论'}</button>
    </div>
   </div>
  </div>
 {:else}
  <div class="loginbox">
   <p class="font-bold">登录后参与讨论</p>
   <p class="text-sm opacity-60 mb-3">邮箱验证码，新邮箱自动注册</p>
   <div class="flex flex-wrap gap-2">
    <input class="field flex-1 min-w-[12rem]" type="email" bind:value={email} placeholder="邮箱">
    <button class="primary" disabled={busy} on:click={sendCode}>{sent?'重新发送':'发送验证码'}</button>
   </div>
   {#if sent}<div class="flex flex-wrap gap-2 mt-2">
    <input class="field flex-1 min-w-[10rem]" inputmode="numeric" maxlength="6" bind:value={code} placeholder="6 位验证码">
    <button class="primary" disabled={busy} on:click={login}>登录</button>
   </div>{/if}
  </div>
 {/if}
 {#if msg}<p class="msg">{msg}</p>{/if}
 <div class="mt-6 space-y-4">
  {#each comments as c}
   <article class="flex gap-3">
    <div class="avatar small">{c.nickname?.slice(0,1)||'访'}</div>
    <div class="bubble"><b>{c.nickname}</b>{#if c.created_at}<span class="text-xs opacity-45 ml-2">{String(c.created_at).slice(0,16)}</span>{/if}<p class="mt-1 leading-7 whitespace-pre-wrap">{c.content}</p></div>
   </article>
  {/each}
  {#if !comments.length}<p class="text-center opacity-50 py-6">还没有评论，来写第一条吧 ❄</p>{/if}
 </div>
</section>
<style>
 .chip{padding:.45rem .9rem;border-radius:9999px;font-weight:700;background:rgb(0 0 0/.05);transition:.15s}
 :global(.dark) .chip{background:rgb(255 255 255/.08)} .chip:hover{color:var(--primary);transform:translateY(-1px)} .chip:active{transform:scale(.95)}
 .avatar{width:2.6rem;height:2.6rem;border-radius:9999px;display:grid;place-items:center;font-weight:800;color:#fff;background:var(--primary);flex:none}
 .avatar.small{width:2.2rem;height:2.2rem;font-size:.85rem}
 .field{padding:.7rem .9rem;border-radius:.9rem;background:rgb(0 0 0/.05);outline:2px solid transparent;transition:.15s;width:100%}
 :global(.dark) .field{background:rgb(255 255 255/.08)} .field:focus{outline-color:var(--primary)}
 textarea.field{resize:vertical}
 .primary{padding:.6rem 1.2rem;border-radius:.9rem;background:var(--primary);color:#fff;font-weight:800;transition:.15s}
 .primary:hover{filter:brightness(1.08)} .primary:active{transform:scale(.97)} .primary:disabled{opacity:.6}
 .loginbox{margin-top:1.2rem;padding:1.1rem;border-radius:1rem;background:rgb(0 0 0/.03)}
 :global(.dark) .loginbox{background:rgb(255 255 255/.05)}
 .bubble{flex:1;padding:.8rem 1rem;border-radius:0 1rem 1rem 1rem;background:rgb(0 0 0/.03)}
 :global(.dark) .bubble{background:rgb(255 255 255/.05)}
 .msg{font-size:.85rem;margin-top:.6rem;color:var(--primary)}
</style>
