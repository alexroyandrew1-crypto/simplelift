-- Cached AI post-workout reviews: one per user and workout, so a retry never charges the daily chat allowance twice.
CREATE TABLE IF NOT EXISTS ai_review_cache (
  user_id TEXT NOT NULL,
  workout_id TEXT NOT NULL,
  result TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (user_id, workout_id)
);
