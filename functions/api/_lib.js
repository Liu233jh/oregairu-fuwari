export const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store',...h}});
export async function sha256(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
export const rand=(n=32)=>[...crypto.getRandomValues(new Uint8Array(n))].map(x=>x.toString(16).padStart(2,'0')).join('');
export function cookie(req,name){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim().split('=')).find(x=>x[0]===name)?.[1]}
export const adminEmails=env=>(env.ADMIN_EMAIL||'2985773121@qq.com').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
export async function currentUser(env,req){const t=cookie(req,'session');if(!t)return null;const h=await sha256(t);const u=await env.DB.prepare(`SELECT u.id,u.email,u.name AS nickname,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now')`).bind(h).first();if(u&&adminEmails(env).includes((u.email||'').toLowerCase())&&u.role!=='admin'){u.role='admin';await env.DB.prepare(`UPDATE users SET role='admin' WHERE id=?`).bind(u.id).run().catch(()=>{})}return u}
export function sameOrigin(req){const o=req.headers.get('origin');return !o||new URL(o).host===new URL(req.url).host}
export const validEmail=e=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e||'');
