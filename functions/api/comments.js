import{json,currentUser,sameOrigin}from'./_lib.js';
export async function onRequestGet({request,env}){
 const slug=new URL(request.url).searchParams.get('slug')||'';
 const{results}=await env.DB.prepare(`SELECT c.id,c.parent_id,c.content,c.created_at,u.name AS nickname FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_slug=? AND c.status='visible' ORDER BY c.created_at ASC LIMIT 200`).bind(slug).all();
 const likes=await env.DB.prepare('SELECT COUNT(*) n FROM likes WHERE post_slug=?').bind(slug).first();
 return json({comments:results,likes:likes.n});
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,content,parent_id}=await request.json().catch(()=>({}));
 const text=(content||'').trim();if(!slug||text.length<1||text.length>500)return json({error:'评论1-500字'},400);
 if(/https?:\/\//i.test(text))return json({error:'评论暂不允许链接'},400);
 const r=await env.DB.prepare('INSERT INTO comments(post_slug,user_id,parent_id,content) VALUES(?,?,?,?)').bind(slug,user.id,parent_id||null,text).run();
 return json({id:r.meta.last_row_id});
}
export async function onRequestDelete({request,env}){
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{id}=await request.json().catch(()=>({}));
 await env.DB.prepare("UPDATE comments SET status='deleted' WHERE id=? AND (user_id=? OR ?='admin')").bind(id,user.id,user.role).run();
 return json({ok:true});
}
