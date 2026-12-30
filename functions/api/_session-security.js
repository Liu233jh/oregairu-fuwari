import {sha256} from './_lib.js';
const hasAnyKey=env=>typeof env.ADMIN_MFA_KEY==='string'&&env.ADMIN_MFA_KEY.length>0;
const isMissingEnrollmentTable=error=>/no such table: (?:main\.)?admin_mfa\b/i.test(String(error?.message||error));
export const isMissingSecurityTable=error=>/no such table: (?:main\.)?(?:admin_mfa|auth_session_devices|admin_security_audit|admin_mfa_pending)\b/i.test(String(error?.message||error));
export async function securityState(env,userId,hash){
 return env.DB.prepare(`SELECT m.user_id,m.version,d.mfa_version,d.mfa_until,d.method,d.authenticated_at
  FROM users u LEFT JOIN admin_mfa m ON m.user_id=u.id
  LEFT JOIN auth_session_devices d ON d.session_id=? WHERE u.id=?`).bind(hash,userId).first();
}
export async function sessionAuthority(env,user,hash,emailVerified=1){
 if(!user||user.role!=='admin')return user;
 // Admin authorization follows the persistent enrollment record, not a flag
 // in the browser, login response, or optional environment secret.
 const restricted=extra=>({...user,role:'user',adminEligible:true,...extra});
 if(emailVerified!==1)return restricted({adminEmailVerificationRequired:true});
 try{
  const state=await securityState(env,user.id,hash);
  if(!state)return restricted({adminSecurityUnavailable:true});
  if(!state.version)return {...user,adminEligible:true,adminMfaEnrolled:false};
  if(state.mfa_version===state.version&&Number(state.mfa_until)>Math.floor(Date.now()/1000))
   return {...user,adminEligible:true,adminMfaEnrolled:true};
  return restricted({adminMfaRequired:true,adminMfaEnrolled:true});
 }catch(error){
  // Compatibility only for pre-migration deployments with no MFA key. A
  // configured key or any non-schema error never yields privileged access.
  if(!hasAnyKey(env)&&isMissingEnrollmentTable(error))return user;
  return restricted({adminSecurityUnavailable:true});
 }
}
export function deviceLabel(agent=''){
 // Store coarse display metadata, never the original complete user-agent/IP.
 const platform=/iPhone|iPad|iPod/i.test(agent)?'iOS/iPadOS':/Android/i.test(agent)?'Android':/Windows/i.test(agent)?'Windows':/Macintosh|Mac OS/i.test(agent)?'macOS':/Linux/i.test(agent)?'Linux':'其他系统';
 const browser=/Edg\//i.test(agent)?'Edge':/CriOS|Chrome\//i.test(agent)?'Chrome':/Firefox|FxiOS/i.test(agent)?'Firefox':/Safari/i.test(agent)?'Safari':'浏览器';
 return platform+' · '+browser;
}
export const publicDeviceId=hash=>sha256('spring-session-device-v1:'+hash);
export async function recordDevice(env,hash,method,request){
 try{
  await env.DB.prepare(`INSERT INTO auth_session_devices(session_id,method,label,authenticated_at)
   SELECT id,?,?,? FROM sessions WHERE id=? AND expires_at>datetime('now')
   ON CONFLICT(session_id) DO NOTHING`).bind(method,deviceLabel(request.headers.get('user-agent')||''),Math.floor(Date.now()/1000),hash).run();
 }catch(error){if(!isMissingSecurityTable(error))throw error}
}
export async function auditSecurity(env,actor,event,target=''){
 // Only callsites supply a normalized action and optional bounded identifier.
 // Never record raw request bodies, session credentials or secret material.
 if(!Number.isSafeInteger(actor)||actor<1||!/^[-a-z.]{1,80}$/.test(event))return false;
 try{
  await env.DB.prepare('INSERT INTO admin_security_audit(actor_user_id,event,target) SELECT id,?,? FROM users WHERE id=?').bind(event,String(target).slice(0,120),actor).run();
  return true;
 }catch{return false}
}
// The privileged mutation and its audit row commit together after migration.
// An old database without the additive audit table may use the legacy write
// path only after the original D1 batch has rolled back on the missing table.
export async function auditMutation(env,actor,statement,event,target=''){
 try{
  const results=await env.DB.batch([statement,env.DB.prepare(`INSERT INTO admin_security_audit(actor_user_id,event,target)
   SELECT id,?,? FROM users WHERE id=? AND changes()>0`).bind(event,String(target).slice(0,120),actor)]);
  return results[0];
 }catch(error){
  if(!hasAnyKey(env)&&isMissingSecurityTable(error)){
   try{await env.DB.prepare('SELECT 1 FROM admin_mfa LIMIT 1').first();}catch(schemaError){if(isMissingEnrollmentTable(schemaError))return statement.run();throw schemaError;}
  }
  throw error;
 }
}
