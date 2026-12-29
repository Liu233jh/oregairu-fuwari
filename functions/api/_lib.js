export const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json',...h}});
export async function sha256(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
export const rand=(n=32)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');
export function cookie(req,name){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim().split('=')).find(x=>x[0]===name)?.[1]}
export async function currentUser(env,req){const t=cookie(req,'session');if(!t)return null;const h=await sha256(t);return env.DB.prepare(`SELECT u.id,u.email,u.nickname,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.banned=0`).bind(h).first()}
export function sameOrigin(req){const o=req.headers.get('origin');return !o||new URL(o).host===new URL(req.url).host}
export const validEmail=e=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e||'');
