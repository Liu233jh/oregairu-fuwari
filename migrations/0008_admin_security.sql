-- Additive only. Apply before deploying admin-security code.
-- No existing sessions are revoked and no admin is automatically enrolled.
CREATE TABLE IF NOT EXISTS auth_session_devices (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK(method IN ('email','password','reset')),
  label TEXT NOT NULL,
  authenticated_at INTEGER NOT NULL,
  mfa_version TEXT,
  mfa_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_mfa (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  encrypted_secret TEXT NOT NULL,
  recovery_hashes TEXT NOT NULL,
  last_totp_step INTEGER NOT NULL DEFAULT -1,
  enrolled_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_mfa_pending (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  base_version TEXT,
  encrypted_secret TEXT NOT NULL,
  recovery_hashes TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
-- Audits intentionally do not persist emails, IPs, raw session IDs, tokens,
-- passwords, codes, auth secrets, or private correspondence text.
CREATE TABLE IF NOT EXISTS admin_security_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  event TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_admin_security_audit_actor ON admin_security_audit(actor_user_id,id DESC);
