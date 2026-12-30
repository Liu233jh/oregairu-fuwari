-- Private Service Club correspondence. No public list, shared comments or article
-- tables; these tables are read only by the owning verified user or an administrator.
CREATE TABLE IF NOT EXISTS commissions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('suggestion','help','correction','other')),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','replied','resolved','withdrawn','spam')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_owner_message INTEGER NOT NULL DEFAULT 0,
  last_admin_message INTEGER NOT NULL DEFAULT 0,
  owner_read_through INTEGER NOT NULL DEFAULT 0,
  admin_read_through INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS commission_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  commission_id TEXT NOT NULL REFERENCES commissions(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK(sender_role IN ('owner','admin')),
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_commissions_owner ON commissions(user_id, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_status ON commissions(status, updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_commission_messages_ticket ON commission_messages(commission_id,id DESC);
-- One atomic insert advances the ticket and the sender's seen marker. Every
-- reply insertion is gated by the current status and permissions in the API.
CREATE TRIGGER IF NOT EXISTS commission_message_activity AFTER INSERT ON commission_messages
BEGIN
  UPDATE commissions
    SET updated_at = NEW.created_at,
        status = CASE WHEN NEW.sender_role='owner' THEN 'pending' ELSE 'replied' END,
        last_owner_message=CASE WHEN NEW.sender_role='owner' THEN NEW.id ELSE last_owner_message END,
        last_admin_message=CASE WHEN NEW.sender_role='admin' THEN NEW.id ELSE last_admin_message END,
        owner_read_through=CASE WHEN NEW.sender_role='owner' THEN last_admin_message ELSE owner_read_through END,
        admin_read_through=CASE WHEN NEW.sender_role='admin' THEN last_owner_message ELSE admin_read_through END
    WHERE id=NEW.commission_id;
END;
