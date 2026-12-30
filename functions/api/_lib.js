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
  const user = await env.DB.prepare(
    "SELECT u.id,u.email,u.name AS nickname,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>datetime('now')"
  ).bind(await sha256(token)).first();
  return effectiveUser(env, user);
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
export async function readJson(req) {
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) return null;
  try {
    const value = await req.json();
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}
