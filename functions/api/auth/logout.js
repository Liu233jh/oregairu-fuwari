import {json,sha256,cookie,sameOrigin,currentUser} from '../_lib.js';
import {auditSecurity} from '../_session-security.js';
export async function onRequestPost({request,env}) {
  if (!sameOrigin(request)) return json({error:'bad origin'},403);
  const token = cookie(request,'session');
  if (token) {
    try { const user=await currentUser(env,request).catch(()=>null); await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(await sha256(token)).run(); if(user&&(user.role==='admin'||user.adminEligible))await auditSecurity(env,user.id,'session.logout'); }
    catch { return json({error:'退出失败，请重试'},503); }
  }
  return json({ok:true},200,{'set-cookie':'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
}
