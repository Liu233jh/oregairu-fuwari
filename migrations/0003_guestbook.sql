-- Public club guestbook. Deliberately separate from both article comments and private correspondence.
CREATE TABLE IF NOT EXISTS guestbook_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES guestbook_entries(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK(pinned IN (0,1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_guestbook_board ON guestbook_entries(parent_id,status,pinned DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_guestbook_owner ON guestbook_entries(user_id,id);
CREATE TABLE IF NOT EXISTS guestbook_likes (
  entry_id INTEGER NOT NULL REFERENCES guestbook_entries(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(entry_id,user_id)
);
CREATE TABLE IF NOT EXISTS guestbook_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES guestbook_entries(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('spam','abuse','privacy','spoiler','other')),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(entry_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_guestbook_reports ON guestbook_reports(status,entry_id);
