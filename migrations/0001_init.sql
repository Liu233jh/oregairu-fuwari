-- 与线上实际 schema 对齐（2026-12-29 核对 API 代码后重写）
-- 注意：对已有生产库不要重复执行破坏性操作；本文件用于从零重建。
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT DEFAULT '',
  name TEXT,
  email_verified INTEGER DEFAULT 0,
  role TEXT DEFAULT 'user',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS login_codes(
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER,
  attempts INTEGER DEFAULT 0,
  last_sent INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS comments(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  target_type TEXT NOT NULL DEFAULT 'post',
  target_id TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT DEFAULT 'visible',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS likes(
  post_slug TEXT,
  user_id INTEGER,
  PRIMARY KEY(post_slug,user_id)
);
CREATE TABLE IF NOT EXISTS favorites(
  user_id INTEGER,
  target_type TEXT NOT NULL DEFAULT 'post',
  target_id TEXT NOT NULL,
  PRIMARY KEY(user_id,target_type,target_id)
);
CREATE TABLE IF NOT EXISTS articles(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE,
  title TEXT,
  description TEXT,
  content TEXT,
  tags TEXT,
  status TEXT DEFAULT 'published',
  created_at INTEGER DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_type,target_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
