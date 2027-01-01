// Friends: friend codes + invite links, requests, weekly board, activity feed with fist bumps, privacy, block and report.
// Activity events are built on the server from the synced workout history (PUT /data calls refreshEvents), so the phone
// posts nothing extra. Only small derived items are stored (day name, exercise count, minutes, PR exercise + lifting weight).
// Privacy is enforced here: a friend only receives what the owner shares, and body weight is never read or returned.
import { HttpError } from './errors.js';
import { cleanSharedPlan } from './plan-share.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // no 0/O, 1/I/L
const CODE_RE = /^SL-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;
const NAME_MIN = 2, NAME_MAX = 24;
const REASONS = ['harassment', 'inappropriate_name', 'spam', 'other'];
const EVENT_KEEP_MS = 60 * 864e5;
const FEED_MAX = 40;
const MILESTONES = [4, 8, 12, 26, 52, 104];
const DAY = 864e5;

const now = () => Date.now();
const rid = () => { const b = new Uint8Array(12); crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();

export function normCode(s) {
  let c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.startsWith('SL')) c = c.slice(2);
  c = 'SL-' + c;
  return CODE_RE.test(c) ? c : null;
}
function newCode() {
  const b = new Uint8Array(4); crypto.getRandomValues(b);
  let s = ''; for (const x of b) s += CODE_ALPHABET[x % CODE_ALPHABET.length];
  return 'SL-' + s;
}
function cleanName(s) {
  const n = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const len = [...n].length;
  if (len < NAME_MIN || len > NAME_MAX) throw new HttpError(400, 'Display name must be ' + NAME_MIN + '-' + NAME_MAX + ' characters', 'bad_name');
  if (/@|https?:|www\./i.test(n)) throw new HttpError(400, 'Display name cannot contain an email or link', 'bad_name');
  return n;
}
const tzOf = v => { v = Math.round(+v); return Number.isFinite(v) && Math.abs(v) <= 16 * 60 ? v : 0; };

// ---- local calendar helpers (tz = minutes from getTimezoneOffset: UTC = local + tz) ----
const localOf = (ts, tz) => ts - tz * 6e4;
function dayStartL(ts, tz) { const d = new Date(localOf(ts, tz)); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
function mondayL(ts, tz) { const d0 = dayStartL(ts, tz); const dow = (new Date(d0).getUTCDay() + 6) % 7; return d0 - dow * DAY; }
function monthStartL(ts, tz) { const d = new Date(localOf(ts, tz)); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
const weekNo = m => Math.round(m / (7 * DAY));

const isCardio = w => !!w && w.kind === 'cardio';
// Same rule as the app's streak (streak.js): the day a workout was started, else its finish time.
function streakTs(w) { const st = w && +w.started, d = w && +w.date; return st > 0 && Number.isFinite(st) && !(d > 0 && st > d) ? st : w ? +w.date : 0; }

async function blobOf(env, userId) {
  const row = await one(env, 'SELECT blob FROM data WHERE user_id=?', userId);
  if (!row) return { history: [], plans: [] };
  try { const d = JSON.parse(row.blob); return { history: Array.isArray(d.history) ? d.history : [], plans: Array.isArray(d.plans) ? d.plans : [], activePlanId: d.activePlanId }; }
  catch { return { history: [], plans: [] }; }
}

// Weekly streak: consecutive Monday-weeks with at least one logged workout or cardio. The current week, if still empty,
// does not break it (it counts from last week).
export function weekStreak(history, tz, at = now()) {
  const weeks = new Set();
  for (const w of history || []) { if (!w || !w.date) continue; weeks.add(weekNo(mondayL(streakTs(w) || +w.date, tz))); }
  let cur = weekNo(mondayL(at, tz));
  if (!weeks.has(cur)) cur -= 1;
  let n = 0; while (weeks.has(cur)) { n++; cur--; }
  return n;
}
export function workoutsBetween(history, tz, fromL, toL) {
  let n = 0;
  for (const w of history || []) { if (!w || !w.date || isCardio(w)) continue; const d = dayStartL(+w.date, tz); if (d >= fromL && d < toL) n++; }
  return n;
}

// PRs: a session beats the best earlier set of that exercise (higher weight, or same weight and more reps). The first
// session of an exercise is a baseline, not a PR (same rule as the Progress tab).
export function findPRs(history) {
  const best = new Map(), out = [];
  const sorted = (history || []).filter(w => w && w.date && !isCardio(w)).sort((a, b) => a.date - b.date);
  for (const w of sorted) {
    const units = w.units === 'kg' ? 'kg' : 'lb', local = new Map();
    for (const e of w.exercises || []) {
      const name = String(e && e.name || '').trim(); if (!name) continue;
      for (const s of (e && e.sets) || []) {
        const wt = +s.w || 0, r = +s.r || 0; if (wt <= 0 || r <= 0) continue;
        const k = name.toLowerCase(), c = local.get(k);
        if (!c || wt > c.w || (wt === c.w && r > c.r)) local.set(k, { name, w: wt, r, units });
      }
    }
    local.forEach((c, k) => {
      const x = best.get(k);
      if (!x) { best.set(k, c); return; }
      if (c.w > x.w || (c.w === x.w && c.r > x.r)) { best.set(k, c); out.push({ ref: String(w.id) + ':' + k.slice(0, 60), at: +w.date, name: c.name, w: c.w, r: c.r, units: c.units }); }
    });
  }
  return out;
}

// Rebuild this user's recent events from their synced history. Idempotent: ids are derived from the history ids.
export async function refreshEvents(env, userId) {
  const p = await one(env, 'SELECT tz FROM friend_profiles WHERE user_id=?', userId);
  if (!p) return;
  const tz = p.tz | 0, { history } = await blobOf(env, userId), t = now(), keepFrom = t - EVENT_KEEP_MS;
  const want = new Map();
  for (const w of history) {
    if (!w || !w.date || !w.id || isCardio(w) || +w.date < keepFrom || +w.date > t + DAY) continue;
    const ex = (w.exercises || []).filter(e => e && (e.sets || []).length).length;
    if (!ex) continue;
    want.set('w:' + w.id, { kind: 'workout', ref: String(w.id), at: +w.date, data: { day: String(w.dayName || w.planName || '').slice(0, 60), ex, min: Math.max(0, Math.min(600, Math.round(+w.minutes || 0))) } });
  }
  for (const pr of findPRs(history)) {
    if (pr.at < keepFrom) continue;
    want.set('p:' + pr.ref, { kind: 'pr', ref: pr.ref, at: pr.at, data: { name: pr.name.slice(0, 90), w: pr.w, r: pr.r, units: pr.units } });
  }
  // streak milestones: reached when the streak ending in a week hits 4, 8, 12 ... weeks
  const weeks = new Set();
  for (const w of history) { if (w && w.date) weeks.add(weekNo(mondayL(streakTs(w) || +w.date, tz))); }
  const thisWeek = weekNo(mondayL(t, tz));
  for (const wk of weeks) {
    if (weeks.has(wk + 1) && wk !== thisWeek) continue; // only the end of a run (the running week is always an end)
    let len = 0, s = wk; while (weeks.has(s)) { len++; s--; }
    for (const m of MILESTONES) if (len >= m) {
      const endWeek = wk - (len - m); // the week the milestone was reached
      const at = Math.min(t, endWeek * 7 * DAY + tz * 6e4 + 6 * DAY);
      if (at < keepFrom) continue;
      want.set('s:' + m + ':' + endWeek, { kind: 'streak', ref: m + ':' + endWeek, at, data: { weeks: m } });
    }
  }
  const have = await all(env, 'SELECT id,kind,ref FROM friend_events WHERE user_id=?', userId);
  const stmts = [];
  for (const [k, e] of want) stmts.push(env.DB.prepare('INSERT INTO friend_events(id,user_id,kind,ref,at,data) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,kind,ref) DO UPDATE SET at=excluded.at,data=excluded.data')
    .bind(userId + '|' + k, userId, e.kind, e.ref, e.at, JSON.stringify(e.data)));
  const gone = have.filter(h => !want.has((h.kind === 'workout' ? 'w:' : h.kind === 'pr' ? 'p:' : 's:') + h.ref));
  for (const g of gone) { stmts.push(env.DB.prepare('DELETE FROM friend_bumps WHERE event_id=?').bind(g.id)); stmts.push(env.DB.prepare('DELETE FROM friend_events WHERE id=?').bind(g.id)); }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
}
// Called from PUT /data. Never fails the sync; does nothing before migration 0010 or before the user joins Friends.
export async function onDataSaved(env, userId) {
  try { await refreshEvents(env, userId); } catch (e) { if (!/no such table/i.test(String(e && e.message))) console.error('friends events failed'); }
}

const profile = (env, id) => one(env, 'SELECT * FROM friend_profiles WHERE user_id=?', id);
async function requireProfile(env, id) { const p = await profile(env, id); if (!p) throw new HttpError(409, 'Pick a display name first', 'no_profile'); return p; }
const shares = (p, k) => !!(p && p.share_all && p[k]);

async function linkBetween(env, x, y) {
  return one(env, 'SELECT a,b,status,created,accepted FROM friend_links WHERE (a=? AND b=?) OR (a=? AND b=?)', x, y, y, x);
}
async function blockedEither(env, x, y) {
  return !!(await one(env, 'SELECT 1 x FROM friend_blocks WHERE (blocker=? AND blocked=?) OR (blocker=? AND blocked=?)', x, y, y, x));
}
async function friendIds(env, me) {
  const rows = await all(env, "SELECT a,b FROM friend_links WHERE status='accepted' AND (a=? OR b=?)", me, me);
  return rows.map(r => r.a === me ? r.b : r.a);
}
async function profilesOf(env, ids) {
  if (!ids.length) return new Map();
  const rows = await all(env, 'SELECT * FROM friend_profiles WHERE user_id IN (' + ids.map(() => '?').join(',') + ')', ...ids);
  return new Map(rows.map(r => [r.user_id, r]));
}
const pub = p => ({ id: p.user_id, name: p.name });

function privacyOut(p) {
  return { share: !!p.share_all, workouts: !!p.share_workouts, streak: !!p.share_streak, prs: !!p.share_prs, plan: !!p.share_plan, prWeights: !!p.share_pr_weights };
}

async function statsFor(env, p, at = now()) {
  const { history } = await blobOf(env, p.user_id), tz = p.tz | 0;
  const mon = mondayL(at, tz), ms = monthStartL(at, tz);
  return { history, tz, week: workoutsBetween(history, tz, mon, mon + 7 * DAY), streak: weekStreak(history, tz, at),
    month: workoutsBetween(history, tz, ms, ms + 32 * DAY), prs: findPRs(history) };
}

async function overview(env, me, tz) {
  let p = await profile(env, me);
  if (p && tz != null && tzOf(tz) !== (p.tz | 0)) { await run(env, 'UPDATE friend_profiles SET tz=? WHERE user_id=?', tzOf(tz), me); p.tz = tzOf(tz); await refreshEvents(env, me); }
  if (!p) return { profile: null };
  const ids = await friendIds(env, me), profs = await profilesOf(env, ids);
  const friends = ids.map(id => profs.get(id)).filter(Boolean);
  const t = now();
  // weekly board: friends + me, ranked by workouts this week, ties by streak
  const board = [];
  const mine = await statsFor(env, p, t);
  board.push({ id: me, name: p.name, me: true, workouts: mine.week, streak: mine.streak });
  for (const f of friends) {
    const s = await statsFor(env, f, t);
    board.push({ id: f.user_id, name: f.name, me: false, workouts: shares(f, 'share_workouts') ? s.week : null, streak: shares(f, 'share_streak') ? s.streak : null });
  }
  board.sort((x, y) => ((y.workouts ?? -1) - (x.workouts ?? -1)) || ((y.streak ?? -1) - (x.streak ?? -1)) || String(x.name).localeCompare(String(y.name)));
  let rank = 0, prev = null;
  board.forEach((b, i) => { const key = (b.workouts ?? -1) + ':' + (b.streak ?? -1); if (key !== prev) rank = i + 1; b.rank = rank; prev = key; });
  // feed
  const feed = [];
  const visible = friends.filter(f => f.share_all);
  if (visible.length) {
    const evs = await all(env, 'SELECT * FROM friend_events WHERE user_id IN (' + visible.map(() => '?').join(',') + ') AND at>=? ORDER BY at DESC LIMIT 200', ...visible.map(f => f.user_id), t - 30 * DAY);
    const byId = new Map(visible.map(f => [f.user_id, f]));
    const ids2 = evs.map(e => e.id);
    const bumps = ids2.length ? await all(env, 'SELECT event_id,user_id FROM friend_bumps WHERE event_id IN (' + ids2.map(() => '?').join(',') + ')', ...ids2) : [];
    for (const e of evs) {
      const f = byId.get(e.user_id);
      const key = e.kind === 'workout' ? 'share_workouts' : e.kind === 'pr' ? 'share_prs' : 'share_streak';
      if (!shares(f, key)) continue;
      let d = {}; try { d = JSON.parse(e.data); } catch {}
      const item = { id: e.id, kind: e.kind, at: e.at, user: pub(f) };
      if (e.kind === 'workout') { item.day = d.day || ''; item.ex = d.ex | 0; item.min = d.min | 0; }
      if (e.kind === 'pr') { item.name = d.name; item.r = d.r; if (f.share_pr_weights) { item.w = d.w; item.units = d.units; } }
      if (e.kind === 'streak') item.weeks = d.weeks | 0;
      const bs = bumps.filter(b => b.event_id === e.id);
      item.bumps = bs.length; item.bumped = bs.some(b => b.user_id === me);
      feed.push(item);
      if (feed.length >= FEED_MAX) break;
    }
  }
  const inc = await all(env, "SELECT l.a,l.created,p.name FROM friend_links l JOIN friend_profiles p ON p.user_id=l.a WHERE l.b=? AND l.status='pending' ORDER BY l.created DESC", me);
  const outg = await all(env, "SELECT l.b,l.created,p.name FROM friend_links l JOIN friend_profiles p ON p.user_id=l.b WHERE l.a=? AND l.status='pending' ORDER BY l.created DESC", me);
  return {
    profile: { name: p.name, code: p.code, privacy: privacyOut(p) },
    friends: friends.map(pub).sort((a, b) => a.name.localeCompare(b.name)),
    incoming: inc.map(r => ({ id: r.a, name: r.name, at: r.created })),
    outgoing: outg.map(r => ({ id: r.b, name: r.name, at: r.created })),
    board, feed,
  };
}

async function friendProfile(env, me, id) {
  if (id === me) throw new HttpError(400, 'That is you');
  const l = await linkBetween(env, me, id);
  if (!l || l.status !== 'accepted' || await blockedEither(env, me, id)) throw new HttpError(404, 'Not found', 'not_found');
  const f = await profile(env, id); if (!f) throw new HttpError(404, 'Not found', 'not_found');
  const s = await statsFor(env, f), t = now();
  const bumps = await one(env, 'SELECT COUNT(*) n FROM friend_bumps b JOIN friend_events e ON e.id=b.event_id WHERE e.user_id=?', id);
  const out = { id, name: f.name, since: l.accepted || l.created, bumps: bumps ? bumps.n : 0, private: !f.share_all };
  if (shares(f, 'share_streak')) out.streak = s.streak;
  if (shares(f, 'share_workouts')) out.month = s.month;
  if (shares(f, 'share_prs')) {
    const ms = monthStartL(t, s.tz);
    out.prsMonth = s.prs.filter(x => dayStartL(x.at, s.tz) >= ms).length;
    out.prs = s.prs.slice(-5).reverse().map(x => { const o = { name: x.name, r: x.r, at: x.at }; if (f.share_pr_weights) { o.w = x.w; o.units = x.units; } return o; });
  }
  if (shares(f, 'share_plan')) {
    const d = await blobOf(env, id);
    const plan = d.plans.find(x => x && x.id === d.activePlanId) || d.plans[0];
    if (plan) { try { const c = cleanSharedPlan(plan); out.plan = c; if (plan.created > 0) out.planWeek = Math.max(1, Math.floor((t - plan.created) / (7 * DAY)) + 1); } catch {} }
  }
  return out;
}

async function removeLinks(env, x, y) { await run(env, 'DELETE FROM friend_links WHERE (a=? AND b=?) OR (a=? AND b=?)', x, y, y, x); }

// Account deletion: friend profile (display name, code, privacy), links, blocks, events, fist bumps, reports filed by the user.
export async function deleteFriendsData(env, id) {
  for (const sql of [
    'DELETE FROM friend_bumps WHERE user_id=?',
    'DELETE FROM friend_bumps WHERE event_id IN (SELECT id FROM friend_events WHERE user_id=?)',
    'DELETE FROM friend_events WHERE user_id=?',
    'DELETE FROM friend_links WHERE a=?', 'DELETE FROM friend_links WHERE b=?',
    'DELETE FROM friend_blocks WHERE blocker=?', 'DELETE FROM friend_blocks WHERE blocked=?',
    'DELETE FROM friend_reports WHERE reporter=?',
    'DELETE FROM friend_profiles WHERE user_id=?']) {
    try { await run(env, sql, id); } catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
  }
  // Reports filed about this user stay for review, without the deleted user id or display name.
  try { await run(env, 'UPDATE friend_reports SET target=?, target_name=NULL WHERE target=?', 'deleted', id); }
  catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; }
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PLAY = 'https://play.google.com/store/apps/details?id=app.simplelift';
// Web fallback for an invite link opened without the app (like the shared-plan page).
export function invitePage(code, appUrl) {
  const ok = !!code;
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>Friend invite · My Bench Pad</title><style>' +
    'body{margin:0;background:#0a0828;color:#eef1ff;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background-image:linear-gradient(160deg,#1b1464,#0a3d62 60%,#0a0828);min-height:100vh}' +
    'main{max-width:520px;margin:0 auto;padding:28px 16px 40px}.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px}.brand i{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#5ee8b2,#3ccf97);display:inline-block}' +
    'h1{font-size:24px;margin:22px 0 6px}.mut{color:#b9c0e6}.code{font-size:40px;font-weight:800;letter-spacing:.08em;text-align:center;margin:14px 0;padding:16px;border-radius:18px;background:rgba(20,20,70,.6);border:1px solid rgba(255,255,255,.12)}' +
    '.btn{display:block;text-align:center;margin-top:14px;padding:14px;border-radius:14px;font-weight:800;text-decoration:none;background:linear-gradient(135deg,#5ee8b2,#3ccf97);color:#04281a}.btn.alt{background:transparent;border:1px solid #5ee8b2;color:#5ee8b2}' +
    '</style></head><body><main><div class="brand"><i></i>My Bench Pad</div>' +
    (ok ? '<h1>You are invited to be friends on My Bench Pad</h1><p class="mut">Open My Bench Pad, go to Friends, tap Add friend and enter this friend code:</p><div class="code">' + esc(code) + '</div>' +
      (appUrl ? '<a class="btn alt" href="' + esc(appUrl) + '">Open in My Bench Pad</a>' : '') +
      '<a class="btn" href="' + PLAY + '">Get it on Google Play</a>'
      : '<h1>Invite not found</h1><p class="mut">This friend invite link is not valid.</p><a class="btn" href="' + PLAY + '">Get it on Google Play</a>') +
    '</main></body></html>';
}
export function inviteCodeFromPath(path) {
  const m = path.match(/^\/f\/([A-Za-z0-9-]{4,12})$/);
  return m ? normCode(m[1]) : undefined;
}

// Returns a plain object (sent as JSON) or null when the path is not a friends route.
export async function friendsRoutes(req, env, { path, body, rateLimit, auth }) {
  if (!(path === '/friends' || path.startsWith('/friends/'))) return null;
  const url = new URL(req.url), M = req.method;
  const limit = (action, userId) => rateLimit(env, req, action, 'u:' + userId);
  const a = await auth(req, env, 'web');
  const me = a.userId;

  if (M === 'GET' && path === '/friends') { await limit('friendsRead', me); return overview(env, me, url.searchParams.has('tz') ? url.searchParams.get('tz') : null); }

  if (M === 'POST' && path === '/friends/profile') {
    await limit('friendsWrite', me);
    const b = await body(req), name = cleanName(b.name), tz = tzOf(b.tz);
    const p = await profile(env, me);
    if (p) await run(env, 'UPDATE friend_profiles SET name=?,tz=?,updated=? WHERE user_id=?', name, tz, now(), me);
    else {
      let done = false;
      for (let i = 0; i < 8 && !done; i++) {
        try { await run(env, 'INSERT INTO friend_profiles(user_id,name,code,tz,created,updated) VALUES(?,?,?,?,?,?)', me, name, newCode(), tz, now(), now()); done = true; }
        catch (e) { if (!/UNIQUE|constraint/i.test(String(e && e.message))) throw e; if (await profile(env, me)) { done = true; } }
      }
      if (!done) throw new HttpError(500, 'Could not create friend code');
      await refreshEvents(env, me);
    }
    return overview(env, me, null);
  }

  if (M === 'POST' && path === '/friends/privacy') {
    await limit('friendsWrite', me);
    await requireProfile(env, me);
    const b = await body(req), map = { share: 'share_all', workouts: 'share_workouts', streak: 'share_streak', prs: 'share_prs', plan: 'share_plan', prWeights: 'share_pr_weights' };
    const sets = [], vals = [];
    for (const [k, col] of Object.entries(map)) if (typeof b[k] === 'boolean') { sets.push(col + '=?'); vals.push(b[k] ? 1 : 0); }
    if (sets.length) await run(env, 'UPDATE friend_profiles SET ' + sets.join(',') + ',updated=? WHERE user_id=?', ...vals, now(), me);
    return { ok: true, privacy: privacyOut(await profile(env, me)) };
  }

  if (M === 'POST' && path === '/friends/request') {
    await limit('friendReq', me);
    await requireProfile(env, me);
    const b = await body(req), code = normCode(b.code);
    if (!code) throw new HttpError(400, 'Friend codes look like SL-7K4Q', 'bad_code');
    const target = await one(env, 'SELECT * FROM friend_profiles WHERE code=?', code);
    // Unknown code, or either side blocked the other: same answer, so a block is not revealed.
    if (!target || (target.user_id !== me && await blockedEither(env, me, target.user_id))) throw new HttpError(404, 'No one has that friend code', 'code_not_found');
    if (target.user_id === me) throw new HttpError(400, 'That is your own friend code', 'own_code');
    const l = await linkBetween(env, me, target.user_id);
    if (l && l.status === 'accepted') return { ok: true, status: 'friends', name: target.name };
    if (l && l.a === me) return { ok: true, status: 'pending', name: target.name };
    if (l && l.b === me) { // they already asked me: accept
      await run(env, "UPDATE friend_links SET status='accepted',accepted=? WHERE a=? AND b=?", now(), target.user_id, me);
      return { ok: true, status: 'accepted', name: target.name };
    }
    const pend = await one(env, "SELECT COUNT(*) n FROM friend_links WHERE a=? AND status='pending'", me);
    if (pend && pend.n >= 50) throw new HttpError(429, 'Too many pending requests', 'too_many');
    await run(env, "INSERT INTO friend_links(a,b,status,created) VALUES(?,?,'pending',?)", me, target.user_id, now());
    return { ok: true, status: 'sent', name: target.name };
  }

  if (M === 'POST' && (path === '/friends/accept' || path === '/friends/decline' || path === '/friends/cancel')) {
    await limit('friendsWrite', me);
    const b = await body(req), other = String(b.id || '');
    if (path === '/friends/cancel') await run(env, "DELETE FROM friend_links WHERE a=? AND b=? AND status='pending'", me, other);
    else if (path === '/friends/decline') await run(env, "DELETE FROM friend_links WHERE a=? AND b=? AND status='pending'", other, me);
    else {
      if (await blockedEither(env, me, other)) { await removeLinks(env, me, other); throw new HttpError(404, 'Not found', 'not_found'); }
      await run(env, "UPDATE friend_links SET status='accepted',accepted=? WHERE a=? AND b=? AND status='pending'", now(), other, me);
    }
    return overview(env, me, null);
  }

  if (M === 'POST' && (path === '/friends/remove' || path === '/friends/block')) {
    await limit('friendsWrite', me);
    const b = await body(req), other = String(b.id || '');
    if (!other || other === me) throw new HttpError(400, 'Bad id');
    await removeLinks(env, me, other);
    if (path === '/friends/block') await run(env, 'INSERT OR IGNORE INTO friend_blocks(blocker,blocked,created) VALUES(?,?,?)', me, other, now());
    return { ok: true };
  }

  if (M === 'POST' && path === '/friends/unblock') {
    await limit('friendsWrite', me);
    const b = await body(req);
    await run(env, 'DELETE FROM friend_blocks WHERE blocker=? AND blocked=?', me, String(b.id || ''));
    return { ok: true };
  }
  if (M === 'GET' && path === '/friends/blocked') {
    const rows = await all(env, 'SELECT b.blocked id,b.created,p.name FROM friend_blocks b LEFT JOIN friend_profiles p ON p.user_id=b.blocked WHERE b.blocker=? ORDER BY b.created DESC', me);
    return { blocked: rows.map(r => ({ id: r.id, name: r.name || '', at: r.created })) };
  }

  if (M === 'POST' && path === '/friends/report') {
    await limit('friendReport', me);
    const b = await body(req), target = String(b.id || ''), reason = String(b.reason || '');
    if (!REASONS.includes(reason)) throw new HttpError(400, 'Pick a reason', 'bad_reason');
    if (!target || target === me) throw new HttpError(400, 'Bad id');
    const tp = await profile(env, target);
    if (!tp) throw new HttpError(404, 'Not found', 'not_found');
    const note = String(b.note == null ? '' : b.note).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 500);
    const dup = await one(env, "SELECT id FROM friend_reports WHERE reporter=? AND target=? AND status='open'", me, target);
    if (dup) await run(env, 'UPDATE friend_reports SET reason=?,note=?,created=? WHERE id=?', reason, note, now(), dup.id);
    else await run(env, 'INSERT INTO friend_reports(id,reporter,target,target_name,reason,note,created) VALUES(?,?,?,?,?,?,?)', rid(), me, target, tp.name, reason, note, now());
    return { ok: true };
  }

  if (M === 'POST' && path === '/friends/bump') {
    await limit('friendsWrite', me);
    const b = await body(req), eid = String(b.event || '');
    const e = await one(env, 'SELECT id,user_id,kind FROM friend_events WHERE id=?', eid);
    const ids = await friendIds(env, me);
    if (!e || !ids.includes(e.user_id) || await blockedEither(env, me, e.user_id)) throw new HttpError(404, 'Not found', 'not_found');
    const owner = await profile(env, e.user_id);
    const key = e.kind === 'workout' ? 'share_workouts' : e.kind === 'pr' ? 'share_prs' : 'share_streak';
    if (!shares(owner, key)) throw new HttpError(404, 'Not found', 'not_found');
    const had = await one(env, 'SELECT 1 x FROM friend_bumps WHERE event_id=? AND user_id=?', eid, me);
    if (had) await run(env, 'DELETE FROM friend_bumps WHERE event_id=? AND user_id=?', eid, me);
    else await run(env, 'INSERT OR IGNORE INTO friend_bumps(event_id,user_id,created) VALUES(?,?,?)', eid, me, now());
    const n = await one(env, 'SELECT COUNT(*) n FROM friend_bumps WHERE event_id=?', eid);
    return { ok: true, bumped: !had, bumps: n ? n.n : 0 };
  }

  const pm = M === 'GET' && path.match(/^\/friends\/user\/([A-Za-z0-9_-]{1,64})$/);
  if (pm) { await limit('friendsRead', me); return friendProfile(env, me, pm[1]); }

  throw new HttpError(404, 'Not found');
}
