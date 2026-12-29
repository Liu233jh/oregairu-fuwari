import{json,currentUser,sameOrigin}from'../_lib.js';
import{ensure}from'../articles.js';
async function admin(env,req){const u=await currentUser(env,req);if(!u)return null;const owners=(env.ADMIN_EMAIL||'2985773121@qq.com').split(',').map(s=>s.trim());return(u.role==='admin'||owners.includes(u.email))?u:null}
export async function onRequestGet({request,env}){if(!await admin(env,request))return json({error:'仅管理员'},403);await ensure(env);const{results}=await env.DB.prepare(`SELECT * FROM articles ORDER BY created_at DESC`).all();return json({articles:results})}
export async function onRequestPost({request,env}){if(!sameOrigin(request))return json({error:'bad origin'},403);if(!await admin(env,request))return json({error:'仅管理员，请用站长邮箱登录'},403);await ensure(env);
 const{slug,title,description,content,tags,status}=await request.json().catch(()=>({}));
 if(!title?.trim()||!content?.trim())return json({error:'标题和正文必填'},400);
 const s=(slug||title).trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g,'-').replace(/^-|-$/g,'')||Date.now().toString();
 await env.DB.prepare(`INSERT INTO articles(slug,title,description,content,tags,status) VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,description=excluded.description,content=excluded.content,tags=excluded.tags,status=excluded.status`).bind(s,title.trim(),description||'',content,tags||'',status==='draft'?'draft':'published').run();
 return json({ok:true,slug:s,url:'/articles/?slug='+encodeURIComponent(s)})}
export async function onRequestDelete({request,env}){if(!await admin(env,request))return json({error:'仅管理员'},403);const{slug}=await request.json().catch(()=>({}));await env.DB.prepare(`DELETE FROM articles WHERE slug=?`).bind(slug).run();return json({ok:true})}
