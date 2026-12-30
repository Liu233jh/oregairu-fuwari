import {json,currentUser,effectiveUser,adminEmails,canonicalEmail,validEmail,cookie,sha256,sameOrigin,readJson,configuredSecret,rand} from '../_lib.js';
import {avatarFields,displayNickname} from '../_profiles.js';
import {adminKey,hasAdminKey,decryptSecret,matchingStep} from '../auth/_admin-security.js';
import {rateLimit} from '../_rate.js';
import {accountCleanup} from '../_account-cleanup.js';

const PAGE=20, reasons=new Set(['spam','abuse','request','duplicate','other']);
const fail=(error,status,extra={})=>json({error,...extra},status);
const forbidden=()=>fail('仅管理员可管理用户。',403);
const unavailable=()=>fail('暂时无法读取或确认操作结果，请刷新核对，不要重复删除。',503);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const protectedAccount=(env,row,actorId)=>row.id===actorId||row.role==='admin'||adminEmails(env).has(canonicalEmail(row.email));
const changed=r=>Number(r?.meta?.changes)===1;

export async function onRequestGet({request,env}){
 try{
  const actor=await currentUser(env,request);
  if(actor?.role!=='admin')return forbidden();
  const url=new URL(request.url);
  const q=(url.searchParams.get('q')||'').trim().toLowerCase();
  const before=url.searchParams.get('before');
  if(q.length>80||(before!==null&&(!/^\d+$/.test(before)||!positive(Number(before)))))return fail('搜索参数不正确。',400);
  let sql=`SELECT u.id,u.email,u.name AS nickname,u.role,u.email_verified,u.created_at,p.avatar_key,p.avatar_version
    FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id WHERE 1=1`;
  const args=[];
  if(q){sql+=' AND (instr(lower(u.email),?)>0 OR instr(lower(COALESCE(u.name,\'\')),?)>0 OR CAST(u.id AS TEXT)=?)';args.push(q,q,q);}
  if(before!==null){sql+=' AND u.id<?';args.push(Number(before));}
  sql+=' ORDER BY u.id DESC LIMIT ?';args.push(PAGE+1);
  const {results}=await env.DB.prepare(sql).bind(...args).all();
  const page=results.slice(0,PAGE);
  return json({actorId:actor.id,mfaReady:actor.adminMfaEnrolled===true&&hasAdminKey(env),
   users:page.map(r=>({id:r.id,email:r.email,nickname:displayNickname(r.nickname),role:effectiveUser(env,r).role,
     verified:r.email_verified===1,createdAt:r.created_at,protected:protectedAccount(env,r,actor.id),...avatarFields(r.id,r)})),
   nextBefore:results.length>PAGE?page.at(-1).id:null});
 }catch{return unavailable()}
}

export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return fail('请求来源不合法。',403);
 try{
  const actor=await currentUser(env,request);
  if(actor?.role!=='admin')return forbidden();
  if(actor.adminMfaEnrolled!==true||!hasAdminKey(env)||!configuredSecret(env.CODE_PEPPER))
   return fail('删除账号前必须开启并验证管理员二次验证。',403,{reason:'mfa_required'});
  const body=await readJson(request,2048);
  if(!body||body.action!=='delete'||!positive(body.targetId)||!positive(body.expectedActorId)||body.confirmation!=='删除账号'||!reasons.has(body.reason))
   return fail('请核对目标、选择删除原因并准确输入“删除账号”。',400);
  if(body.expectedActorId!==actor.id)return fail('当前登录账号已变化，未进行删除。',409);
  if(typeof body.code!=='string'||!/^\d{6}$/.test(body.code))return fail('请输入验证器最新的 6 位动态验证码。',400);
  const targetEmail=canonicalEmail(body.expectedEmail);
  if(!validEmail(targetEmail))return fail('目标邮箱参数不正确。',400);
  const db=env.DB,id=body.targetId;
  const target=await db.prepare('SELECT id,email,role FROM users WHERE id=?').bind(id).first();
  if(!target)return fail('该账号已不存在，请刷新列表。',404);
  if(protectedAccount(env,target,actor.id))return fail('不能删除自己、已授权或曾标记为管理员的账号。',403);
  if(canonicalEmail(target.email)!==targetEmail)return fail('目标资料已变化，请刷新重新确认。',409);
  const token=cookie(request,'session'),hash=await sha256(token);
  const now=Math.floor(Date.now()/1000),ip=request.headers.get('cf-connecting-ip')||'';
  if(!await rateLimit(env,'admin-mfa-account',String(actor.id),12,600,now)||!await rateLimit(env,'admin-mfa-ip',ip,30,600,now))
   return fail('安全验证尝试次数较多，请稍候再试。',429);
  const mfa=await db.prepare('SELECT version,encrypted_secret,last_totp_step FROM admin_mfa WHERE user_id=?').bind(actor.id).first();
  if(!mfa)return forbidden();
  const secret=await decryptSecret(mfa.encrypted_secret,adminKey(env),actor.id,mfa.version);
  const step=await matchingStep(secret,body.code,now);
  if(step<0||step<=Number(mfa.last_totp_step))return fail('验证码错误、已使用或过期，请输入下一组动态码。',400);
  // The fresh code is consumed only inside the same transaction that claims
  // this exact deletion. No client-visible token or grant survives the request.
  // Revalidate session, enrolled version, elevated period, actual account
  // authority and target uniqueness in SQL before any destructive statement.
  const marker='user:'+id+':'+body.reason+':'+rand(16);
  const auditTarget='user:'+id+':'+body.reason;
  const gate="EXISTS(SELECT 1 FROM admin_security_audit WHERE actor_user_id=? AND event='user.deleted' AND target=?)";
  const guarded=(sql,...args)=>db.prepare(sql+' AND '+gate).bind(...args,actor.id,marker);
  const assertNone=(condition,...args)=>db.prepare("INSERT INTO admin_security_audit(actor_user_id,event,target) SELECT ?,NULL,'' WHERE "+gate+" AND ("+condition+")").bind(actor.id,actor.id,marker,...args);
  const beforeUserDelete=[
   guarded('DELETE FROM account_deletion_codes WHERE user_id=?',id),
   assertNone('EXISTS(SELECT 1 FROM account_deletion_codes WHERE user_id=?)',id)
  ];
  const cleanup=await accountCleanup({db,id,email:targetEmail,guarded,assertNone,beforeUserDelete});
  const requireRawRole=typeof env.ADMIN_EMAIL!=='string';
  const ops=[
   db.prepare(`UPDATE admin_mfa SET last_totp_step=? WHERE user_id=? AND version=? AND last_totp_step<?
     AND ? BETWEEN CAST(unixepoch()/30 AS INTEGER)-1 AND CAST(unixepoch()/30 AS INTEGER)+1
     AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id JOIN auth_session_devices d ON d.session_id=s.id
       WHERE s.id=? AND s.user_id=? AND s.expires_at>datetime('now') AND a.email_verified=1 AND lower(a.email)=?
       AND (?=0 OR a.role='admin') AND d.mfa_version=? AND d.mfa_until>unixepoch())
     AND EXISTS(SELECT 1 FROM users WHERE id=? AND id<>? AND lower(email)=? AND COALESCE(role,'')<>'admin')
     AND (SELECT COUNT(*) FROM users WHERE lower(email)=?)=1`)
    .bind(step,actor.id,mfa.version,step,step,hash,actor.id,canonicalEmail(actor.email),requireRawRole?1:0,mfa.version,id,actor.id,targetEmail,targetEmail),
   db.prepare("INSERT INTO admin_security_audit(actor_user_id,event,target) SELECT ?,'user.deleted',? WHERE changes()=1").bind(actor.id,marker),
   ...cleanup,
   // A no-op audit insertion must never be mistaken for a successful delete.
   // A failed postcondition aborts the whole batch, including code consumption.
   db.prepare("UPDATE admin_security_audit SET target=? WHERE actor_user_id=? AND event='user.deleted' AND target=?").bind(auditTarget,actor.id,marker)
  ];
  const result=await db.batch(ops);
  if(!changed(result[0])||!changed(result[1]))return fail('验证码已使用、会话或目标状态已变化，请刷新核对。',409);
  if(!changed(result.at(-3)))return unavailable();
  return json({ok:true,deleted:true,targetId:id,actorId:actor.id});
 }catch{return unavailable()}
}
