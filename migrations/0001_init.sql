-- Baseline from read-only sqlite_master query against production on 2026-12-29.
-- Fresh databases only; never drop or rebuild the production tables.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, name TEXT, role TEXT NOT NULL DEFAULT 'user',
  email_verified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Physical order matters only for legacy positional INSERTs. Always name columns.
CREATE TABLE IF NOT EXISTS login_codes (
  email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, last_sent INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL, target_id TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible', created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS likes (
  post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id)
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,target_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),PRIMARY KEY(user_id,target_type,target_id)
);
CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,slug TEXT UNIQUE,title TEXT,description TEXT,content TEXT,tags TEXT,
  status TEXT DEFAULT 'published',created_at INTEGER DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_type,target_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
