-- Saved AI conversations, private to each account. Kept until the user deletes a chat, clears AI history, or deletes the account.
-- Numbered 0015 because 0014 is the workout-review migration on feat/coach-notes.
-- Apply to STAGING ONLY first. Production only after the owner's review.
CREATE TABLE IF NOT EXISTS ai_chats (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('plan', 'progress', 'coach')),
  title TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  known TEXT NOT NULL DEFAULT '{}',
  recap TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS ai_chats_user_updated ON ai_chats(user_id, updated DESC, id);
CREATE INDEX IF NOT EXISTS ai_chats_user_kind ON ai_chats(user_id, kind, updated DESC);

CREATE TABLE IF NOT EXISTS ai_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created INTEGER NOT NULL,
  type TEXT NOT NULL DEFAULT 'chat',
  turn_id TEXT,
  suggestion TEXT,
  suggestion_status TEXT CHECK (suggestion_status IS NULL OR suggestion_status IN ('given', 'applied', 'dismissed'))
);
CREATE INDEX IF NOT EXISTS ai_messages_chat ON ai_messages(chat_id, id);
CREATE INDEX IF NOT EXISTS ai_messages_user ON ai_messages(user_id, id);
CREATE INDEX IF NOT EXISTS ai_messages_turn ON ai_messages(user_id, turn_id);

-- Changes whenever this user deletes history, so an in-flight AI answer cannot recreate deleted chats. Holds no chat content.
CREATE TABLE IF NOT EXISTS ai_history_state (
  user_id TEXT PRIMARY KEY,
  epoch INTEGER NOT NULL DEFAULT 0
);
