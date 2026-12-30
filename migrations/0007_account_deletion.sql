-- Additive: dedicated, session-bound reauthentication for account deletion.
-- No changes to existing accounts, password/registration/login code semantics,
-- and no real account is deleted by applying this migration.
CREATE TABLE IF NOT EXISTS account_deletion_codes (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 session_hash TEXT NOT NULL CHECK(length(session_hash)=64),
 code_hash TEXT NOT NULL CHECK(length(code_hash)=64),
 expires_at INTEGER NOT NULL,
 last_sent INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
 claim_token TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_account_deletion_expiry ON account_deletion_codes(expires_at);
-- Existing deployments have some legacy tables without enforced user FKs.
-- Protect against an already-in-flight interaction recreating orphan data
-- immediately after the account's deletion transaction commits. These triggers
-- validate future insertions only; they do not modify legacy rows.
CREATE TRIGGER IF NOT EXISTS account_guard_likes BEFORE INSERT ON likes
WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account no longer exists'); END;
CREATE TRIGGER IF NOT EXISTS account_guard_favorites BEFORE INSERT ON favorites
WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account no longer exists'); END;
CREATE TRIGGER IF NOT EXISTS account_guard_comments BEFORE INSERT ON comments
WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account no longer exists'); END;
CREATE TRIGGER IF NOT EXISTS account_guard_sessions BEFORE INSERT ON sessions
WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account no longer exists'); END;
