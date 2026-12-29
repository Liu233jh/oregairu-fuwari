import{json,sha256,rand,sameOrigin}from'../_lib.js';
export async function onRequestPost({request,env}){
 try{
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{email,code,nickname}=await request.json().catch(()=>({}));
 if(!email||!code)return json({error:'缺少邮箱或验证码'},400);
 const row=await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first();
 if(!row||row.expires_at<Math.floor(Date.now()/1000))return json({error:'验证码过期'},400);
 if((row.attempts||0)>=5){await env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email).run().catch(()=>{});return json({error:'尝试过多，请重新获取验证码'},429)}
 const hash=await sha256(email+code+env.CODE_PEPPER);
 if(row.code_hash!==hash){const r=await env.DB.prepare('UPDATE login_codes SET attempts=attempts+1 WHERE email=? AND code_hash=?').bind(email,row.code_hash).run().catch(()=>null);if((row.attempts||0)+1>=5)await env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email).run().catch(()=>{});return json({error:'验证码不对'},400)}
 const consumed=await env.DB.prepare('DELETE FROM login_codes WHERE email=? AND code_hash=?').bind(email,hash).run();
 if(!consumed.meta||consumed.meta.changes!==1)return json({error:'验证码已失效，请重新获取'},400);
 const name=(nickname||'').slice(0,20)||email.split('@')[0];
 await env.DB.prepare("INSERT OR IGNORE INTO users(email,password_hash,name,email_verified) VALUES(?,'',?,1)").bind(email,name).run();
 const user=await env.DB.prepare('SELECT id,email,name AS nickname,role FROM users WHERE email=?').bind(email).first();
 if(!user)return json({error:'用户创建失败'},500);
 const token=rand(32);
 await env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,datetime('now','+30 days'))").bind(await sha256(token),user.id).run();
 return json({user},200,{'set-cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`});
 }catch(e){return json({error:'服务器错误: '+(e&&e.message||e)},500)}
}
