import{json,sha256,validEmail,sameOrigin}from'../_lib.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{email,turnstile}=await request.json().catch(()=>({}));
 if(!validEmail(email))return json({error:'邮箱格式不对'},400);
 if(!env.TURNSTILE_SECRET)return json({error:'人机验证未配置'},503);
 {const f=new FormData();f.set('secret',env.TURNSTILE_SECRET);f.set('response',turnstile||'');const ip=request.headers.get('cf-connecting-ip');if(ip)f.set('remoteip',ip);const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:f});const v=await r.json().catch(()=>({}));const hosts=['oregairu.top','www.oregairu.top','oregairu-fuwari.pages.dev'];if(!v.success||(v.hostname&&!hosts.includes(v.hostname))||(v.action&&v.action!=='login'))return json({error:'人机验证失败'},400)}
 const now=Math.floor(Date.now()/1000);
 const old=await env.DB.prepare('SELECT last_sent FROM login_codes WHERE email=?').bind(email).first();
 if(old&&now-old.last_sent<60)return json({error:'发送太频繁，1分钟后再试'},429);
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
 await env.DB.prepare('INSERT OR REPLACE INTO login_codes VALUES(?,?,?,?,0,?)').bind(email,await sha256(email+code+env.CODE_PEPPER),now+600,now,now).run();
 // Resend API (env: RESEND_API_KEY, MAIL_FROM). No SMTP in Workers.
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({from:env.MAIL_FROM,to:email,subject:'春物站登录验证码',text:`验证码 ${code}，10分钟内有效。不是本人操作请忽略。`})});
 if(!r.ok)return json({error:'邮件发送失败'},502);
 return json({ok:true});
}
