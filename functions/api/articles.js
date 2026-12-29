import{json}from'./_lib.js';
export async function ensure(env){await env.DB.prepare(`CREATE TABLE IF NOT EXISTS articles(id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT UNIQUE,title TEXT,description TEXT,content TEXT,tags TEXT,status TEXT DEFAULT 'published',created_at INTEGER DEFAULT (unixepoch()))`).run()}
export async function onRequestGet({request,env}){await ensure(env);const slug=new URL(request.url).searchParams.get('slug');
 if(slug){const a=await env.DB.prepare(`SELECT * FROM articles WHERE slug=? AND status='published'`).bind(slug).first();return a?json({article:a}):json({error:'not found'},404)}
 const{results}=await env.DB.prepare(`SELECT slug,title,description,tags,created_at FROM articles WHERE status='published' ORDER BY created_at DESC LIMIT 100`).all();return json({articles:results})}
