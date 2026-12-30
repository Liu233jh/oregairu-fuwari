import{json,currentUser,effectiveUser}from'../_lib.js';
import{avatarMap,avatarFields,displayNickname}from'../_profiles.js';
export async function onRequestGet({request,env}){
 const user=await currentUser(env,request).catch(()=>null);
 if(!user||user.role!=='admin')return json({error:'仅管理员'},403);
 try{
 // One D1 batch preserves a consistent snapshot and removes serial network reads.
 const queries=[
  "SELECT (SELECT COUNT(*) FROM users) users,(SELECT COUNT(*) FROM articles WHERE status='published') articles,(SELECT COUNT(*) FROM articles WHERE status='draft') drafts,(SELECT COUNT(*) FROM comments WHERE status='visible') comments,(SELECT COUNT(*) FROM likes) likes,(SELECT COUNT(*) FROM favorites) favorites",
  "SELECT c.id,c.user_id,c.target_id AS slug,c.body AS content,c.created_at,u.name AS nickname,u.email FROM comments c JOIN users u ON u.id=c.user_id WHERE c.status='visible' ORDER BY c.id DESC LIMIT 20",
  "SELECT id,name AS nickname,email,role FROM users ORDER BY id DESC LIMIT 20",
  "SELECT post_slug AS slug,COUNT(*) n FROM likes GROUP BY post_slug ORDER BY n DESC LIMIT 10",
  "SELECT slug,title,status,created_at FROM articles ORDER BY created_at DESC,id DESC LIMIT 50",
  "SELECT target_type,target_id AS slug,COUNT(*) n FROM favorites GROUP BY target_type,target_id ORDER BY n DESC,target_type,target_id LIMIT 10",
 ];
 const result=await env.DB.batch(queries.map(sql=>env.DB.prepare(sql)));
 if(result.length!==queries.length||result.some(r=>r.success===false||!Array.isArray(r.results)))throw Error('overview unavailable');
 const [statsRows,recentComments,recentUsers,topLiked,articles,topFavorites]=result.map(r=>r.results);
 const stats=statsRows[0];
 if(!stats||['users','articles','drafts','comments','likes','favorites'].some(k=>typeof stats[k]!=='number'))throw Error('stats unavailable');
 // avatarMap intentionally retains compatibility with databases that predate the profile migration.
 const avatars=await avatarMap(env,[...recentUsers.map(u=>u.id),...recentComments.map(c=>c.user_id)]);
 const withAvatar=(r,id)=>({...r,nickname:displayNickname(r.nickname),...(avatars.get(id)||avatarFields(id,null))});
 return json({viewerId:user.id,stats,recentComments:recentComments.map(c=>withAvatar(c,c.user_id)),recentUsers:recentUsers.map(u=>withAvatar(effectiveUser(env,u),u.id)),topLiked,articles,topFavorites});
 }catch{return json({error:'站长后台暂时无法读取完整数据，请稍后重试。'},503);}
}
