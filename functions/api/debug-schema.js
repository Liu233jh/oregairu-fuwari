import{json}from'./_lib.js';
export async function onRequestGet({env}){const out={};for(const t of['users','sessions','login_codes']){try{out[t]=(await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results}catch(e){out[t]=String(e&&e.message||e)}}return json(out)}
