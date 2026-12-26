-- Workers AI usage per UTC day: neurons used, calls, estimated cost in USD micros (paid rate, $0.011 / 1,000 neurons),
-- and how many requests fell back to xAI Grok. No plan text is stored.
-- Run once before deploying the Workers AI change: npx wrangler d1 execute simplelift --remote --file migrations/0008_workers_ai.sql
-- Optional: if it is not run, AI still works, but Workers AI usage is not recorded and our own daily neuron budget is not enforced.
CREATE TABLE IF NOT EXISTS ai_cf_usage (day TEXT PRIMARY KEY, neurons INTEGER NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0, est_usd_micros INTEGER NOT NULL DEFAULT 0, fallbacks INTEGER NOT NULL DEFAULT 0);
