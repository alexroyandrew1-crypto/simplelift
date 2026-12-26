-- In-app AI content reports (Google Play AI-generated content policy). Written by POST /ai/report.
-- No IP address is stored; rate-limit counters live in the existing rl table and expire on their own.
CREATE TABLE IF NOT EXISTS ai_reports (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  user_id TEXT,
  source TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  input TEXT,
  output TEXT,
  app_version TEXT,
  lang TEXT,
  platform TEXT
);
CREATE INDEX IF NOT EXISTS ai_reports_created ON ai_reports(created);
