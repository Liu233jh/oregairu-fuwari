import{json,sha256,rand,sameOrigin}from'../_lib.js';
export async function onRequestPost({request,env}){
 try{
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{email,code,nickname}=await request.json().catch(()=>({}));
 if(!email||!code)return json({error:'缺少邮箱或验证码'},400);
 const row=await env.DB.prepare('SELECT * FROM login_codes WHERE email=?').bind(email).first();
 if(!row||row.expires_at<Math.floor(Date.now()/1000))return json({error:'验证码过期'},400);
 if(row.code_hash!==await sha256(email+code+env.CODE_PEPPER)){await env.DB.prepare('UPDATE login_codes SET attempts=attempts+1 WHERE email=?').bind(email).run().catch(()=>{});return json({error:'验证码不对'},400)}
 await env.DB.prepare('DELETE FROM login_codes WHERE email=?').bind(email).run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,nickname TEXT,role TEXT DEFAULT 'user',banned INTEGER DEFAULT 0,created_at INTEGER DEFAULT(unixepoch()))").run();
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL,expires_at INTEGER NOT NULL)').run();
 await env.DB.prepare('INSERT OR IGNORE INTO users(email,nickname) VALUES(?,?)').bind(email,(nickname||'').slice(0,20)||email.split('@')[0]).run();
 const user=await env.DB.prepare('SELECT id,email,nickname,role,banned FROM users WHERE email=?').bind(email).first();
 if(!user)return json({error:'用户创建失败'},500);
 if(user.banned)return json({error:'账号已被封禁'},403);
 const token=rand(32);
 await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,unixepoch()+2592000)').bind(await sha256(token),user.id).run();
 const{ banned,...pub}=user;
 return json({user:pub},200,{'set-cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`});
 }catch(e){return json({error:'服务器错误: '+(e&&e.message||e)},500)}
}
