import{json,sha256,cookie}from'../_lib.js';
export async function onRequestPost({request,env}){const t=cookie(request,'session');if(t)await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(await sha256(t)).run().catch(()=>{});return json({ok:true},200,{'set-cookie':'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'})}
