import { sha256 } from './_lib.js';

// An atomic, fixed-window counter using the same D1 database. Store hashed keys,
// not raw IP or email values. Apply migration 0002 before deploying this code.
export async function rateLimit(env, scope, subject, max, seconds, now = Math.floor(Date.now()/1000)) {
  if (!subject) return true; // local clients can omit Cloudflare's IP header
  const key = await sha256(scope + ':' + subject + ':' + env.CODE_PEPPER);
  const window = Math.floor(now / seconds) * seconds;
  const result = await env.DB.prepare(`
    INSERT INTO auth_rate_limits (key, window_start, hits, expires_at)
      VALUES (?, ?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET
      hits = CASE WHEN window_start = excluded.window_start THEN hits + 1 ELSE 1 END,
      window_start = excluded.window_start, expires_at = excluded.expires_at
    WHERE window_start <> excluded.window_start OR hits < ?
  `).bind(key, window, window + seconds, max).run();
  return result.meta?.changes === 1;
}

export async function pruneAuthRecords(env, now = Math.floor(Date.now()/1000)) {
  // Bounded cleanup; never delete a live code or session.
  await env.DB.prepare('DELETE FROM auth_rate_limits WHERE key IN (SELECT key FROM auth_rate_limits WHERE expires_at < ? LIMIT 200)').bind(now).run();
  await env.DB.prepare('DELETE FROM login_codes WHERE email IN (SELECT email FROM login_codes WHERE expires_at < ? AND last_sent < ? LIMIT 200)').bind(now, now - 3600).run();
}
