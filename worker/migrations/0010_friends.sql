-- Friends (weekly board, activity feed, fist bumps, friend requests, privacy, block + report).
-- Run once before deploying the Friends routes:
--   npx wrangler d1 execute simplelift --remote --file migrations/0010_friends.sql
-- Safe to re-run: every statement is CREATE ... IF NOT EXISTS.
--
-- friend_profiles: one row per user who opened Friends and picked a display name.
--   code: friend code, e.g. SL-7K4Q (unambiguous characters). tz: the phone's getTimezoneOffset() in minutes, so
--   "this week" (Monday start) and "this month" follow the owner's local calendar.
--   share_*: privacy. share_all is the master switch and starts OFF (profile Private). The others start ON but only
--   count while share_all is ON. share_pr_weights OFF = friends see PRs as reps only.
-- friend_links: one row per pair. status 'pending' (a -> b is a request) or 'accepted'.
-- friend_blocks: blocker blocked blocked_id. Blocks also remove the friendship and pending requests.
-- friend_events: small activity items built on the server from the synced workout history (no weights except a PR's
--   lifting weight, which is only returned when the owner shares PR weights). ref = the history id (or streak key).
-- friend_bumps: one fist bump per user per event.
-- friend_reports: in-app reports (Google Play user-generated content policy), kept for review.
-- Body weight is never stored in any of these tables.
CREATE TABLE IF NOT EXISTS friend_profiles (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  tz INTEGER NOT NULL DEFAULT 0,
  share_all INTEGER NOT NULL DEFAULT 0,
  share_workouts INTEGER NOT NULL DEFAULT 1,
  share_streak INTEGER NOT NULL DEFAULT 1,
  share_prs INTEGER NOT NULL DEFAULT 1,
  share_plan INTEGER NOT NULL DEFAULT 1,
  share_pr_weights INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS friend_links (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  status TEXT NOT NULL,
  created INTEGER NOT NULL,
  accepted INTEGER,
  PRIMARY KEY (a, b)
);
CREATE INDEX IF NOT EXISTS friend_links_b ON friend_links(b);
CREATE TABLE IF NOT EXISTS friend_blocks (
  blocker TEXT NOT NULL,
  blocked TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (blocker, blocked)
);
CREATE INDEX IF NOT EXISTS friend_blocks_blocked ON friend_blocks(blocked);
CREATE TABLE IF NOT EXISTS friend_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  at INTEGER NOT NULL,
  data TEXT NOT NULL,
  UNIQUE (user_id, kind, ref)
);
CREATE INDEX IF NOT EXISTS friend_events_user ON friend_events(user_id, at);
CREATE TABLE IF NOT EXISTS friend_bumps (
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS friend_bumps_user ON friend_bumps(user_id);
CREATE TABLE IF NOT EXISTS friend_reports (
  id TEXT PRIMARY KEY,
  reporter TEXT NOT NULL,
  target TEXT NOT NULL,
  target_name TEXT,
  reason TEXT NOT NULL,
  note TEXT,
  created INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS friend_reports_reporter ON friend_reports(reporter);
