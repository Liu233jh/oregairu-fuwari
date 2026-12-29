import{json,currentUser}from'../_lib.js';
import{ensure}from'../articles.js';
export async function onRequestGet({request,env}){
 const user=await currentUser(env,request).catch(()=>null);
 if(!user||user.role!=='admin')return json({error:'仅管理员'},403);
 await ensure(env);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS likes(post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id))').run();
 const one=async(sql)=>{try{return(await env.DB.prepare(sql).first())?.n||0}catch{return 0}};
 const stats={
  users:await one('SELECT COUNT(*) n FROM users'),
  articles:await one("SELECT COUNT(*) n FROM articles WHERE status='published'"),
  drafts:await one("SELECT COUNT(*) n FROM articles WHERE status='draft'"),
  comments:await one("SELECT COUNT(*) n FROM comments WHERE status='visible'"),
  likes:await one('SELECT COUNT(*) n FROM likes'),
  favorites:await one('SELECT COUNT(*) n FROM favorites'),
 };
 const recentComments=(await env.DB.prepare(`SELECT c.id,c.target_id AS slug,c.body AS content,c.created_at,u.name AS nickname,u.email FROM comments c JOIN users u ON u.id=c.user_id WHERE c.status='visible' ORDER BY c.id DESC LIMIT 20`).all()).results;
 const recentUsers=(await env.DB.prepare(`SELECT id,name AS nickname,email,role FROM users ORDER BY id DESC LIMIT 20`).all()).results;
 const topLiked=(await env.DB.prepare(`SELECT post_slug AS slug,COUNT(*) n FROM likes GROUP BY post_slug ORDER BY n DESC LIMIT 10`).all()).results;
 const articles=(await env.DB.prepare(`SELECT slug,title,status,created_at FROM articles ORDER BY created_at DESC LIMIT 50`).all()).results;
 return json({stats,recentComments,recentUsers,topLiked,articles});
}
