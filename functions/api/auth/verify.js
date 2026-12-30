import { json, sha256, rand, sameOrigin, canonicalEmail, validEmail, readJson, effectiveUser, configuredSecret } from '../_lib.js';
import { rateLimit } from '../_rate.js';
import {sessionAuthority,recordDevice,auditSecurity} from '../_session-security.js';
import { validateNickname } from '../_profiles.js';
import { validPassword, validNewPassword, hashPassword, ADMIN_PASSWORD_MIN, PASSWORD_POLICY_MESSAGE, adminPasswordRequired } from './_password.js';
const MAX_CODE_ATTEMPTS = 20;
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'bad origin' }, 403);
  const body = await readJson(request,8192);
  const email = canonicalEmail(body?.email);
  const reset = body?.mode === 'password-reset';
  const existingOnly = body?.mode === 'login' || reset;
  const newPassword = body?.password;
  const createPassword = reset || (!existingOnly && newPassword !== undefined && newPassword !== '');
  // The preliminary limit and error are identical for every email. Only a
  // live, purpose-bound OTP may reach the role-dependent password check.
  if (createPassword && !validNewPassword(newPassword)) return json({error:PASSWORD_POLICY_MESSAGE},400);
  const shortForAdmin = createPassword && !validPassword(newPassword,ADMIN_PASSWORD_MIN);
  const code = typeof body?.code === 'string' ? body.code.normalize('NFKC').replace(/[\s-]+/g,'') : '';
  if (!validEmail(email) || !/^\d{6}$/.test(code)) return json({ error: '请输入正确的邮箱和6位验证码' }, 400);
  if (!configuredSecret(env.CODE_PEPPER)) return json({ error: '登录服务暂不可用' }, 503);
  try {
    const now = Math.floor(Date.now()/1000);
    const ip = request.headers.get('cf-connecting-ip') || '';
    if (!await rateLimit(env, 'verify-ip', ip, 60, 600, now)) {
      const retryAfter=600-now%600;
      return json({error:'验证请求较多，约 '+Math.ceil(retryAfter/60)+' 分钟后可再试。'+(existingOnly&&!reset?'也可以使用密码登录。':''),reason:'verify_rate_limited',retryAfter},429,{'retry-after':String(retryAfter)});
    }
    const hash = await sha256(existingOnly ? JSON.stringify([reset?'password-reset':'existing-login',email,code,env.CODE_PEPPER]) : email + code + env.CODE_PEPPER);
    // Display names are independent of email. Existing names never change at login.
    const nickname = validateNickname(body?.nickname) || '部员-' + rand(3).toUpperCase();
    const token = rand(32), sessionHash = await sha256(token);
    const eligible = 'email=? AND code_hash=? AND expires_at>? AND attempts<?';
    const args = [email, hash, now, MAX_CODE_ATTEMPTS];
    // Only derive a new password after checking the code is live. Every write below
    // still rechecks that code transactionally to prevent concurrent reuse.
    const liveCode = createPassword && await env.DB.prepare(`SELECT 1 AS valid FROM login_codes WHERE ${eligible}`).bind(...args).first();
    // The environment allowlist is authoritative when configured; otherwise
    // effectiveUser retains the existing database role. No role lookup runs
    // for an invalid or consumed OTP, and the error does not contain an email.
    if (liveCode && shortForAdmin) {
      const account = typeof env.ADMIN_EMAIL==='string' ? null : await env.DB.prepare(
        'SELECT role FROM users WHERE lower(email)=? AND (SELECT count(*) FROM users WHERE lower(email)=?)=1'
      ).bind(email,email).first();
      if (adminPasswordRequired(env,email,account?.role)) return json({error:PASSWORD_POLICY_MESSAGE},400);
    }
    // In the unconfigured/fallback mode, recheck the role inside the atomic
    // session/write batch as well, in case a user is promoted while deriving.
    const guardShortDatabaseRole = shortForAdmin && typeof env.ADMIN_EMAIL!=='string' ? 1 : 0;
    const passwordHash = liveCode ? await hashPassword(newPassword,env.CODE_PEPPER) : '';
    if (createPassword && !liveCode) args[1]='__ineligible__';
    // D1 batch is one transaction. All writes are conditional on the same live
    // code; the code is consumed only when a session has actually been created.
    // A failure in any statement rolls back the new account, session and code.
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO users(email,password_hash,name,email_verified)
        SELECT ?,?,?,1 WHERE ?=0 AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})
        AND NOT EXISTS(SELECT 1 FROM users WHERE lower(email)=?)`)
        .bind(email,reset?'':passwordHash,nickname,existingOnly?1:0,...args,email),
      env.DB.prepare(`INSERT INTO sessions(id,user_id,expires_at)
        SELECT ?,id,datetime('now','+30 days') FROM users WHERE lower(email)=?
        AND (SELECT count(*) FROM users WHERE lower(email)=?)=1
        AND (?=0 OR COALESCE(role,'')<>'admin')
        AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})`)
        .bind(sessionHash,email,email,guardShortDatabaseRole,...args),
      ...(reset && liveCode ? [
        env.DB.prepare(`UPDATE users SET password_hash=?,email_verified=1 WHERE lower(email)=?
          AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=users.id)
          AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})`).bind(passwordHash,email,sessionHash,...args),
        env.DB.prepare(`DELETE FROM sessions WHERE id<>? AND user_id=(SELECT user_id FROM sessions WHERE id=?)
          AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})`).bind(sessionHash,sessionHash,...args)
      ] : []),
      // A valid, purpose-bound OTP is proof of mailbox ownership, including
      // existing legacy accounts whose email_verified flag was never set.
      env.DB.prepare(`UPDATE users SET email_verified=1 WHERE lower(email)=?
        AND EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=users.id)
        AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})`).bind(email,sessionHash,...args),
      env.DB.prepare(`UPDATE login_codes SET code_hash='',expires_at=0,attempts=?
        WHERE ${eligible} AND EXISTS(SELECT 1 FROM sessions WHERE id=?)`)
        .bind(MAX_CODE_ATTEMPTS,...args,sessionHash),
      env.DB.prepare(`SELECT u.id,u.email,u.name AS nickname,u.role FROM sessions s
        JOIN users u ON u.id=s.user_id WHERE s.id=?`).bind(sessionHash)
    ]);
    const user = results.at(-1)?.results?.[0];
    if (!user || results[1]?.meta?.changes !== 1 || results.at(-2)?.meta?.changes !== 1) {
      // A concurrent database-role promotion may have prevented the session
      // from being created. Recheck only while the same OTP is still live.
      if (liveCode && guardShortDatabaseRole) {
        const promoted = await env.DB.prepare(`SELECT 1 AS valid FROM users WHERE lower(email)=?
          AND role='admin' AND (SELECT count(*) FROM users WHERE lower(email)=?)=1
          AND EXISTS(SELECT 1 FROM login_codes WHERE ${eligible})`).bind(email,email,...args).first();
        if (promoted) return json({error:PASSWORD_POLICY_MESSAGE},400);
      }
      const wrong = await env.DB.prepare(`UPDATE login_codes SET attempts=attempts+1
        WHERE email=? AND expires_at>? AND attempts<? AND code_hash<>?
        RETURNING attempts`).bind(email,now,MAX_CODE_ATTEMPTS,hash).first();
      if (wrong) return json({error:wrong.attempts>=MAX_CODE_ATTEMPTS?'验证码尝试次数已用完，请重新获取':'验证码不对',reason:wrong.attempts>=MAX_CODE_ATTEMPTS?'code_exhausted':'code_mismatch',remaining:MAX_CODE_ATTEMPTS-wrong.attempts},400);
      const state = await env.DB.prepare("SELECT expires_at,attempts,code_hash='' AS used FROM login_codes WHERE email=?").bind(email).first();
      if (!state || state.used) return json({error:'验证码未找到或已使用，请重新获取',reason:'code_unavailable'},400);
      if (state.expires_at<=now) return json({error:'验证码已超过10分钟有效期，请重新获取',reason:'code_expired'},400);
      if (state.attempts>=MAX_CODE_ATTEMPTS) return json({error:'验证码尝试次数已用完，请重新获取',reason:'code_exhausted'},400);
      return json({error:'账号需要站长核对，请联系站长',reason:'account_conflict'},409);
    }
    await recordDevice(env,sessionHash,reset?'reset':'email',request);
    const roleUser=effectiveUser(env,user);
    if(roleUser.role==='admin')await auditSecurity(env,user.id,reset?'session.password-reset':'session.email-login');
    return json({user:await sessionAuthority(env,roleUser,sessionHash,1),...(body?.mode==="register"?{registrationOutcome:results[0]?.meta?.changes===1?"created":"existing"}:{})},200,{'set-cookie':`session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`});
  } catch { return json({error:'登录服务暂不可用，请稍后再试'},503); }
}
