import{json,currentUser,sameOrigin}from'./_lib.js';
import {currentMember,avatarFields,displayNickname} from './_profiles.js';
import{publicTarget}from'./_targets.js';
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get('slug')||'';
 const [valid,user]=await Promise.all([publicTarget(env,slug),currentMember(env,request)]);
 if(!valid)return json({error:'文章不存在或未发布'},404);
 const viewer=user?.id??0;
 const query=env.DB.prepare(`SELECT c.id,c.user_id,c.body AS content,c.created_at,u.name AS nickname FROM comments c JOIN users u ON u.id=c.user_id WHERE c.target_type='post' AND c.target_id=? AND c.status='visible' ORDER BY c.created_at ASC,c.id ASC LIMIT 200`).bind(slug);
 const commentsTask=env.DB.prepare(`SELECT c.id,c.user_id,c.body AS content,c.created_at,u.name AS nickname,p.avatar_key,p.avatar_version FROM comments c JOIN users u ON u.id=c.user_id LEFT JOIN member_profiles p ON p.user_id=c.user_id WHERE c.target_type='post' AND c.target_id=? AND c.status='visible' ORDER BY c.created_at ASC,c.id ASC LIMIT 200`).bind(slug).all().catch(()=>query.all());
 const [rows,likes,favs]=await Promise.all([
  commentsTask,
  env.DB.prepare('SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) active FROM likes WHERE post_slug=?').bind(viewer,slug).first(),
  env.DB.prepare("SELECT COUNT(*) n,COALESCE(MAX(user_id=?),0) active FROM favorites WHERE target_type='post' AND target_id=?").bind(viewer,slug).first(),
 ]);
 const comments=(rows.results||[]).map(c=>{const {avatar_key,avatar_version,...record}=c;return {...record,nickname:displayNickname(c.nickname),...avatarFields(c.user_id,{avatar_key,avatar_version})}});
 // Same account snapshot for the two article islands; no redundant /api/me.
 return json({user,comments,likes:likes?.n||0,favorites:favs?.n||0,liked:!!likes?.active,favorited:!!favs?.active});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,content,userId}=await request.json().catch(()=>({}));
 if(userId!==undefined&&userId!==user.id)return json({error:'登录状态已变更，请刷新后重试'},409);
 const text=typeof content==='string'?content.trim():'';if(!slug||text.length<1||text.length>500)return json({error:'评论1-500字'},400);
 if(!await publicTarget(env,slug))return json({error:'文章不存在或未发布'},404);
 if(/https?:\/\//i.test(text))return json({error:'评论暂不允许链接'},400);
 const created_at=new Date().toISOString().slice(0,19).replace('T',' ');
 const r=await env.DB.prepare("INSERT INTO comments(user_id,target_type,target_id,body,created_at) VALUES(?,'post',?,?,?)").bind(user.id,slug,text,created_at).run();
 return json({id:r.meta.last_row_id,created_at});
}
export async function onRequestDelete({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{id,userId}=await request.json().catch(()=>({}));
 if(userId!==undefined&&userId!==user.id)return json({error:'登录状态已变更，请刷新后重试'},409);
 if(!id)return json({error:'缺少id'},400);
 const changed=await env.DB.prepare("UPDATE comments SET status='deleted' WHERE id=? AND status='visible' AND (user_id=? OR ?='admin')").bind(id,user.id,user.role).run();
 if(!(changed.meta?.changes>0))return json({error:'评论不存在或无权限'},404);
 return json({ok:true});
}
