<script>
 export let slug='';
 let user=null,comments=[],likes=0,email='',code='',text='',msg='';
 async function load(){user=(await(await fetch('/api/me')).json()).user;const d=await(await fetch('/api/comments?slug='+encodeURIComponent(slug))).json();comments=d.comments;likes=d.likes}
 async function sendCode(){msg=(await(await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email})})).json()).error||'验证码已发送'}
 async function login(){const d=await(await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code})})).json();msg=d.error||'';load()}
 async function comment(){const d=await(await fetch('/api/comments',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,content:text})})).json();msg=d.error||'';text='';load()}
 async function react(type){await fetch('/api/react',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,type})});load()}
 load();
</script>
<section class="card-base p-4 mt-4">
 <div class="flex gap-2"><button on:click={()=>react('like')}>❤ {likes}</button><button on:click={()=>react('favorite')}>收藏</button></div>
 {#if user}<p>你好，{user.nickname}</p><textarea bind:value={text} maxlength="500" placeholder="写评论（纯文本）"></textarea><button on:click={comment}>发表</button>
 {:else}<input bind:value={email} placeholder="邮箱"><button on:click={sendCode}>发送验证码</button><input bind:value={code} placeholder="6位验证码"><button on:click={login}>登录</button>{/if}
 <p>{msg}</p>
 {#each comments as c}<article><b>{c.nickname}</b><p>{c.content}</p></article>{/each}
</section>
