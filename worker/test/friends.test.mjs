// Friends API tests: friend codes, requests, accept/decline/cancel, block, report, privacy (body weight never returned,
// PR weights hidden when off), fist bumps, weekly board, deletion cascade, rate limits. D1 is mocked with sql.js.
// Run: node test/friends.test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..');
const W = (await import(pathToFileURL(path.join(stageWorker(path.join(dir, '.build-friends')), 'index.mjs')).href)).default;
const SQL = await initSqlJs();
const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const m of fs.readdirSync(path.join(root, 'migrations')).sort()) { try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', m), 'utf8')); } catch (e) { console.log('migration skipped', m, e.message); } }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return { success: true }; } }
const DB = { prepare: s => new Stmt(s), batch: async list => { for (const s of list) await s.run(); } };
const env = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'https://localhost' };
let ip = 1;
const r = async (method, p, b, tok) => { const res = await W.fetch(new Request('http://x' + p, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.1.0.' + (ip++ % 250), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: b ? JSON.stringify(b) : undefined }), env); const txt = await res.text(); let j = null; try { j = JSON.parse(txt); } catch { j = txt; } return { s: res.status, j, txt }; };
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('ok   ' + m); } else { fail++; console.log('FAIL ' + m); } };
const count = sql => sdb.exec(sql)[0]?.values[0][0] ?? 0;
const uid = email => sdb.exec('SELECT id FROM users WHERE email=?', [email])[0].values[0][0];

const pw = 'correct horse 1';
const mk = async email => { const x = await r('POST', '/register', { email, password: pw }); sdb.run('UPDATE users SET verified=1 WHERE email=?', [email]); return x.j.token; };
const DAY = 864e5, tz = new Date().getTimezoneOffset();
// local Monday 00:00 of this week, as epoch ms
const monday = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); })();
let hid = 0;
const wk = (daysAgoFromMonday, dayName, exs, extra = {}) => ({ id: 'h' + (++hid), date: Math.min(Date.now() - 1000, monday + daysAgoFromMonday * DAY + 10 * 36e5), planId: 'p1', planName: 'Plan', dayName, units: 'lb', minutes: 48, exercises: exs, ...extra });
const ex = (name, sets) => ({ name, sets: sets.map(([w, rr]) => ({ w, r: rr })) });

const A = await mk('a@example.com'), B = await mk('b@example.com'), C = await mk('c@example.com'), D = await mk('d@example.com');

// auth required
ok((await r('GET', '/friends')).s === 401, 'friends needs sign-in');
let o = await r('GET', '/friends', null, A);
ok(o.s === 200 && o.j.profile === null, 'no profile before picking a display name');
ok((await r('POST', '/friends/request', { code: 'SL-2222' }, A)).j.error === 'no_profile', 'cannot send requests before picking a name');
ok((await r('POST', '/friends/profile', { name: 'x' }, A)).j.error === 'bad_name', 'too-short display name rejected');
ok((await r('POST', '/friends/profile', { name: 'me@example.com' }, A)).j.error === 'bad_name', 'email as display name rejected');

// histories
// A: 3 workouts this week, plus earlier weeks for PRs
const planA = { id: 'p1', name: 'Fat Loss Full Body – Full Gym, 3 days', created: Date.now() - 35 * DAY, next: 0, days: [{ id: 'd1', name: 'Day 1', exercises: [{ id: 'e1', name: 'Goblet squat', sets: 3, repMin: 12, repMax: 12, weight: 40 }] }] };
const histA = [
  wk(-21, 'Full body', [ex('Bench press', [[135, 5]]), ex('Back squat', [[185, 8]])]),
  wk(-14, 'Full body', [ex('Bench press', [[155, 5]]), ex('Back squat', [[185, 8]])]),
  wk(-7, 'Full body', [ex('Bench press', [[155, 6]]), ex('Lat pulldown', [[100, 12]])]),
  wk(0, 'Push Day', [ex('Bench press', [[165, 5]]), ex('Back squat', [[205, 5]])]),
  wk(0.5, 'Pull Day', [ex('Lat pulldown', [[110, 12]])]),
  wk(1, 'Leg Day', [ex('Back squat', [[205, 8]])]),
];
const put = (tok, history, plans = [planA], extra = {}, deleted = []) => r('PUT', '/data', { data: { deleted, version: 1, settings: { units: 'lb', bodyWeight: 199 }, plans, activePlanId: plans[0] && plans[0].id, history, bodyWeight: 199, ...extra }, updatedAt: Date.now() }, tok);
const pa = await put(A, histA);  ok(pa.s === 200, 'A syncs workouts ' + JSON.stringify(pa.j));

for (const [tok, name] of [[A, 'Alex'], [B, 'Jordan'], [C, 'Sam'], [D, 'Taylor']]) {
  const x = await r('POST', '/friends/profile', { name, tz }, tok);
  ok(x.s === 200 && x.j.profile && x.j.profile.name === name && /^SL-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/.test(x.j.profile.code), name + ' gets a friend code ' + (x.j.profile && x.j.profile.code));
}
const codeOf = async tok => (await r('GET', '/friends', null, tok)).j.profile.code;
const cA = await codeOf(A), cB = await codeOf(B), cC = await codeOf(C), cD = await codeOf(D);
ok(new Set([cA, cB, cC, cD]).size === 4, 'codes are unique');
o = await r('GET', '/friends', null, B);
ok(o.j.profile.privacy.share === false, 'new profile is Private (master switch off)');
ok(o.j.profile.privacy.prWeights === true, 'PR weights shown by default once PRs are shared');

// requests
ok((await r('POST', '/friends/request', { code: cA }, A)).j.error === 'own_code', 'own code rejected');
ok((await r('POST', '/friends/request', { code: 'SL-ZZZZ' }, A)).j.error === 'code_not_found', 'unknown code -> code_not_found');
ok((await r('POST', '/friends/request', { code: 'nope!' }, A)).j.error === 'bad_code', 'malformed code -> bad_code');
let q = await r('POST', '/friends/request', { code: cB.toLowerCase().replace('-', ' ') }, A);
ok(q.s === 200 && q.j.status === 'sent', 'A requests B by code (case/spacing tolerant)');
q = await r('POST', '/friends/request', { code: cB }, A);
ok(q.j.status === 'pending', 'duplicate request stays pending');
o = await r('GET', '/friends', null, B);
ok(o.j.incoming.length === 1 && o.j.incoming[0].name === 'Alex', 'B sees incoming request from Alex');
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(o.j.outgoing.length === 1 && o.j.outgoing[0].name === 'Jordan', 'A sees outgoing request');
const bId = o.j.outgoing[0].id;
// cancel outgoing
await r('POST', '/friends/cancel', { id: bId }, A);
ok((await r('GET', '/friends', null, B)).j.incoming.length === 0, 'outgoing request can be cancelled');
await r('POST', '/friends/request', { code: cB }, A);
// decline
const aId = (await r('GET', '/friends', null, B)).j.incoming[0].id;
await r('POST', '/friends/decline', { id: aId }, B);
ok((await r('GET', '/friends', null, B)).j.incoming.length === 0 && (await r('GET', '/friends', null, A)).j.outgoing.length === 0, 'decline removes the request');
await r('POST', '/friends/request', { code: cB }, A);
await r('POST', '/friends/accept', { id: aId }, B);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(o.j.friends.length === 1 && o.j.friends[0].name === 'Jordan' && o.j.outgoing.length === 0, 'accept makes them friends');
// reverse request auto-accepts
await r('POST', '/friends/request', { code: cC }, A);
q = await r('POST', '/friends/request', { code: cA }, C);
ok(q.j.status === 'accepted', 'requesting someone who already requested you accepts');
await r('POST', '/friends/request', { code: cD }, B);

// privacy: B private -> A sees nothing of B
const bUid = uid('b@example.com');
const hB = [wk(-3, 'Push', [ex('Bench press', [[225, 5]])]), wk(0, 'Push Day', [ex('Bench press', [[235, 5]])]), wk(1, 'Legs', [ex('Back squat', [[315, 5]])])];
await put(B, hB);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
let rowB = o.j.board.find(x => x.name === 'Jordan');
ok(rowB && rowB.workouts === null && rowB.streak === null, 'private friend: board hides workouts and streak');
ok(o.j.feed.length === 0, 'private friend: nothing in the feed');
let fp = await r('GET', '/friends/user/' + bUid, null, A);
ok(fp.s === 200 && fp.j.private === true && fp.j.streak === undefined && fp.j.month === undefined && fp.j.prs === undefined && fp.j.plan === undefined, 'private friend profile shows only name');
ok((await r('GET', '/friends/user/' + uid('d@example.com'), null, A)).s === 404, 'non-friend profile is not visible');

// B shares everything
await r('POST', '/friends/privacy', { share: true }, B);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
rowB = o.j.board.find(x => x.name === 'Jordan');
ok(rowB.workouts === 2, 'shared friend: board shows workouts this week (' + rowB.workouts + ')');
ok(rowB.streak === 2, 'shared friend: weekly streak (' + rowB.streak + ')');
const meRow = o.j.board.find(x => x.me);
ok(meRow && meRow.workouts === 3, 'board includes You with own workouts (' + (meRow && meRow.workouts) + ')');
ok(o.j.board[0].rank === 1 && o.j.board.every((x, i, arr) => i === 0 || x.rank >= arr[i - 1].rank), 'board ranked');
ok(o.j.board.findIndex(x => x.me) < o.j.board.findIndex(x => x.name === 'Jordan'), 'more workouts ranks higher');
ok(!/"bodyWeight"/.test(o.txt) && !/:199([,}\]])/.test(o.txt), 'overview never contains body weight');
const kinds = o.j.feed.map(x => x.kind);
ok(kinds.includes('workout') && kinds.includes('pr'), 'feed has workout and PR events: ' + kinds.join(','));
const prItem = o.j.feed.find(x => x.kind === 'pr' && x.name === 'Bench press');
ok(prItem && prItem.w === 235 && prItem.r === 5, 'PR shows weight by default: ' + JSON.stringify(prItem));
const wItem = o.j.feed.find(x => x.kind === 'workout' && x.day === 'Push Day');
ok(wItem && wItem.ex === 1 && wItem.min === 48, 'workout event has exercise count and duration');
fp = await r('GET', '/friends/user/' + bUid, null, A);
// month counts workouts in the current calendar month; the seeded week can fall in the previous month (e.g. Jan 1).
const monthStart = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); })();
const monthEnd = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); })();
const expectMonth = hB.filter(w => w.date >= monthStart && w.date < monthEnd).length;
ok(fp.j.month === expectMonth && fp.j.prs && fp.j.prs.length >= 1 && fp.j.prs[0].w > 0 && fp.j.plan && fp.j.plan.name, 'friend profile: month, PRs with weights, plan (month ' + fp.j.month + ', expected ' + expectMonth + ')');
ok(!/"bodyWeight"/.test(fp.txt) && !/:199([,}\]])/.test(fp.txt) && !/"weight"\s*:\s*40/.test(fp.txt) && !JSON.stringify(fp.j.plan).includes('"weight"'), 'friend profile never contains body weight or plan weights');

// PR weights off
await r('POST', '/friends/privacy', { prWeights: false }, B);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
const pr2 = o.j.feed.find(x => x.kind === 'pr');
ok(pr2 && pr2.w === undefined && pr2.r > 0, 'PR weights hidden when toggled off (feed)');
fp = await r('GET', '/friends/user/' + bUid, null, A);
ok(fp.j.prs.every(x => x.w === undefined) && !/"w":/.test(JSON.stringify(fp.j.prs)), 'PR weights hidden when toggled off (profile)');
await r('POST', '/friends/privacy', { prWeights: true, workouts: false }, B);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(!o.j.feed.some(x => x.kind === 'workout') && o.j.board.find(x => x.name === 'Jordan').workouts === null, 'workouts toggle off hides workout events and board count');
fp = await r('GET', '/friends/user/' + bUid, null, A);
ok(fp.j.month === undefined && fp.j.prs, 'workouts off hides workouts this month, PRs still shown');
await r('POST', '/friends/privacy', { workouts: true, plan: false, streak: false }, B);
fp = await r('GET', '/friends/user/' + bUid, null, A);
ok(fp.j.plan === undefined && fp.j.streak === undefined, 'plan and streak toggles off hide them');
ok((await r('GET', '/friends', null, A)).j.board.find(x => x.name === 'Jordan').streak === null, 'streak off hides streak on board');
await r('POST', '/friends/privacy', { plan: true, streak: true }, B);

// fist bumps
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
const ev = o.j.feed[0];
let bp = await r('POST', '/friends/bump', { event: ev.id }, A);
ok(bp.j.bumped === true && bp.j.bumps === 1, 'fist bump adds');
bp = await r('POST', '/friends/bump', { event: ev.id }, A);
ok(bp.j.bumped === false && bp.j.bumps === 0, 'fist bump toggles off');
await r('POST', '/friends/bump', { event: ev.id }, A);
const bc = await r('POST', '/friends/accept', { id: bUid }, D);
await r('POST', '/friends/bump', { event: ev.id }, D); 
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(o.j.feed[0].bumps === 2 && o.j.feed[0].bumped === true, 'bump count across friends, own bump marked');
ok((await r('POST', '/friends/bump', { event: ev.id }, C)).s === 404, 'non-friend cannot bump');
// hidden events cannot be bumped
await r('POST', '/friends/privacy', { share: false }, B);
ok((await r('POST', '/friends/bump', { event: ev.id }, A)).s === 404, 'cannot bump an event the owner no longer shares');
await r('POST', '/friends/privacy', { share: true }, B);

// streak milestone event
const histC = []; for (let i = 0; i < 5; i++) histC.push(wk(-7 * i, 'Full body', [ex('Squat', [[100 + i, 5]])]));
await put(C, histC, [planA]);
await r('POST', '/friends/privacy', { share: true }, C);
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(o.j.feed.some(x => x.kind === 'streak' && x.weeks === 4 && x.user.name === 'Sam'), 'streak milestone event in feed');

// deleted workout removes its event
const before = (await r('GET', '/friends', null, A)).j.feed.filter(x => x.kind === 'workout' && x.user.name === 'Jordan').length;
await put(B, hB.slice(0, 2), [planA], {}, [hB[2].id]);
const after = (await r('GET', '/friends', null, A)).j.feed.filter(x => x.kind === 'workout' && x.user.name === 'Jordan').length;
ok(before === 3 && after === 2, 'deleted workout disappears from friends feed (' + before + ' -> ' + after + ')');

// report
ok((await r('POST', '/friends/report', { id: bUid, reason: 'nonsense' }, A)).s === 400, 'report needs a valid reason');
ok((await r('POST', '/friends/report', { id: bUid, reason: 'harassment', note: 'rude' }, A)).s === 200, 'report stored');
ok(count("SELECT COUNT(*) FROM friend_reports WHERE reason='harassment' AND note='rude'") === 1, 'report row saved for review');

// block
const cUid = uid('c@example.com');
ok((await r('POST', '/friends/block', { id: cUid }, A)).s === 200, 'block');
o = await r('GET', '/friends', null, A); if (process.env.DBG) console.log('FEED', JSON.stringify((o.j.feed||[]).map(x=>[x.kind,x.user.name,x.day||x.name||x.weeks])));
ok(!o.j.friends.some(f => f.name === 'Sam'), 'block removes the friendship');
ok((await r('POST', '/friends/request', { code: cA }, C)).j.error === 'code_not_found', 'blocked user cannot send a request');
ok((await r('POST', '/friends/request', { code: cC }, A)).j.error === 'code_not_found', 'blocker cannot send a request while blocked');
ok((await r('GET', '/friends/blocked', null, A)).j.blocked.some(x => x.name === 'Sam'), 'blocked list');
await r('POST', '/friends/unblock', { id: cUid }, A);
ok((await r('POST', '/friends/request', { code: cC }, A)).j.status === 'sent', 'after unblock a request works again');

// remove
await r('POST', '/friends/remove', { id: bUid }, A);
ok((await r('GET', '/friends', null, B)).j.friends.every(f => f.name !== 'Alex') && (await r('GET', '/friends', null, A)).j.friends.length === 0, 'remove friend removes both sides');

// invite web page
let pg = await r('GET', '/f/' + cA);
ok(pg.s === 200 && pg.txt.includes(cA) && /Google Play/.test(pg.txt), 'invite link web fallback page shows the code');
pg = await r('GET', '/f/SL-0000');
ok(pg.s === 404, 'invalid invite code page is 404');

// rate limit friend requests: 20 per hour per user
let limited = false;
for (let i = 0; i < 25; i++) { const x = await r('POST', '/friends/request', { code: 'SL-ZZZZ' }, D); if (x.s === 429) { limited = true; break; } }
ok(limited, 'friend requests are rate limited');

// deletion cascade
await r('POST', '/friends/request', { code: cB }, D);
const dUid = uid('d@example.com');
await r('POST', '/friends/report', { id: bUid, reason: 'spam' }, D);
await r('POST', '/friends/report', { id: dUid, reason: 'spam', note: 'about D' }, B);
ok(count("SELECT COUNT(*) FROM friend_reports WHERE target='" + dUid + "'") === 1, 'B reported D before D is deleted');
sdb.run('INSERT INTO friend_bumps(event_id,user_id,created) SELECT id, ?, 1 FROM friend_events WHERE user_id=? LIMIT 1', [dUid, bUid]);
await r('POST', '/friends/block', { id: cUid }, D);
const del = await r('POST', '/auth/delete-account', { password: pw, confirm: 'DELETE' }, D);
ok(del.s === 200, 'D deletes account');
ok(count("SELECT COUNT(*) FROM friend_profiles WHERE user_id='" + dUid + "'") === 0, 'deletion removes display name / profile');
ok(count("SELECT COUNT(*) FROM friend_links WHERE a='" + dUid + "' OR b='" + dUid + "'") === 0, 'deletion removes friend links');
ok(count("SELECT COUNT(*) FROM friend_blocks WHERE blocker='" + dUid + "' OR blocked='" + dUid + "'") === 0, 'deletion removes blocks');
ok(count("SELECT COUNT(*) FROM friend_events WHERE user_id='" + dUid + "'") === 0, 'deletion removes events');
ok(count("SELECT COUNT(*) FROM friend_bumps WHERE user_id='" + dUid + "'") === 0, 'deletion removes fist bumps');
ok(count("SELECT COUNT(*) FROM friend_reports WHERE reporter='" + dUid + "'") === 0, 'deletion removes reports by the user');
ok(count("SELECT COUNT(*) FROM friend_reports WHERE target='" + dUid + "'") === 0, 'deletion does not keep the deleted user id on reports about them');
ok(count("SELECT COUNT(*) FROM friend_reports WHERE target_name='Taylor'") === 0, 'deletion does not keep the deleted user display name on reports about them');
ok(count("SELECT COUNT(*) FROM friend_profiles WHERE user_id='" + bUid + "'") === 1, 'other users untouched');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
