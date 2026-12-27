-- v52: Progress photos, stored in the user's account (Cloudflare R2 is not enabled on this account, so the
-- compressed JPEG/WebP bytes live in D1 next to their metadata). Every query filters by user_id.
-- Apply to STAGING ONLY first:  npx wrangler d1 execute simplelift-staging --remote --file migrations/0013_progress_photos.sql
-- Production (simplelift) only after the owner's review. Safe to run once; IF NOT EXISTS makes a repeat harmless.
CREATE TABLE IF NOT EXISTS progress_photos (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  pose TEXT NOT NULL DEFAULT '',
  weight REAL,
  unit TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  image BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS progress_photos_user_date ON progress_photos(user_id, date);
-- Deletions are remembered so another device that still has the photo cached removes it instead of uploading it again.
CREATE TABLE IF NOT EXISTS progress_photo_deletes (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  deleted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
