import {sessionAuthority} from './_session-security.js';
// Shared API primitives. No privileged changes on read-only requests.
export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store, private',
    'x-content-type-options': 'nosniff', ...headers },
});
export async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export const rand = (n = 32) => [...crypto.getRandomValues(new Uint8Array(n))]
  .map(x => x.toString(16).padStart(2, '0')).join('');
export function cookie(req, name) {
  return (req.headers.get('cookie') || '').split(';').map(x => x.trim().split('='))
    .find(x => x[0] === name)?.[1];
}
// Placeholder settings are not usable credentials. Fail before consuming a
// challenge or reserving an OTP when a deployment has not been configured.
export const configuredSecret = value => typeof value === 'string' && value.trim() !== '' && !/^PLACEHOLDER_/i.test(value.trim());
export const canonicalEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
export const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const adminEmails = env => new Set(String(env.ADMIN_EMAIL ?? '').split(',').map(canonicalEmail).filter(Boolean));
export function effectiveUser(env, user) {
  if (!user) return null;
  // When configured, the environment allowlist is authoritative (including revocation).
  // With no variable, existing database administrators remain unchanged.
  if (typeof env.ADMIN_EMAIL === 'string') {
    return { ...user, role: adminEmails(env).has(canonicalEmail(user.email)) ? 'admin' : 'user' };
  }
  return { ...user, role: user.role === 'admin' ? 'admin' : 'user' };
}
export async function currentUser(env, req) {
  const token = cookie(req, 'session');
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT u.id,u.email,u.name AS nickname,u.role,u.email_verified FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now')"
  ).bind(hash).first();
  if (!row) return null;
  const {email_verified,...user}=row;
  return sessionAuthority(env,effectiveUser(env,user),hash,email_verified);
}
// Strict origin for state-changing calls. Same-origin Fetch Metadata or Referer
// covers clients that legitimately omit Origin. Unknown/cross-site is denied.
export function sameOrigin(req) {
  try {
    const expected = new URL(req.url).origin;
    const origin = req.headers.get('origin');
    if (origin) return origin !== 'null' && new URL(origin).origin === expected;
    const referer = req.headers.get('referer');
    if (referer) return new URL(referer).origin === expected;
    return req.headers.get('sec-fetch-site') === 'same-origin';
  } catch { return false; }
}
export async function readJson(req, maxBytes=1024*1024) {
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) return null;
  const declared=Number(req.headers.get('content-length')||0);
  if (!Number.isFinite(declared)||declared<0||declared>maxBytes||!req.body) return null;
  try {
    const reader=req.body.getReader(), decoder=new TextDecoder();let source='',length=0;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;
      if(length>maxBytes){try{await reader.cancel()}catch{}return null;}
      source+=decoder.decode(value,{stream:true});
    }
    const value=JSON.parse(source+decoder.decode());
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}
