CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,nickname TEXT,role TEXT DEFAULT 'user',banned INTEGER DEFAULT 0,created_at INTEGER DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS login_codes(email TEXT PRIMARY KEY,code_hash TEXT NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER DEFAULT 0,last_sent INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY,post_slug TEXT NOT NULL,user_id INTEGER NOT NULL,parent_id INTEGER,content TEXT NOT NULL,status TEXT DEFAULT 'visible',created_at INTEGER DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS likes(post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id));
CREATE TABLE IF NOT EXISTS favorites(post_slug TEXT,user_id INTEGER,PRIMARY KEY(post_slug,user_id));
CREATE INDEX IF NOT EXISTS idx_comments_slug ON comments(post_slug,status,created_at);
