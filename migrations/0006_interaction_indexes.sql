-- Additive; no data migration, deletion or rewrite is required.
CREATE INDEX IF NOT EXISTS idx_comments_user_post ON comments(user_id,target_type,status,id DESC);
CREATE INDEX IF NOT EXISTS idx_likes_user_post ON likes(user_id,post_slug);
CREATE INDEX IF NOT EXISTS idx_favorites_target_user ON favorites(target_type,target_id,user_id);
