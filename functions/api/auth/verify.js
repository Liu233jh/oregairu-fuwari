import{json,sha256,rand,sameOrigin}from'../_lib.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{email,code,nickname}=await request.json().catch(()=>({}));
 const row=await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first();
 if(!row||row.expires_at<Math.floor(Date.now()/1000))return json({error:'验证码过期'},400);
 if(row.attempts>=5)return json({error:'尝试过多，请重新获取'},429);
 if(row.code_hash!==await sha256(email+code+env.CODE_PEPPER)){await env.DB.prepare('UPDATE login_codes SET attempts=attempts+1 WHERE email=?').bind(email).run();return json({error:'验证码不对'},400)}
 await env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email).run();
 await env.DB.prepare('INSERT OR IGNORE INTO users(email,nickname) VALUES(?,?)').bind(email,(nickname||'').slice(0,20)||email.split('@')[0]).run();
 const user=await env.DB.prepare('SELECT id,email,nickname,role FROM users WHERE email=?').bind(email).first();
 if(user.banned)return json({error:'账号已被封禁'},403);
 const token=rand(32);
 await env.DB.prepare('INSERT INTO sessions VALUES(?,?,unixepoch()+2592000)').bind(await sha256(token),user.id).run();
 return json({user},200,{'set-cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`});
}
