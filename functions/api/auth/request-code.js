import { json, sha256, validEmail, canonicalEmail, sameOrigin, readJson, configuredSecret } from '../_lib.js';
import { rateLimit, pruneAuthRecords } from '../_rate.js';
// The dedicated staging alias is a first-party hostname, not a wildcard.
const SEND_COOLDOWN = 30, SEND_EMAIL_MAX = 12, SEND_IP_MAX = 60;
const REQUEST_EMAIL_MAX=40, REQUEST_IP_MAX=120;
const rateError = (message, retryAfter) => json({error:message,reason:'send_rate_limited',retryAfter},429,{'retry-after':String(retryAfter)});
const accepted = () => json({ok:true,retryAfter:SEND_COOLDOWN});
const defaultHosts = ['oregairu.top', 'www.oregairu.top', 'oregairu-fuwari.pages.dev', 'preview.oregairu.top'];
// Retry only a transient upstream failure, never a rejected/expired token.
async function verifyTurnstile(secret,token,ip){
 const idempotencyKey=crypto.randomUUID();
 for(let attempt=0;attempt<2;attempt++){
  const form=new FormData();form.set('secret',secret);form.set('response',token);form.set('idempotency_key',idempotencyKey);if(ip)form.set('remoteip',ip);
  try{
   const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:form,signal:AbortSignal.timeout(8000)});
   if(!response.ok){if(response.status<500)return null;}
   else{
    const check=await response.json();
    if(!check||typeof check!=='object'||typeof check.success!=='boolean')throw new Error('Unexpected verification response');
    const transient=!check.success&&Array.isArray(check['error-codes'])&&check['error-codes'].includes('internal-error')&&!check['error-codes'].some(code=>['invalid-input-secret','missing-input-secret','invalid-input-response','missing-input-response','timeout-or-duplicate'].includes(code));
    if(!transient||attempt===1)return check;
   }
  }catch{/* Only retry Siteverify, with the same idempotency key; never mail. */}
  if(attempt===0)await new Promise(resolve=>setTimeout(resolve,250));
 }
 return null;
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'bad origin' }, 403);
  const body = await readJson(request,8192);
  const email = canonicalEmail(body?.email), token = body?.turnstile;
  // Existing accounts use a separate email-only authentication flow; new accounts
  // always require a valid challenge. The default preserves legacy clients.
  const reset = body?.mode === 'password-reset';
  const existingOnly = body?.mode === 'login' || reset;
  if (!validEmail(email)) return json({ error: '邮箱格式不对' }, 400);
  if ((!existingOnly && !configuredSecret(env.TURNSTILE_SECRET)) || !configuredSecret(env.CODE_PEPPER) || !configuredSecret(env.RESEND_API_KEY) || !configuredSecret(env.MAIL_FROM))
    return json({ error: '邮件验证服务暂不可用，请联系站长。', reason: 'auth_configuration_unavailable' }, 503);
  if (!existingOnly && (typeof token !== 'string' || !token || token.length > 2048))
    return json({ error: '请完成人机验证' }, 400);
  const ip = request.headers.get('cf-connecting-ip') || '';
  try {
    if (!existingOnly) {
      // Do not silently accept a missing hostname or action.
      const hostname = new URL(request.url).hostname;
      const allowedHosts = new Set(typeof env.TURNSTILE_HOSTS === 'string' ? env.TURNSTILE_HOSTS.split(',').map(x => x.trim().toLowerCase()).filter(Boolean) : defaultHosts);
      if (!allowedHosts.has(hostname)) {
        return json({ error: '此访问域名尚未启用注册验证，请使用正式站或固定预览站。', reason: 'turnstile_host_not_allowed' }, 400);
      }
      const check=await verifyTurnstile(env.TURNSTILE_SECRET,token,ip);
      if(!check)return json({error:'人机验证服务连接不稳定，请重新验证后重试。',reason:'turnstile_service_unavailable'},503);
      if (!check.success) {
        if (Array.isArray(check['error-codes']) && check['error-codes'].some(x => x === 'invalid-input-secret' || x === 'missing-input-secret' || x === 'internal-error'))
          return json({error:'人机验证服务暂不可用，请稍后重试或联系站长。',reason:'turnstile_service_unavailable'},503);
        const expired = Array.isArray(check['error-codes']) && check['error-codes'].includes('timeout-or-duplicate');
        return json({ error: expired ? '人机验证已过期或已使用，请重新验证。' : '人机验证未通过，请重新验证。', reason: expired ? 'turnstile_expired' : 'turnstile_failed' }, 400);
      }
      if (check.hostname !== hostname || check.action !== 'login') {
        return json({ error: '验证来源与当前页面不一致，请刷新页面重新验证。', reason: 'turnstile_origin_mismatch' }, 400);
      }
    }
    const now = Math.floor(Date.now() / 1000);
    // Separate lightweight form submissions (including wrong account mode and
    // early retry) from actual attempts to issue an email. The broad limit
    // still throttles account probing and abusive retries.
    if (!await rateLimit(env, 'send-request-ip', ip, REQUEST_IP_MAX, 3600, now) ||
        !await rateLimit(env, 'send-request-email', email, REQUEST_EMAIL_MAX, 3600, now)) {
      const remaining = 3600 - now % 3600;
      return rateError('短时间内请求过多，请约 '+Math.ceil(remaining/60)+' 分钟后再试。',remaining);
    }
    await pruneAuthRecords(env, now);
    // Explicit form actions get a small, actionable account-state hint after
    // throttling (and after Turnstile for registration). No role or identity
    // information is returned. Legacy clients retain their entry behavior.
    if (existingOnly || body?.mode === 'register') {
      const account = await env.DB.prepare('SELECT count(*) AS n FROM users WHERE lower(email)=?').bind(email).first();
      if (account?.n > 1) return json({error:'账号需要站长核对，请联系站长。',reason:'account_conflict'},409);
      if (existingOnly && account?.n !== 1)
        return json({error:'该邮箱尚未注册，请先注册。',reason:'account_not_registered'},404);
      if (body?.mode === 'register' && account?.n === 1)
        return json({error:'该邮箱已注册，请直接登录。',reason:'account_already_registered'},409);
    }
    const previous = await env.DB.prepare('SELECT last_sent FROM login_codes WHERE email=?').bind(email).first();
    if (previous && now - previous.last_sent < SEND_COOLDOWN)
      return rateError('验证码已请求，请稍等片刻再重发。',Math.max(1,SEND_COOLDOWN-(now-previous.last_sent)));
    // Only eligible, out-of-cooldown email issuance attempts use the mail budget.
    if (!await rateLimit(env, 'send-ip', ip, SEND_IP_MAX, 3600, now) ||
        !await rateLimit(env, 'send-email', email, SEND_EMAIL_MAX, 3600, now)) {
      const remaining = 3600 - now % 3600;
      return rateError('邮件发送次数已达上限，请约 '+Math.ceil(remaining/60)+' 分钟后再试。',remaining);
    }
    // Rejection sampling produces six uniformly distributed digits.
    let n;
    do { n = crypto.getRandomValues(new Uint32Array(1))[0]; } while (n >= 4294000000);
    const code = String(n % 1000000).padStart(6, '0');
    const hash = await sha256(existingOnly ? JSON.stringify([reset?'password-reset':'existing-login',email,code,env.CODE_PEPPER]) : email + code + env.CODE_PEPPER);
    // The conditional upsert closes the race in the 30-second send cooldown.
    const reserved = await env.DB.prepare(`
      INSERT INTO login_codes(email,code_hash,expires_at,created_at,attempts,last_sent) VALUES(?,?,?,?,0,?)
      ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,
        created_at=excluded.created_at,attempts=0,last_sent=excluded.last_sent
      WHERE login_codes.last_sent <= ?
    `).bind(email, hash, now + 600, now, now, now - SEND_COOLDOWN).run();
    if (reserved.meta?.changes !== 1) return rateError('验证码已请求，请稍等片刻再重发。',SEND_COOLDOWN);
    const preview = new URL(request.url).hostname === 'preview.oregairu.top';
    const subject = (preview?'【体验服】':'') + (reset?'春物站设置密码验证码':existingOnly?'春物站登录验证码':'春物站注册验证码');
    let sent;
    try { sent = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from:env.MAIL_FROM, to: email, subject,
        text: `验证码 ${code}，10分钟内有效。${preview?'此验证码仅适用于体验服。':''}不是本人操作请忽略。` }),
      signal: AbortSignal.timeout(8000),
    }); } catch {
      // A network timeout is ambiguous: the provider may already have accepted
      // the email. Keep the reserved code and let the visitor enter it if received.
      return json({ok:true,delivery:'unconfirmed',retryAfter:SEND_COOLDOWN},202);
    }
    if (!sent.ok) {
      // A definite provider rejection must not leave a pretend-sent OTP or
      // block a new attempt for 30 seconds. Keep rate limits in force; don't
      // touch any code superseding this reservation.
      await env.DB.prepare('DELETE FROM login_codes WHERE email=? AND code_hash=? AND created_at=?').bind(email,hash,now).run();
      return json({error:'邮件发送失败，请稍后重试或联系站长。',reason:'mail_delivery_failed'},502);
    }
    return accepted();
  } catch { return json({ error: '登录服务暂不可用，请稍后再试' }, 503); }
}
