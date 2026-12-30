-- Private, opt-in account progress. No existing rows or guest storage imported.
CREATE TABLE IF NOT EXISTS member_progress (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL DEFAULT 0,
 checked TEXT NOT NULL DEFAULT '[]',
 reading TEXT NOT NULL DEFAULT '[]'
);
-- Also handle legacy installations where foreign_key enforcement was disabled.
CREATE TRIGGER IF NOT EXISTS member_progress_delete AFTER DELETE ON users
BEGIN DELETE FROM member_progress WHERE user_id=OLD.id; END;
CREATE TRIGGER IF NOT EXISTS member_progress_guard BEFORE INSERT ON member_progress
WHEN NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'account no longer exists'); END;
