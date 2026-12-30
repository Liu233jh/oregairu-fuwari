import{json,currentUser,sameOrigin}from'./_lib.js';
import {avatarMap,avatarFields,displayNickname} from './_profiles.js';
import{publicTarget}from'./_targets.js';
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get('slug')||'';
 if(!await publicTarget(env,slug))return json({error:'文章不存在或未发布'},404);
 const user=await currentUser(env,request).catch(()=>null);
 const{results}=await env.DB.prepare(`SELECT c.id,c.user_id,c.body AS content,c.created_at,u.name AS nickname FROM comments c JOIN users u ON u.id=c.user_id WHERE c.target_type='post' AND c.target_id=? AND c.status='visible' ORDER BY c.created_at ASC LIMIT 200`).bind(slug).all();
 const likes=await env.DB.prepare('SELECT COUNT(*) n FROM likes WHERE post_slug=?').bind(slug).first();
 const favs=await env.DB.prepare("SELECT COUNT(*) n FROM favorites WHERE target_type='post' AND target_id=?").bind(slug).first().catch(()=>({n:0}));
 let liked=false,favorited=false;
 if(user){
  liked=!!await env.DB.prepare('SELECT 1 FROM likes WHERE post_slug=? AND user_id=?').bind(slug,user.id).first();
  favorited=!!await env.DB.prepare("SELECT 1 FROM favorites WHERE target_type='post' AND target_id=? AND user_id=?").bind(slug,user.id).first().catch(()=>null);
 }
 const avatars=await avatarMap(env,results.map(c=>c.user_id));
 const comments=results.map(c=>({...c,nickname:displayNickname(c.nickname),...(avatars.get(c.user_id)||avatarFields(c.user_id,null))}));
 return json({comments,likes:likes.n,favorites:favs?.n||0,liked,favorited});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,content}=await request.json().catch(()=>({}));
 const text=typeof content==='string'?content.trim():'';if(!slug||text.length<1||text.length>500)return json({error:'评论1-500字'},400);
 if(!await publicTarget(env,slug))return json({error:'文章不存在或未发布'},404);
 if(/https?:\/\//i.test(text))return json({error:'评论暂不允许链接'},400);
 const r=await env.DB.prepare("INSERT INTO comments(user_id,target_type,target_id,body) VALUES(?,'post',?,?)").bind(user.id,slug,text).run();
 return json({id:r.meta.last_row_id});
}
export async function onRequestDelete({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{id}=await request.json().catch(()=>({}));
 if(!id)return json({error:'缺少id'},400);
 const changed=await env.DB.prepare("UPDATE comments SET status='deleted' WHERE id=? AND status='visible' AND (user_id=? OR ?='admin')").bind(id,user.id,user.role).run();
 if(changed.meta?.changes!==1)return json({error:'评论不存在或无权限'},404);
 return json({ok:true});
}
