import{json,currentUser,sameOrigin}from'./_lib.js';
import{publicTarget}from'./_targets.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const{slug,type,active,userId}=await request.json().catch(()=>({}));
 if(!slug||!['like','favorite'].includes(type)||(active!==undefined&&typeof active!=='boolean'))return json({error:'缺少有效文章或互动类型'},400);
 const [user,valid]=await Promise.all([currentUser(env,request),publicTarget(env,slug)]);
 if(!user)return json({error:'先登录'},401);
 if(userId!==undefined&&userId!==user.id)return json({error:'登录状态已变更，请刷新后重试'},409);
 if(!valid)return json({error:'文章不存在或未发布'},404);
 const favorite=type==='favorite';
 const where=favorite?"target_type='post' AND target_id=?":"post_slug=?";
 const table=favorite?'favorites':'likes';
 const db=env.DB;
 // Legacy callers can still toggle; updated callers send an idempotent desired state.
 const desired=typeof active==='boolean'?active:!await db.prepare('SELECT 1 FROM '+table+' WHERE '+where+' AND user_id=?').bind(slug,user.id).first();
 const write=desired?(favorite?db.prepare("INSERT OR IGNORE INTO favorites(user_id,target_type,target_id) VALUES(?,'post',?)").bind(user.id,slug):db.prepare('INSERT OR IGNORE INTO likes(post_slug,user_id) VALUES(?,?)').bind(slug,user.id)):db.prepare('DELETE FROM '+table+' WHERE '+where+' AND user_id=?').bind(slug,user.id);
 const count=db.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) AS active FROM '+table+' WHERE '+where).bind(user.id,slug);
 const [,result]=await db.batch([write,count]);
 const n=result.results?.[0];
 return json({active:!!n?.active,[favorite?'favorites':'likes']:n?.n||0});
}
