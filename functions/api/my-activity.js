import{json,currentUser}from'./_lib.js';
export async function onRequestGet({request,env}){
 const user=await currentUser(env,request).catch(()=>null);
 if(!user)return json({error:'游客模式：登录后查看个人中心',guest:true},401);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS likes(post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id))').run().catch(()=>{});
 const q=async(sql,...b)=>{try{return(await env.DB.prepare(sql).bind(...b).all()).results||[]}catch{return[]}};
 const comments=await q(`SELECT c.id,c.target_id AS slug,c.body AS content,c.created_at,a.title,a.slug AS article_slug FROM comments c LEFT JOIN articles a ON a.slug=c.target_id WHERE c.user_id=? AND c.status='visible' ORDER BY c.id DESC LIMIT 100`,user.id);
 const likes=await q(`SELECT l.post_slug AS slug,a.title,a.slug AS article_slug FROM likes l LEFT JOIN articles a ON a.slug=l.post_slug WHERE l.user_id=? LIMIT 100`,user.id);
 const favorites=await q(`SELECT f.target_id AS slug,a.title,a.slug AS article_slug FROM favorites f LEFT JOIN articles a ON a.slug=f.target_id WHERE f.user_id=? AND f.target_type='post' LIMIT 100`,user.id);
 const link=r=>({...r,href:r.article_slug?'/articles/?slug='+encodeURIComponent(r.slug):'/posts/'+encodeURIComponent(r.slug)+'/'});
 return json({user,comments:comments.map(link),likes:likes.map(link),favorites:favorites.map(link)});
}
