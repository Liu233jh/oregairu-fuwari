import{json}from'./_lib.js';
export async function onRequestGet({env}){const out={};for(const t of['users','sessions','login_codes','comments','likes','favorites','articles']){try{out[t]=(await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(r=>r.name)}catch(e){out[t]=String(e&&e.message||e)}}return json(out)}
