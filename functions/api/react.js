import{json,currentUser,sameOrigin}from'./_lib.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,type}=await request.json().catch(()=>({}));
 if(!slug)return json({error:'缺少slug'},400);
 if(type==='favorite'){
  const ex=await env.DB.prepare("SELECT 1 FROM favorites WHERE target_type='post' AND target_id=? AND user_id=?").bind(slug,user.id).first();
  if(ex)await env.DB.prepare("DELETE FROM favorites WHERE target_type='post' AND target_id=? AND user_id=?").bind(slug,user.id).run();
  else await env.DB.prepare("INSERT INTO favorites(user_id,target_type,target_id) VALUES(?,'post',?)").bind(user.id,slug).run();
  const n=await env.DB.prepare("SELECT COUNT(*) n FROM favorites WHERE target_type='post' AND target_id=?").bind(slug).first().catch(()=>({n:0}));
  return json({active:!ex,favorites:n?.n||0});
 }
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS likes(post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id))').run();
 const ex=await env.DB.prepare('SELECT 1 FROM likes WHERE post_slug=? AND user_id=?').bind(slug,user.id).first();
 if(ex)await env.DB.prepare('DELETE FROM likes WHERE post_slug=? AND user_id=?').bind(slug,user.id).run();
 else await env.DB.prepare('INSERT INTO likes VALUES(?,?)').bind(slug,user.id).run();
 const n=await env.DB.prepare('SELECT COUNT(*) n FROM likes WHERE post_slug=?').bind(slug).first();
 return json({active:!ex,likes:n.n});
}
