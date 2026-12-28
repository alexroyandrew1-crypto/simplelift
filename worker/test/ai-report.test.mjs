// In-app AI content reports: POST /ai/report stores reason, note, AI input/output snapshot, app version, time and
// (when signed in) the user id in D1 ai_reports. Validates input, truncates snapshots, rate-limits per IP, sends CORS.
// Run: node test/ai-report.test.mjs   (D1 = sql.js; no network)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build-report'));
const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
const SQL = await initSqlJs(); const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const f of fs.readdirSync(path.join(root, 'migrations')).filter(f => f.endsWith('.sql')).sort()) { try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8')); } catch (e) { /* already in schema */ } }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const o = []; while (st.step()) o.push(st.getAsObject()); st.free(); return o; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return {}; } }
const DB = { prepare: s => new Stmt(s), batch: async l => { for (const s of l) await s.run(); } };
const env = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'https://localhost' };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const tok = crypto.randomBytes(32).toString('hex');
sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)', ['u-report', 'r@x.com', '00', 'x', 1, 1, 1, 'paid']);
sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)', [sha(tok), 'u-report', 'web', 1, Date.now() + 1e9]);
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
let ipn = 0;
const post = async (b, { token, ip = '10.7.0.' + (++ipn % 250), raw } = {}) => {
  const res = await W.fetch(new Request('https://api/ai/report', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, Origin: 'https://localhost', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: raw != null ? raw : JSON.stringify(b) }), env);
  let j = null; try { j = await res.json(); } catch {}
  return { s: res.status, j, h: res.headers };
};
const rows = () => sdb.exec('SELECT * FROM ai_reports ORDER BY created, rowid')[0]?.values.map(v => Object.fromEntries(sdb.exec('SELECT * FROM ai_reports')[0].columns.map((c, i) => [c, v[i]])) ) || [];

console.log('AI report endpoint');
ok(fs.existsSync(path.join(root, 'migrations/0011_ai_reports.sql')), 'migration 0011_ai_reports.sql exists');
sdb.exec('DROP TABLE IF EXISTS ai_reports'); // the endpoint also creates the table itself if the migration has not run yet

let r = await post({ source: 'ai_builder', reason: 'unsafe', note: 'Too much volume for a beginner', input: { goal: 'muscle' }, output: { name: 'Plan', days: [] }, appVersion: '52', lang: 'en', platform: 'android' });
ok(r.s === 200 && r.j && r.j.ok && r.j.id, 'anonymous report is accepted (' + r.s + ')');
ok(r.h.get('Access-Control-Allow-Origin') === 'https://localhost', 'CORS header for the app origin');
let all = rows();
ok(all.length === 1 && all[0].reason === 'unsafe' && all[0].source === 'ai_builder' && all[0].note === 'Too much volume for a beginner', 'report stored with reason, source and note');
ok(all[0] && all[0].user_id == null && all[0].app_version === '52' && all[0].lang === 'en' && all[0].platform === 'android' && all[0].created > 0, 'anonymous report: no user id, app version, language, platform and time stored');
ok(all[0] && /"goal":"muscle"/.test(all[0].input) && /"name":"Plan"/.test(all[0].output), 'AI input and output snapshots stored');

r = await post({ source: 'ai_photo', reason: 'offensive', output: 'x' }, { token: tok });
all = rows();
ok(r.s === 200 && all.length === 2 && all[1].user_id === 'u-report', 'signed-in report stores the user id');
r = await post({ reason: 'wrong' }, { token: 'not-a-real-token' });
all = rows();
ok(r.s === 200 && all[2].user_id == null && all[2].source === 'other', 'invalid token: stored anonymously; missing source becomes "other"');

r = await post({ reason: 'spam' });
ok(r.s === 400, 'unknown reason is rejected (400)');
r = await post({ note: 'no reason' });
ok(r.s === 400, 'missing reason is rejected (400)');
r = await post(null, { raw: '{bad json' });
ok(r.s === 400, 'invalid JSON is rejected (400)');
r = await post(null, { raw: JSON.stringify({ reason: 'other', note: 'x'.repeat(60 * 1024) }) });
ok(r.s === 413, 'oversized body is rejected (413)');
r = await post([1, 2]);
ok(r.s === 400, 'array body is rejected (400)');
{ const res = await W.fetch(new Request('https://api/ai/report', { method: 'GET', headers: { Origin: 'https://localhost' } }), env); ok(res.status === 404 || res.status === 405, 'GET /ai/report is not allowed (' + res.status + ')'); }
{ const res = await W.fetch(new Request('https://api/ai/report', { method: 'OPTIONS', headers: { Origin: 'https://localhost', 'Access-Control-Request-Method': 'POST' } }), env); ok(res.status === 204, 'CORS preflight ok'); }

r = await post({ reason: 'other', note: 'n'.repeat(3000), input: 'i'.repeat(20000), output: 'o'.repeat(20000), appVersion: 'v'.repeat(100) });
all = rows(); const last = all[all.length - 1];
ok(r.s === 200 && last.note.length === 1000 && last.input.length === 6000 && last.output.length === 6000 && last.app_version.length === 20, 'note and snapshots are truncated (1000 / 6000 / 6000)');

{ const ip = '10.8.0.1'; let last = null; const codes = [];
  for (let i = 0; i < 11; i++) { last = await post({ reason: 'other' }, { ip }); codes.push(last.s); }
  ok(codes.slice(0, 10).every(c => c === 200) && codes[10] === 429, 'rate limit: 10 reports per hour per IP, the 11th gets 429 (' + codes.join(',') + ')');
  const other = await post({ reason: 'other' }, { ip: '10.8.0.2' });
  ok(other.s === 200, 'another IP is not affected by the limit'); }

const before = rows().length;
ok(before === 15, 'rejected reports were not stored (' + before + ' rows)');

sdb.run('UPDATE ai_reports SET created=? WHERE id=?', [Date.now() - 91 * 864e5, all[0].id]);
r = await post({ reason: 'other', note: 'fresh' }, { ip: '10.9.0.1' });
ok(r.s === 200 && !rows().some(x => x.id === all[0].id), 'reports older than 90 days are deleted');
console.log(fail ? fail + ' failed' : 'ai-report: all ' + n + ' checks passed');
process.exit(fail ? 1 : 0);
