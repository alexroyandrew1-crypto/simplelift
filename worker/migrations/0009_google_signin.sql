-- Required sign-in: "Continue with Google".
-- Run once before deploying the Google sign-in route:
--   npx wrangler d1 execute simplelift --remote --file migrations/0009_google_signin.sql
-- Safe to re-run on SQLite 3.35+ only if the columns are missing; ADD COLUMN fails if it already ran.
-- google_sub: Google's stable account id ("sub" in the verified ID token). NULL for email/password accounts.
-- has_pw: 0 for accounts created with Google that never set a password (they can delete the account without one).
ALTER TABLE users ADD COLUMN google_sub TEXT;
ALTER TABLE users ADD COLUMN has_pw INTEGER NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
