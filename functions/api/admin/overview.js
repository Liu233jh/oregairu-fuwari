import{json,currentUser,effectiveUser}from'../_lib.js';
import{avatarMap,avatarFields,displayNickname}from'../_profiles.js';
export async function onRequestGet({request,env}){
 const user=await currentUser(env,request).catch(()=>null);
 if(!user||user.role!=='admin')return json({error:'仅管理员'},403);
 try{
 const one=async(sql)=>{const r=await env.DB.prepare(sql).first();if(typeof r?.n!=='number')throw new Error('stats unavailable');return r.n;};
 const stats={
  users:await one('SELECT COUNT(*) n FROM users'),
  articles:await one("SELECT COUNT(*) n FROM articles WHERE status='published'"),
  drafts:await one("SELECT COUNT(*) n FROM articles WHERE status='draft'"),
  comments:await one("SELECT COUNT(*) n FROM comments WHERE status='visible'"),
  likes:await one('SELECT COUNT(*) n FROM likes'),
  favorites:await one('SELECT COUNT(*) n FROM favorites'),
 };
 const recentComments=(await env.DB.prepare(`SELECT c.id,c.user_id,c.target_id AS slug,c.body AS content,c.created_at,u.name AS nickname,u.email FROM comments c JOIN users u ON u.id=c.user_id WHERE c.status='visible' ORDER BY c.id DESC LIMIT 20`).all()).results;
 const recentUsers=(await env.DB.prepare(`SELECT id,name AS nickname,email,role FROM users ORDER BY id DESC LIMIT 20`).all()).results;
 const topLiked=(await env.DB.prepare(`SELECT post_slug AS slug,COUNT(*) n FROM likes GROUP BY post_slug ORDER BY n DESC LIMIT 10`).all()).results;
 const articles=(await env.DB.prepare(`SELECT slug,title,status,created_at FROM articles ORDER BY created_at DESC LIMIT 50`).all()).results;
 const avatars=await avatarMap(env,[...recentUsers.map(u=>u.id),...recentComments.map(c=>c.user_id)]);
 const withAvatar=(r,id)=>({...r,nickname:displayNickname(r.nickname),...(avatars.get(id)||avatarFields(id,null))});
 return json({stats,recentComments:recentComments.map(c=>withAvatar(c,c.user_id)),recentUsers:recentUsers.map(u=>withAvatar(effectiveUser(env,u),u.id)),topLiked,articles});
 }catch{return json({error:'站长后台暂时无法读取完整数据，请稍后重试。'},503);}
}
