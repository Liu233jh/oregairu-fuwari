import {json,rand,sha256,canonicalEmail,validEmail,sameOrigin,readJson,effectiveUser,configuredSecret} from '../_lib.js';
import {rateLimit,pruneAuthRecords} from '../_rate.js';
import {sessionAuthority,recordDevice,auditSecurity} from '../_session-security.js';
import {validPassword,verifyPassword,ADMIN_PASSWORD_MIN,adminPasswordRequired} from './_password.js';
const failed=()=>json({error:'邮箱或密码不正确。如果还未注册，请先免费注册；忘记密码请使用邮箱验证码或找回密码。'},401);
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:'bad origin'},403);
 const body=await readJson(request,8192),email=canonicalEmail(body?.email),password=body?.password;
 if(!validEmail(email)||!validPassword(password))return failed();
 if(!configuredSecret(env.CODE_PEPPER))return json({error:'登录服务暂不可用'},503);
 try{
  const ip=request.headers.get('cf-connecting-ip')||'';
  const now=Math.floor(Date.now()/1000);
  const limited=seconds=>{const retryAfter=seconds-now%seconds;return json({error:'密码尝试次数较多，约 '+Math.ceil(retryAfter/60)+' 分钟后可再试，或立即使用邮箱验证码登录。',reason:'password_rate_limited',retryAfter},429,{'retry-after':String(retryAfter)})};
  if(!await rateLimit(env,'password-ip',ip,60,600,now))return limited(600);
  if(!await rateLimit(env,'password-email',email,20,900,now))return limited(900);
  const [, ,accountRows]=await pruneAuthRecords(env,now,[env.DB.prepare('SELECT id,email,name AS nickname,role,password_hash,email_verified FROM users WHERE lower(email)=? AND (SELECT count(*) FROM users WHERE lower(email)=?)=1').bind(email,email)]);
  const account=accountRows?.results?.[0]??null;
  const valid=await verifyPassword(password,account?.password_hash,env.CODE_PEPPER);
  if(!valid||!account||account.email_verified!==1)return failed();
  // Short ordinary passwords remain valid hashes, but if the account is
  // subsequently made an administrator they cannot mint an admin session.
  // The existing uniform failure directs the user to email OTP/reset.
  const shortForAdmin=!validPassword(password,ADMIN_PASSWORD_MIN);
  if(shortForAdmin&&adminPasswordRequired(env,account.email,account.role))return failed();
  const guardShortDatabaseRole=shortForAdmin&&typeof env.ADMIN_EMAIL!=='string'?1:0;
  const token=rand(32),sid=await sha256(token);
  // A concurrent password reset cannot let an old hash create a fresh session.
  const inserted=await env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) SELECT ?,id,datetime('now','+30 days') FROM users WHERE id=? AND password_hash=? AND email_verified=1 AND (?=0 OR COALESCE(role,'')<>'admin')").bind(sid,account.id,account.password_hash,guardShortDatabaseRole).run();
  if(inserted.meta?.changes!==1)return failed();
  const {id,email:address,nickname,role}=account;
  await recordDevice(env,sid,'password',request);
  const roleUser=effectiveUser(env,{id,email:address,nickname,role});
  if(roleUser.role==='admin')await auditSecurity(env,id,'session.password-login');
  return json({user:await sessionAuthority(env,roleUser,sid,account.email_verified)},200,{'set-cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`});
 }catch{return json({error:'登录服务暂不可用，请使用邮箱验证码登录或稍后再试。'},503);}
}
