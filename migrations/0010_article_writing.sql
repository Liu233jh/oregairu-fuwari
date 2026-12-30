-- Additive writing support: no article fields or existing user data are updated.
-- Apply after 0008 admin security; article content copied only into its initial
-- version snapshot. Recovery drafts never point to public article content.
CREATE TABLE IF NOT EXISTS article_versions (
 article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL CHECK(revision>0),
 title TEXT, description TEXT, content TEXT, tags TEXT, status TEXT,
 saved_at INTEGER NOT NULL DEFAULT (unixepoch()),
 source TEXT NOT NULL CHECK(source IN ('baseline','created','saved')),
 PRIMARY KEY(article_id,revision)
);
-- Idempotent baseline capture, including pre-existing drafts. The timestamp here
-- is when the baseline was captured, not an invented prior edit timestamp.
INSERT INTO article_versions(article_id,revision,title,description,content,tags,status,source)
SELECT id,1,title,description,content,tags,status,'baseline' FROM articles a
WHERE NOT EXISTS(SELECT 1 FROM article_versions v WHERE v.article_id=a.id);
CREATE TRIGGER IF NOT EXISTS article_version_create AFTER INSERT ON articles
BEGIN
 INSERT INTO article_versions(article_id,revision,title,description,content,tags,status,source)
 VALUES(NEW.id,1,NEW.title,NEW.description,NEW.content,NEW.tags,NEW.status,'created');
END;
CREATE TRIGGER IF NOT EXISTS article_version_update AFTER UPDATE OF title,description,content,tags,status ON articles
WHEN OLD.title IS NOT NEW.title OR OLD.description IS NOT NEW.description OR
     OLD.content IS NOT NEW.content OR OLD.tags IS NOT NEW.tags OR OLD.status IS NOT NEW.status
BEGIN
 INSERT INTO article_versions(article_id,revision,title,description,content,tags,status,source)
 SELECT NEW.id,COALESCE(MAX(revision),0)+1,NEW.title,NEW.description,NEW.content,NEW.tags,NEW.status,'saved'
 FROM article_versions WHERE article_id=NEW.id;
 DELETE FROM article_versions WHERE article_id=NEW.id AND revision<=
  (SELECT MAX(revision)-50 FROM article_versions WHERE article_id=NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS article_version_delete AFTER DELETE ON articles
BEGIN DELETE FROM article_versions WHERE article_id=OLD.id; END;
-- Owner-private recovery workspace. A former article ID is a reference, NOT
-- an FK: if another device deletes the article, its unsaved writing survives.
-- Each separate editing session can keep a distinct workspace; the revision
-- protects a recovered workspace from simultaneous updates in other devices.
CREATE TABLE IF NOT EXISTS article_workspaces (
 id TEXT PRIMARY KEY CHECK(length(id)=32),
 owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 base_article_id INTEGER,
 base_article_revision INTEGER,
 base_slug TEXT,
 slug TEXT NOT NULL,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 tags TEXT NOT NULL,
 content TEXT NOT NULL,
 updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
 CHECK((base_article_id IS NULL AND base_article_revision IS NULL AND base_slug IS NULL)
    OR (base_article_id>0 AND base_article_revision>0 AND base_slug IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_article_workspaces_owner ON article_workspaces(owner_id,updated_at DESC,id);
