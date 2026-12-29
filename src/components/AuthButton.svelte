<script>
 let user=null,open=false,email='',code='',msg='',sent=false;
 async function load(){try{user=(await(await fetch('/api/me')).json()).user}catch{}}
 async function sendCode(){const d=await(await fetch('/api/auth/request-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email})})).json();msg=d.error||'验证码已发送到邮箱';sent=!d.error}
 async function login(){const d=await(await fetch('/api/auth/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,code})})).json();msg=d.error||'';if(!d.error){open=false;load()}}
 async function logout(){await fetch('/api/auth/logout',{method:'POST'});user=null}
 load();
</script>
<div class="relative">
 <button class="btn-plain scale-animation rounded-lg h-11 px-3 font-bold active:scale-95" on:click={()=>open=!open}>{user?user.nickname:'登录'}</button>
 {#if open}
 <div class="absolute right-0 top-12 w-72 card-base p-4 z-50 shadow-xl">
  {#if user}
   <p class="font-bold">{user.nickname}</p><p class="text-sm opacity-70">{user.email}</p>
   <a class="block mt-3 font-bold" href="/admin/">在线编辑器（管理员）</a>
   <button class="mt-3" on:click={logout}>退出登录</button>
  {:else}
   <p class="font-bold mb-2">邮箱验证码登录</p>
   <input class="w-full p-2 rounded bg-black/5 dark:bg-white/10 mb-2" bind:value={email} placeholder="邮箱">
   <button class="w-full p-2 rounded bg-[var(--primary)] text-white mb-2" on:click={sendCode}>发送验证码</button>
   {#if sent}<input class="w-full p-2 rounded bg-black/5 dark:bg-white/10 mb-2" bind:value={code} placeholder="6位验证码">
   <button class="w-full p-2 rounded bg-[var(--primary)] text-white" on:click={login}>登录 / 注册</button>{/if}
  {/if}
  {#if msg}<p class="text-sm mt-2">{msg}</p>{/if}
 </div>
 {/if}
</div>
