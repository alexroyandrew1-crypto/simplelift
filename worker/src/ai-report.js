// In-app AI content reports. POST /ai/report {source, reason, note?, input?, output?, appVersion?, lang?, platform?}
// Stores the report in D1 (ai_reports) with the AI input/output snapshot, truncated. Works signed in or not
// (a valid phone bearer token attaches the user id). Rate-limited per IP. No email is sent.
import { HttpError } from './errors.js';

export const REPORT_MAX_BODY = 48 * 1024;
export const SNAP_MAX = 6000;   // chars kept per snapshot
export const NOTE_MAX = 1000;
export const REPORT_KEEP_MS = 90 * 864e5; // privacy policy: AI reports kept up to 90 days
export const SOURCES = ['ai_builder', 'ai_paste', 'ai_photo', 'ai_edit_preview', 'ai_edit_applied', 'other'];
export const REASONS = ['offensive', 'unsafe', 'wrong', 'other'];

export const REPORT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS ai_reports (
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
)`,
  'CREATE INDEX IF NOT EXISTS ai_reports_created ON ai_reports(created)'
];

const str = (v, n) => {
  if (v == null) return null;
  let s = typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return ''; } })();
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, ' ').trim();
  return s ? s.slice(0, n) : null;
};

let ready = false;
async function ensure(env) { if (ready) return; for (const s of REPORT_SCHEMA) await env.DB.prepare(s).run(); ready = true; }

export async function purgeOldReports(env, nowMs) {
  try {
    await ensure(env);
    await env.DB.prepare('DELETE FROM ai_reports WHERE created<?').bind(nowMs - REPORT_KEEP_MS).run();
  } catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
}

export async function deleteUserReports(env, userId) {
  try { await env.DB.prepare('DELETE FROM ai_reports WHERE user_id=?').bind(userId).run(); }
  catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
}

export async function saveReport(req, env, { body, rateLimit, now, userIdFromBearer }) {
  await rateLimit(env, req, 'aiReport');
  const b = await body(req, REPORT_MAX_BODY);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Bad report', 'bad_report');
  const reason = typeof b.reason === 'string' ? b.reason : '';
  if (!REASONS.includes(reason)) throw new HttpError(400, 'Pick a reason', 'bad_reason');
  const source = SOURCES.includes(b.source) ? b.source : 'other';
  let userId = null;
  const m = (req.headers.get('Authorization') || '').match(/^Bearer (\S+)$/);
  if (m && userIdFromBearer) { try { userId = await userIdFromBearer(m[1]); } catch { userId = null; } }
  await ensure(env);
  await purgeOldReports(env, now());
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO ai_reports(id,created,user_id,source,reason,note,input,output,app_version,lang,platform) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, now(), userId, source, reason, str(b.note, NOTE_MAX), str(b.input, SNAP_MAX), str(b.output, SNAP_MAX), str(b.appVersion, 20), str(b.lang, 8), str(b.platform, 16)).run();
  return { ok: true, id };
}
