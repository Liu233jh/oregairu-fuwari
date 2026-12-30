import{json,currentUser,sameOrigin}from'./_lib.js';
import{publicTarget}from'./_targets.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,type}=await request.json().catch(()=>({}));
 if(!slug||!['like','favorite'].includes(type))return json({error:'缺少有效文章或互动类型'},400);
 if(!await publicTarget(env,slug))return json({error:'文章不存在或未发布'},404);
 if(type==='favorite'){
  const ex=await env.DB.prepare("SELECT 1 FROM favorites WHERE target_type='post' AND target_id=? AND user_id=?").bind(slug,user.id).first();
  if(ex)await env.DB.prepare("DELETE FROM favorites WHERE target_type='post' AND target_id=? AND user_id=?").bind(slug,user.id).run();
  else await env.DB.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) VALUES(?,'post',?)").bind(user.id,slug).run();
  const n=await env.DB.prepare("SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) AS active FROM favorites WHERE target_type='post' AND target_id=?").bind(user.id,slug).first();
  return json({active:!!n?.active,favorites:n?.n||0});
 }
 const ex=await env.DB.prepare('SELECT 1 FROM likes WHERE post_slug=? AND user_id=?').bind(slug,user.id).first();
 if(ex)await env.DB.prepare('DELETE FROM likes WHERE post_slug=? AND user_id=?').bind(slug,user.id).run();
 else await env.DB.prepare('INSERT OR IGNORE INTO likes(post_slug,user_id) VALUES(?,?)').bind(slug,user.id).run();
 const n=await env.DB.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) AS active FROM likes WHERE post_slug=?').bind(user.id,slug).first();
 return json({active:!!n?.active,likes:n?.n||0});
}
