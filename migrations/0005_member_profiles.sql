-- Additive profile metadata. Existing user names, credentials and roles remain unchanged.
-- D1 stores a small, normalized raster avatar only; never a file URL or active content.
CREATE TABLE IF NOT EXISTS member_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_key TEXT NOT NULL DEFAULT 'club'
    CHECK(avatar_key IN ('club','yukino','yui','iroha','hachiman','komachi','hiratsuka','haruno','hayama','totsuka','miura','ebina','kawasaki','custom')),
  avatar_version TEXT,
  avatar_blob BLOB,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK((avatar_key='custom' AND avatar_version IS NOT NULL AND length(avatar_version)=32 AND avatar_blob IS NOT NULL AND typeof(avatar_blob)='blob' AND length(avatar_blob) BETWEEN 24 AND 61440)
   OR (avatar_key<>'custom' AND avatar_version IS NULL AND avatar_blob IS NULL))
);
