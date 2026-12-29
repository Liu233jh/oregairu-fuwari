import{json,currentUser,sameOrigin}from'./_lib.js';
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const user=await currentUser(env,request);if(!user)return json({error:'先登录'},401);
 const{slug,type}=await request.json().catch(()=>({}));
 const table=type==='favorite'?'favorites':'likes';
 const ex=await env.DB.prepare(`SELECT 1 FROM ${table} WHERE post_slug=? AND user_id=?`).bind(slug,user.id).first();
 if(ex)await env.DB.prepare(`DELETE FROM ${table} WHERE post_slug=? AND user_id=?`).bind(slug,user.id).run();
 else await env.DB.prepare(`INSERT INTO ${table} VALUES(?,?)`).bind(slug,user.id).run();
 return json({active:!ex});
}
