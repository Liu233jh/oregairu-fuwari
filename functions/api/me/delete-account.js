// Recent identity proof for a destructive action: a dedicated OTP never accepted
// by login/password reset. No actual deletion on GET, request-code, or bad proof.
import {json,sha256,cookie,sameOrigin,configuredSecret,canonicalEmail,validEmail,adminEmails,rand} from '../_lib.js';
import {rateLimit} from '../_rate.js';
const OTP_TTL=600, MAX_ATTEMPTS=6, COOLDOWN=90, BODY_LIMIT=2048;
const CONFIRMATION='注销账号';
const fail=(error,status,extra={})=>json({error,...extra},status);
const gone=()=>fail('登录状态已变化，请重新登录。',401);
const restricted=()=>fail('站长账号不能自助注销；请先完成站点管理权交接。',403);
const unavailable=()=>fail('注销服务暂不可用，请稍后重试或联系站长。',503);
const expired=()=>fail('验证码已失效、已使用或来自另一登录会话，请重新获取。',400,{reason:'deletion_code_unavailable'});
const rateError=(retryAfter)=>json({error:'操作较频繁，请稍后再试。',reason:'deletion_rate_limited',retryAfter},429,{'retry-after':String(retryAfter)});
const withSession='EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND expires_at>datetime(\'now\'))';
const eligibleAccount="EXISTS(SELECT 1 FROM users WHERE id=? AND lower(email)=? AND email_verified=1 AND COALESCE(role,'')<>'admin') AND (SELECT COUNT(*) FROM users WHERE lower(email)=?)=1";
const allowance=(account,sessionHash)=>[sessionHash,account.id,account.id,account.email,account.email];
const changes=r=>r?.meta?.changes===1;

async function boundedJson(req){
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return {response:fail('请求格式不正确。',400)};
 const tooBig=()=>({response:fail('请求内容过长。',413)});
 if(Number(req.headers.get('content-length'))>BODY_LIMIT)return tooBig();
 if(!req.body)return {response:fail('请求格式不正确。',400)};
 try{
  const reader=req.body.getReader(),decoder=new TextDecoder();
  let text='',size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>BODY_LIMIT){try{await reader.cancel()}catch{}return tooBig()}text+=decoder.decode(value,{stream:true});}
  const data=JSON.parse(text+decoder.decode());
  if(data&&typeof data==='object'&&!Array.isArray(data))return {data};
 }catch{}
 return {response:fail('请求格式不正确。',400)};
}
async function identity(env,request){
 const token=cookie(request,'session');
 if(!token||!(/^[a-f0-9]{64}$/).test(token))return {response:gone()};
 const sessionHash=await sha256(token);
 const row=await env.DB.prepare("SELECT u.id,u.email,u.role,u.email_verified FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now')").bind(sessionHash).first();
 if(!row)return {response:gone()};
 // Be conservative: an account with either an effective admin role OR
 // historical DB admin marking must be handed off explicitly by the operator.
 if(row.role==='admin'||adminEmails(env).has(canonicalEmail(row.email)))return {response:restricted()};
 if(row.email_verified!==1||!validEmail(canonicalEmail(row.email)))return {response:fail('请联系站长核对并验证账号邮箱。',403)};
 const account={id:row.id,email:canonicalEmail(row.email)};
 const n=await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE lower(email)=?').bind(account.email).first();
 if(n?.n!==1)return {response:fail('存在邮箱账号冲突，请联系站长核对；未进行注销。',409)};
 return {account,sessionHash};
}
async function codeHash(env,account,sessionHash,code){
 return sha256(JSON.stringify(['oregairu/delete-account/v1',account.id,account.email,sessionHash,code,env.CODE_PEPPER]));
}
function randomCode(){
 let v;do{v=crypto.getRandomValues(new Uint32Array(1))[0]}while(v>=4294000000);
 return String(v%1_000_000).padStart(6,'0');
}
async function issue(env,request,account,sessionHash,now,ip){
 if(!configuredSecret(env.RESEND_API_KEY)||!configuredSecret(env.MAIL_FROM))return unavailable();
 const {id,email}=account;
 if(!await rateLimit(env,'delete-request-ip',ip,20,3600,now)||
    !await rateLimit(env,'delete-request-user',String(id),12,3600,now))return rateError(3600-now%3600);
 const previous=await env.DB.prepare('SELECT last_sent FROM account_deletion_codes WHERE user_id=?').bind(id).first();
 if(previous&&now-previous.last_sent<COOLDOWN)return rateError(Math.max(1,COOLDOWN-(now-previous.last_sent)));
 if(!await rateLimit(env,'delete-send-ip',ip,10,3600,now)||
    !await rateLimit(env,'delete-send-user',String(id),3,3600,now))return rateError(3600-now%3600);
 const code=randomCode(),hash=await codeHash(env,account,sessionHash,code);
 const reserved=await env.DB.prepare(`INSERT INTO account_deletion_codes(user_id,session_hash,code_hash,expires_at,last_sent,attempts,claim_token)
  SELECT ?,?,?,?,?,0,'' WHERE ${withSession} AND ${eligibleAccount}
  ON CONFLICT(user_id) DO UPDATE SET session_hash=excluded.session_hash,code_hash=excluded.code_hash,expires_at=excluded.expires_at,last_sent=excluded.last_sent,attempts=0,claim_token=''
  WHERE account_deletion_codes.last_sent<=?`).bind(id,sessionHash,hash,now+OTP_TTL,now,...allowance(account,sessionHash),now-COOLDOWN).run();
 if(!changes(reserved))return rateError(COOLDOWN);
 const preview=new URL(request.url).hostname==='preview.oregairu.top';
 let sent;
 try{
  sent=await fetch('https://api.resend.com/emails',{method:'POST',
   headers:{authorization:`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json'},
   body:JSON.stringify({from:env.MAIL_FROM,to:email,subject:(preview?'【体验服】':'')+'春物站账号注销验证',
    text:`你正在请求注销春物站账号。专用验证码：${code}，10 分钟内有效。它不能用于登录或重置密码。${preview?'只适用于体验服。':''}如果不是本人操作请忽略，勿将验证码转告任何人。收到验证码不会自动注销账号。`}),
   signal:AbortSignal.timeout(8000)});
 }catch{
  return json({ok:true,delivery:'unconfirmed',retryAfter:COOLDOWN,expiresIn:OTP_TTL},202);
 }
 if(!sent.ok){
  await env.DB.prepare('DELETE FROM account_deletion_codes WHERE user_id=? AND session_hash=? AND code_hash=? AND last_sent=? AND claim_token=\'\'').bind(id,sessionHash,hash,now).run();
  return fail('验证码邮件投递失败，请稍后重试。',502);
 }
 // Bounded opportunistic cleanup of long-expired unused challenges. Failure
 // does not change the outcome of the already delivered message.
 try{await env.DB.prepare('DELETE FROM account_deletion_codes WHERE user_id IN (SELECT user_id FROM account_deletion_codes WHERE expires_at<? AND user_id<>? LIMIT 100)').bind(now-86400,id).run()}catch{}
 return json({ok:true,retryAfter:COOLDOWN,expiresIn:OTP_TTL});
}
async function executeDeletion(env,account,sessionHash,code,now,ip){
 const {id,email}=account;
 if(!await rateLimit(env,'delete-verify-ip',ip,20,600,now))return rateError(600-now%600);
 if(!await rateLimit(env,'delete-verify-user',String(id),12,3600,now))return rateError(3600-now%3600);
 const hash=await codeHash(env,account,sessionHash,code),grant=rand(16);
 const db=env.DB,gate='EXISTS(SELECT 1 FROM account_deletion_codes WHERE user_id=? AND claim_token=?)';
 const guarded=(sql,...args)=>db.prepare(sql+' AND '+gate).bind(...args,id,grant);
 // SQLite SQL has no standalone ASSERT; a SELECT that attempts an invalid
 // challenge row only under an unmet postcondition aborts the entire D1 batch.
 // These assertions also cover a future trigger using RAISE(IGNORE) rather
 // than ABORT. They do nothing when the proof was not claimed.
 const assertNone=(condition,...args)=>db.prepare("INSERT INTO account_deletion_codes(user_id,session_hash,code_hash,expires_at,last_sent) SELECT ?,'','',0,0 WHERE "+gate+" AND ("+condition+")").bind(id,id,grant,...args);
 /*
  * D1 batch is transactional. Claim the proof only if still current, verified,
  * ordinary, same session and unique email; every destructive statement depends
  * on that fresh random claim. No partial writes if any statement fails. The
  * session is removed only after all related data. Explicit deletion also covers
  * older live tables where ON DELETE CASCADE was not declared.
  */
 // Migration 0009 may not yet exist on a legacy deployment. Its AFTER DELETE
 // trigger also removes progress in the user-deletion transaction.
 const hasProgress=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='member_progress'").first();
 const hasWorkspaces=!!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='article_workspaces'").first();
 const ops=[
  db.prepare(`UPDATE account_deletion_codes SET claim_token=? WHERE user_id=? AND session_hash=? AND code_hash=?
    AND expires_at>? AND attempts<? AND claim_token='' AND ${withSession} AND ${eligibleAccount}`)
    .bind(grant,id,sessionHash,hash,now,MAX_ATTEMPTS,...allowance(account,sessionHash)),
  // Do not cascade-delete other authors' responses. Hiding detached orphan
  // replies prevents changing their intended public context.
  guarded(`UPDATE guestbook_entries SET parent_id=NULL,status=CASE WHEN status='deleted' THEN 'deleted' ELSE 'hidden' END,pinned=0,featured=0
    WHERE user_id<>? AND parent_id IN(SELECT id FROM guestbook_entries WHERE user_id=?)`,id,id),
  // Never proceed to cascading root removal if an unrelated response was
  // silently prevented from detaching.
  assertNone('EXISTS(SELECT 1 FROM guestbook_entries WHERE user_id<>? AND parent_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  guarded('DELETE FROM guestbook_likes WHERE (user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  guarded('DELETE FROM guestbook_reports WHERE (user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id),
  assertNone('EXISTS(SELECT 1 FROM guestbook_likes WHERE user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?)) OR EXISTS(SELECT 1 FROM guestbook_reports WHERE user_id=? OR entry_id IN(SELECT id FROM guestbook_entries WHERE user_id=?))',id,id,id,id),
  guarded('DELETE FROM guestbook_entries WHERE user_id=?',id),
  guarded('DELETE FROM commission_messages WHERE commission_id IN(SELECT id FROM commissions WHERE user_id=?)',id),
  assertNone('EXISTS(SELECT 1 FROM commission_messages WHERE commission_id IN(SELECT id FROM commissions WHERE user_id=?))',id),
  guarded('DELETE FROM commissions WHERE user_id=?',id),
  guarded('DELETE FROM comments WHERE user_id=?',id),
  guarded('DELETE FROM likes WHERE user_id=?',id),
  guarded('DELETE FROM favorites WHERE user_id=?',id),
  guarded('DELETE FROM member_profiles WHERE user_id=?',id),
  ...(hasProgress?[guarded('DELETE FROM member_progress WHERE user_id=?',id),assertNone('EXISTS(SELECT 1 FROM member_progress WHERE user_id=?)',id)]:[]),
  ...(hasWorkspaces?[guarded('DELETE FROM article_workspaces WHERE owner_id=?',id),assertNone('EXISTS(SELECT 1 FROM article_workspaces WHERE owner_id=?)',id)]:[]),
  guarded('DELETE FROM login_codes WHERE lower(email)=?',email),
  // The phase-one security/device tables are part of the same release gate.
  // Explicit cleanup is intentional even though the new schema declares FKs.
  guarded('DELETE FROM auth_session_devices WHERE session_id IN(SELECT id FROM sessions WHERE user_id=?)',id),
  guarded('DELETE FROM admin_mfa_pending WHERE (user_id=? OR session_id IN(SELECT id FROM sessions WHERE user_id=?))',id,id),
  guarded('DELETE FROM admin_mfa WHERE user_id=?',id),
  guarded('UPDATE admin_security_audit SET actor_user_id=NULL WHERE actor_user_id=?',id),
  assertNone('EXISTS(SELECT 1 FROM auth_session_devices WHERE session_id IN(SELECT id FROM sessions WHERE user_id=?)) OR EXISTS(SELECT 1 FROM admin_mfa_pending WHERE user_id=? OR session_id IN(SELECT id FROM sessions WHERE user_id=?))',id,id,id),
  guarded('DELETE FROM sessions WHERE user_id=?',id),
  assertNone(['guestbook_entries','commissions','comments','likes','favorites','member_profiles','admin_mfa','admin_mfa_pending','sessions'].map(table=>'EXISTS(SELECT 1 FROM '+table+' WHERE user_id=?)').join(' OR ')+' OR EXISTS(SELECT 1 FROM login_codes WHERE lower(email)=?) OR EXISTS(SELECT 1 FROM admin_security_audit WHERE actor_user_id=?)',id,id,id,id,id,id,id,id,id,email,id),
  guarded('DELETE FROM users WHERE id=?',id),
  assertNone('EXISTS(SELECT 1 FROM users WHERE id=?)',id),
  // The FK normally cascades this cleanup; keep it explicit for test/legacy
  // environments with foreign-key declarations missing or unenforced.
  db.prepare('DELETE FROM account_deletion_codes WHERE user_id=? AND claim_token=?').bind(id,grant)
 ];
 const results=await db.batch(ops);
 if(changes(results[0])&&changes(results.at(-3))){
  return json({ok:true,deleted:true},200,{'set-cookie':'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
 }
 if(changes(results[0]))return unavailable(); // impossible absent unexpected schema/trigger; never claim success
 // No destructive statement could run: inaccurate, stale, expired or replayed code.
 const wrong=await db.prepare(`UPDATE account_deletion_codes SET attempts=attempts+1 WHERE user_id=? AND session_hash=? AND code_hash<>?
   AND expires_at>? AND attempts<? AND claim_token='' AND ${withSession} AND ${eligibleAccount} RETURNING attempts`)
   .bind(id,sessionHash,hash,now,MAX_ATTEMPTS,...allowance(account,sessionHash)).first();
 if(wrong){
  const remaining=MAX_ATTEMPTS-wrong.attempts;
  return fail(remaining?'注销验证码不正确。':'验证码尝试次数已用完，请重新获取。',400,{remaining,reason:remaining?'deletion_code_mismatch':'deletion_code_exhausted'});
 }
 return expired();
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return fail('请求来源不合法。',403);
 if(!configuredSecret(env.CODE_PEPPER))return unavailable();
 try{
  const {account,sessionHash,response}=await identity(env,request);
  if(response)return response;
  const parsed=await boundedJson(request);if(parsed.response)return parsed.response;
  const data=parsed.data;
  if(!Number.isSafeInteger(data.expectedUserId)||data.expectedUserId!==account.id)return fail('当前登录账号已发生变化，未进行注销。',409);
  const now=Math.floor(Date.now()/1000),ip=request.headers.get('cf-connecting-ip')||'';
  if(data.action==='request')return await issue(env,request,account,sessionHash,now,ip);
  if(data.action==='confirm'){
   if(data.confirmation!==CONFIRMATION)return fail('请准确输入“注销账号”确认此不可恢复操作。',400);
   const code=typeof data.code==='string'?data.code.normalize('NFKC').replace(/[\s-]+/g,''):'';
   if(!/^\d{6}$/.test(code))return fail('请输入邮件中的 6 位注销专用验证码。',400);
   return await executeDeletion(env,account,sessionHash,code,now,ip);
  }
  return fail('未知注销操作。',400);
 }catch{return fail('暂时无法确认注销操作结果。若网络异常，请刷新并检查账号登录状态；未确认前不要反复尝试。',503);}
}
