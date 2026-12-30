import {json,cookie,sha256,rand,sameOrigin,readJson,currentUser,configuredSecret} from '../_lib.js';
import {rateLimit} from '../_rate.js';
import {auditSecurity,publicDeviceId,securityState} from '../_session-security.js';
import {verifyPassword,validPassword,ADMIN_PASSWORD_MIN} from './_password.js';
import {adminKey,hasAdminKey,newSecret,newRecoveryCodes,encryptSecret,decryptSecret,recoveryHash,recoveryList,matchingStep,equal} from './_admin-security.js';

const unavailable=()=>json({error:'安全服务暂不可用，请稍后重试或联系站长。'},503);
const login=()=>json({error:'请先登录。'},401);
const forbidden=()=>json({error:'当前会话未取得此操作所需的管理员权限。'},403);
const notConfigured=()=>json({error:'管理员安全尚未完成服务端配置，原管理员权限不受影响。'},503);
const MFA_TTL=12*60*60, FRESH_EMAIL=10*60;
const epoch=()=>Math.floor(Date.now()/1000);
const changed=result=>Number(result?.meta?.changes)>0;
function hostLabel(request){return new URL(request.url).hostname==='preview.oregairu.top'?'春物体验服':'春物'}
async function identity(env,request){
 const token=cookie(request,'session');
 if(!token||!/^[0-9a-f]{64}$/.test(token))return null;
 const hash=await sha256(token),user=await currentUser(env,request);
 if(!user)return null;
 const isAdmin=user.role==='admin'||user.adminEligible===true;
 return {user,hash,isAdmin,elevated:user.role==='admin',pending:!!user.adminMfaRequired};
}
async function deviceRows(env,identity){
 const {results}=await env.DB.prepare(`SELECT s.id,CASE WHEN d.authenticated_at>0 THEN d.authenticated_at ELSE NULL END AS created_at,s.expires_at,d.label,d.method,d.mfa_until,d.mfa_version
  FROM sessions s LEFT JOIN auth_session_devices d ON d.session_id=s.id
  WHERE s.user_id=? AND s.expires_at>datetime('now') ORDER BY CASE WHEN s.id=? THEN 0 ELSE 1 END,d.authenticated_at DESC,s.expires_at DESC,s.id LIMIT 100`).bind(identity.user.id,identity.hash).all();
 return results||[];
}
async function presentDevices(env,identity){
 const rows=await deviceRows(env,identity);
 return Promise.all(rows.map(async r=>({id:await publicDeviceId(r.id),current:r.id===identity.hash,
  createdAt:r.created_at,expiresAt:r.expires_at,label:r.label||'旧会话 · 未记录设备',method:r.method||'legacy'})));
}
async function adminState(env,identity){
 if(!identity.isAdmin)return null;
 return securityState(env,identity.user.id,identity.hash);
}
async function auditLog(env,identity){
 const {results}=await env.DB.prepare('SELECT id,event,target,created_at AS createdAt FROM admin_security_audit WHERE actor_user_id=? ORDER BY id DESC LIMIT 50').bind(identity.user.id).all();
 return results||[];
}
export async function onRequestGet({env,request}){
 try {
  const ident=await identity(env,request);if(!ident)return login();
  const state=await adminState(env,ident);
  const enrolled=Boolean(state?.version);
  const freshEmail=state?.method==='email'&&epoch()-Number(state?.authenticated_at)<=FRESH_EMAIL&&epoch()>=Number(state?.authenticated_at);
  const usable=(!ident.isAdmin||ident.elevated)&&!ident.user.adminSecurityUnavailable&&!ident.user.adminEmailVerificationRequired;
  const devices=usable?await presentDevices(env,ident):[];
  const total=usable?(await env.DB.prepare("SELECT count(*) AS n FROM sessions WHERE user_id=? AND expires_at>datetime('now')").bind(ident.user.id).first())?.n||0:0;
  const item=ident.isAdmin&&ident.elevated&&enrolled?await env.DB.prepare('SELECT recovery_hashes FROM admin_mfa WHERE user_id=?').bind(ident.user.id).first():null;
  return json({userId:ident.user.id,admin:ident.isAdmin,enrolled,enrollmentVersion:state?.version||null,verified:ident.elevated,configured:hasAdminKey(env),
   emailReauth:freshEmail,securityUnavailable:!!ident.user.adminSecurityUnavailable,
   deviceManagement:usable,total,devices,recoveryRemaining:item?recoveryList(item).length:null,
   audit:ident.isAdmin&&ident.elevated?await auditLog(env,ident):[]});
 }catch(error){return unavailable()}
}
async function grant(env,ident,version){
 // A reset/revocation that wins the race never recreates a deleted session.
 const result=await env.DB.prepare(`UPDATE auth_session_devices SET mfa_version=?,mfa_until=?
  WHERE session_id=? AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now'))
  AND EXISTS(SELECT 1 FROM admin_mfa WHERE user_id=? AND version=?)`)
  .bind(version,epoch()+MFA_TTL,ident.hash,ident.hash,ident.user.id,ident.user.id,version).run();
 return changed(result);
}
async function ensureDevice(env,ident){
 // Sessions established before migration have no metadata. Verification
 // can create a legacy display record but enrollment still requires fresh email.
 await env.DB.prepare(`INSERT INTO auth_session_devices(session_id,method,label,authenticated_at)
  SELECT id,'password','旧会话 · 未记录设备',0 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now')
  ON CONFLICT(session_id) DO NOTHING`).bind(ident.hash,ident.user.id).run();
}
async function rateMfa(env,ident,request){
 if(!configuredSecret(env.CODE_PEPPER))return false;
 const ip=request.headers.get('cf-connecting-ip')||'';
 return await rateLimit(env,'admin-mfa-account',String(ident.user.id),12,600)&&await rateLimit(env,'admin-mfa-ip',ip,30,600);
}
function limited(){return json({error:'安全验证尝试次数较多，请稍候再试。'},429,{'retry-after':'600'})}
async function beginEnrollment(env,ident,request,body,state){
 if(!ident.elevated||!ident.isAdmin)return forbidden();
 if(!hasAdminKey(env))return notConfigured();
 if(!state||state.method!=='email'||Number(state.authenticated_at)>epoch()||epoch()-Number(state.authenticated_at)>FRESH_EMAIL)
  return json({error:'请先退出并使用邮箱验证码重新登录，再回来绑定；已绑定的站长还须完成二次验证。',reason:'fresh_email_required'},409);
 if(!await rateMfa(env,ident,request))return limited();
 const account=await env.DB.prepare('SELECT password_hash,email_verified FROM users WHERE id=?').bind(ident.user.id).first();
 if(!configuredSecret(env.CODE_PEPPER)||account?.email_verified!==1||!validPassword(body.password,ADMIN_PASSWORD_MIN)||!await verifyPassword(body.password,account?.password_hash,env.CODE_PEPPER)){
  await auditSecurity(env,ident.user.id,'mfa.enrollment-denied');
  return json({error:'密码核对失败。请使用站长密码，或先完成安全的邮箱密码重置。'},400);
 }
 const version=rand(16),secret=newSecret(),codes=newRecoveryCodes(),uid=ident.user.id,key=adminKey(env);
 const encrypted=await encryptSecret(secret,key,uid,version);
 const hashes=JSON.stringify(await Promise.all(codes.map(code=>recoveryHash(code,key,uid,version))));
 const expires=epoch()+FRESH_EMAIL;
 // New binding/reset never modifies the active factor until a valid TOTP is
 // confirmed and the recovery codes have been saved. Pending state is session bound.
 const inserted=await env.DB.prepare(`INSERT INTO admin_mfa_pending(user_id,session_id,version,base_version,encrypted_secret,recovery_hashes,expires_at)
  SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now'))
  ON CONFLICT(user_id) DO UPDATE SET session_id=excluded.session_id,version=excluded.version,base_version=excluded.base_version,
   encrypted_secret=excluded.encrypted_secret,recovery_hashes=excluded.recovery_hashes,expires_at=excluded.expires_at`)
  .bind(uid,ident.hash,version,state.version||null,encrypted,hashes,expires,ident.hash,uid).run();
 if(!changed(inserted))return login();
 await auditSecurity(env,uid,'mfa.enrollment-started');
 const issuer=hostLabel(request);
 return json({enrollmentId:version,secret,recoveryCodes:codes,expiresAt:expires,
  authenticatorUri:'otpauth://totp/'+encodeURIComponent(issuer+':'+ident.user.email)+'?secret='+secret+'&issuer='+encodeURIComponent(issuer)+'&algorithm=SHA1&digits=6&period=30'});
}
async function finishEnrollment(env,ident,request,body,state){
 if(!ident.isAdmin||!ident.elevated)return forbidden();
 if(!hasAdminKey(env))return unavailable();
 if(body.savedRecoveryCodes!==true||!/^[0-9a-f]{32}$/.test(body.enrollmentId||''))return json({error:'请确认已离线保存恢复码，并重新开始有效的绑定步骤。'},400);
 if(!await rateMfa(env,ident,request))return limited();
 const uid=ident.user.id,now=epoch(),id=body.enrollmentId;
 const pending=await env.DB.prepare('SELECT * FROM admin_mfa_pending WHERE user_id=? AND session_id=? AND version=? AND expires_at>?').bind(uid,ident.hash,id,now).first();
 const currentVersion=state?.version||null;
 if(!pending||pending.base_version!==currentVersion)return json({error:'绑定已超时或状态已变化，请重新开始。'},409);
 const secret=await decryptSecret(pending.encrypted_secret,adminKey(env),uid,id);
 const step=await matchingStep(secret,body.code,now);
 if(step<0){await auditSecurity(env,uid,'mfa.enrollment-denied');return json({error:'身份验证器代码不正确，请核对设备时间。'},400)}
 // Transaction: conditional upsert version, grant only the confirming session
 // with the new version, then remove the pending row. Old grants become unusable.
 const statements=[
  env.DB.prepare(`INSERT INTO admin_mfa(user_id,version,encrypted_secret,recovery_hashes,last_totp_step,enrolled_at)
   SELECT p.user_id,p.version,p.encrypted_secret,p.recovery_hashes,?,? FROM admin_mfa_pending p
   JOIN sessions s ON s.id=p.session_id AND s.user_id=p.user_id AND s.expires_at>datetime('now')
   WHERE p.user_id=? AND p.session_id=? AND p.version=? AND p.expires_at>?
   AND ( (p.base_version IS NULL AND NOT EXISTS(SELECT 1 FROM admin_mfa WHERE user_id=p.user_id))
     OR EXISTS(SELECT 1 FROM admin_mfa m JOIN auth_session_devices d ON d.session_id=p.session_id
       WHERE m.user_id=p.user_id AND m.version=p.base_version AND d.mfa_version=m.version AND d.mfa_until>?))
   ON CONFLICT(user_id) DO UPDATE SET version=excluded.version,encrypted_secret=excluded.encrypted_secret,
     recovery_hashes=excluded.recovery_hashes,last_totp_step=excluded.last_totp_step,enrolled_at=excluded.enrolled_at
   WHERE admin_mfa.version=?`).bind(step,now,uid,ident.hash,id,now,now,currentVersion),
  env.DB.prepare(`UPDATE auth_session_devices SET mfa_version=?,mfa_until=? WHERE session_id=? AND EXISTS(
   SELECT 1 FROM admin_mfa m JOIN admin_mfa_pending p ON p.user_id=m.user_id AND p.version=m.version
   WHERE m.user_id=? AND m.version=? AND p.session_id=? AND p.expires_at>?)`).bind(id,now+MFA_TTL,ident.hash,uid,id,ident.hash,now),
  env.DB.prepare('DELETE FROM admin_mfa_pending WHERE user_id=? AND session_id=? AND version=? AND EXISTS(SELECT 1 FROM admin_mfa WHERE user_id=? AND version=?)').bind(uid,ident.hash,id,uid,id),
  env.DB.prepare(`INSERT INTO admin_security_audit(actor_user_id,event) SELECT user_id,'mfa.enrolled'
   FROM admin_mfa WHERE user_id=? AND version=? AND NOT EXISTS(SELECT 1 FROM admin_mfa_pending WHERE user_id=? AND version=?)`).bind(uid,id,uid,id)
 ];
 const results=await env.DB.batch(statements);
 if(!changed(results[0])||!changed(results[1]))return json({error:'未能完成绑定，状态可能已经变化；请刷新后核对。'},409);
 return json({ok:true,userId:uid,enrolled:true,verified:true});
}
async function verifyFactor(env,ident,request,body,state){
 if(!ident.isAdmin||!state?.version)return forbidden();
 if(!hasAdminKey(env))return unavailable();
 if(!await rateMfa(env,ident,request))return limited();
 const uid=ident.user.id,mfa=await env.DB.prepare('SELECT * FROM admin_mfa WHERE user_id=? AND version=?').bind(uid,state.version).first();
 if(!mfa)return forbidden();
 await ensureDevice(env,ident);
 let accepted=false,recovery=false;
 if(body.action==='recovery'){
  const hash=await recoveryHash(body.code,adminKey(env),uid,mfa.version);
  const list=recoveryList(mfa);
  const at=hash?list.findIndex(x=>equal(x,hash)):-1;
  if(at>=0){
   const updated=JSON.stringify(list.filter((_,i)=>i!==at));
   accepted=changed(await env.DB.prepare('UPDATE admin_mfa SET recovery_hashes=? WHERE user_id=? AND version=? AND recovery_hashes=? AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime(\'now\'))').bind(updated,uid,mfa.version,mfa.recovery_hashes,ident.hash,uid).run());
   recovery=accepted;
  }
 }else{
  const secret=await decryptSecret(mfa.encrypted_secret,adminKey(env),uid,mfa.version);
  const step=await matchingStep(secret,body.code);
  if(step>=0&&step>Number(mfa.last_totp_step))
   accepted=changed(await env.DB.prepare(`UPDATE admin_mfa SET last_totp_step=? WHERE user_id=? AND version=? AND last_totp_step<?
    AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime('now'))`).bind(step,uid,mfa.version,step,ident.hash,uid).run());
 }
 if(!accepted){await auditSecurity(env,uid,'mfa.verification-denied');return json({error:'验证未通过，代码可能错误、已使用或过期。'},400)}
 if(!await grant(env,ident,mfa.version))return login();
 await auditSecurity(env,uid,recovery?'mfa.recovery-used':'mfa.verified');
 return json({ok:true,userId:uid,enrolled:true,verified:true,recoveryUsed:recovery});
}
async function revoke(env,ident,body){
 if(ident.isAdmin&&!ident.elevated)return forbidden();
 const uid=ident.user.id;
 let result;
 if(body.action==='revoke-others'){
  result=await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(uid,ident.hash).run();
 }else{
  if(typeof body.deviceId!=='string'||!/^[a-f0-9]{64}$/.test(body.deviceId))return json({error:'设备参数不正确。'},400);
  const devices=await deviceRows(env,ident);
  let found;for(const r of devices)if(await publicDeviceId(r.id)===body.deviceId){found=r.id;break}
  if(!found||found===ident.hash)return json({error:'设备不存在或是当前会话；请在账号菜单退出当前设备。'},404);
  result=await env.DB.prepare('DELETE FROM sessions WHERE id=? AND user_id=? AND id<>?').bind(found,uid,ident.hash).run();
 }
 if(ident.isAdmin)await auditSecurity(env,uid,body.action==='revoke-others'?'session.revoke-others':'session.revoke-one');
 return json({ok:true,revoked:result.meta?.changes||0});
}
export async function onRequestPost({env,request}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 if(Number(request.headers.get('content-length')||0)>8192)return json({error:'请求内容过长。'},413);
 try{
  const ident=await identity(env,request);if(!ident)return login();
  const body=await readJson(request,8192);if(!body)return json({error:'请求格式不正确。'},400);
  if(ident.user.adminSecurityUnavailable||ident.user.adminEmailVerificationRequired)return forbidden();
  if(['revoke-one','revoke-others'].includes(body.action))return revoke(env,ident,body);
  if(!ident.isAdmin)return forbidden();
  const state=await adminState(env,ident);if(!state)return unavailable();
  if(body.action==='begin-enroll')return beginEnrollment(env,ident,request,body,state);
  if(body.action==='confirm-enroll')return finishEnrollment(env,ident,request,body,state);
  if(body.action==='verify'||body.action==='recovery')return verifyFactor(env,ident,request,body,state);
  return json({error:'未知安全操作。'},400);
 }catch{return unavailable()}
}
