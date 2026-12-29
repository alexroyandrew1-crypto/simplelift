#!/usr/bin/env node
// Quality eval for My Bench Pad AI routes against a running worker (real models), or offline with --mock.
//
// Real models, with the Workers AI binding remote and D1 local. Do NOT use `wrangler dev --remote`: that points D1 at the remote database too.
//   cd worker
//   npx wrangler d1 execute simplelift --local --file schema.sql
//   for f in migrations/*.sql; do npx wrangler d1 execute simplelift --local --file $f; done
//   sed 's/^binding = "AI"$/binding = "AI"\nremote = true/' wrangler.toml > .wrangler-eval.toml
//   npx wrangler dev --config .wrangler-eval.toml --port 8797 --var AI_DAILY_LIMIT:100 --var AI_GLOBAL_DAILY_LIMIT:1000   (another terminal)
//   node scripts/eval-ai.mjs --url http://127.0.0.1:8797
// Grok comparison: start the dev server with --var AI_PROVIDER:xai (needs XAI_API_KEY in .dev.vars) and run with --label grok.
//
// Offline plumbing check (no network, mocked Workers AI):  node scripts/eval-ai.mjs --mock
//
// The script signs up a throwaway account on the LOCAL dev database and marks it verified + paid there.
// It never touches the remote database. Results go to scripts/eval-results-<label>.json (model output only, no secrets).
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CASES, evaluate } from './eval-cases.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const mock = args.includes('--mock');
const url = opt('--url', 'http://127.0.0.1:8797').replace(/\/+$/, '');
const label = opt('--label', mock ? 'mock' : 'workers-ai');
const here = path.dirname(fileURLToPath(import.meta.url)), workerDir = path.join(here, '..');

async function post(p, body, tok) {
  const t0 = Date.now();
  const r = await fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { }
  return { s: r.status, j, ms: Date.now() - t0 };
}

async function liveToken() {
  const email = 'eval-' + crypto.randomBytes(4).toString('hex') + '@example.com', password = crypto.randomBytes(12).toString('hex');
  const reg = await post('/register', { email, password });
  if (reg.s >= 300 && reg.s !== 409) throw new Error('register failed: ' + reg.s + ' ' + JSON.stringify(reg.j));
  const sql = "UPDATE users SET verified=1, plan='paid' WHERE email='" + email + "'";
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'simplelift', '--local', '--command', sql], { cwd: workerDir, stdio: 'ignore' });
  const tok = reg.j && reg.j.token; // register already returns a session token; verification is checked per request
  if (!tok) throw new Error('register gave no token');
  return tok;
}

// ---- mock mode: run the worker in-process with a fake Workers AI binding ----
async function mockSetup() {
  const { stageWorker } = await import(pathToFileURL(path.join(workerDir, 'test', 'load-worker.mjs')).href);
  const b = stageWorker(path.join(workerDir, 'test', '.build-eval'));
  const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
  const { default: initSqlJs } = await import('sql.js');
  const SQL = await initSqlJs(); const sdb = new SQL.Database();
  sdb.exec(fs.readFileSync(path.join(workerDir, 'schema.sql'), 'utf8'));
  for (const f of fs.readdirSync(path.join(workerDir, 'migrations')).sort()) { try { sdb.exec(fs.readFileSync(path.join(workerDir, 'migrations', f), 'utf8')); } catch (e) { if (!/duplicate column/.test(e.message)) throw e; } }
  class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
    _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const o = []; while (st.step()) o.push(st.getAsObject()); st.free(); return o; }
    async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return {}; } }
  const DB = { prepare: s => new Stmt(s), batch: async l => { for (const s of l) await s.run(); } };
  const tok = crypto.randomBytes(32).toString('hex');
  sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)', ['ev', 'ev@example.com', '00', 'x', 1, 1, 1, 'paid']);
  sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)', [crypto.createHash('sha256').update(tok).digest('hex'), 'ev', 'web', 1, Date.now() + 1e9]);
  // canned but schema-valid answers, chosen per request so the checks exercise the scoring
  const AI = { run: async (model, req) => ({ response: JSON.stringify(canned(req)), usage: { prompt_tokens: 1200, completion_tokens: 900 } }) };
  const env = { DB, AI, AI_DAILY_LIMIT: '100', AI_GLOBAL_DAILY_LIMIT: '1000' };
  globalThis.fetch = async (u, o) => W.fetch(new Request(u, o), env);
  return tok;
}
function canned(req) {
  const user = JSON.stringify(req.messages[1].content);
  const ex = (name) => ({ name, sets: 3, repMin: 8, repMax: 10, rest: 90, note: '' });
  const day = (name, list) => ({ name, rest: false, estMinutes: 45, exercises: list.map(ex) });
  const rest = (name) => ({ name, rest: true, estMinutes: 0, exercises: [] });
  if (user.includes('swap squats for leg press')) return { name: 'x', notes: '', days: [day('Day A', ['Leg Press', 'Barbell Bench Press']), day('Day B', ['Deadlift', 'Running'])] };
  if (user.includes('make it 4 days')) return { name: 'x', notes: '', days: [day('1', ['Squat']), day('2', ['Bench Press']), day('3', ['Deadlift']), day('4', ['Row'])] };
  if (user.includes('no running')) return { name: 'x', notes: '', days: [day('Day A', ['Barbell Back Squat']), day('Day B', ['Deadlift'])] };
  if (user.includes('Push Day')) return { name: 'x', notes: '', days: [day('Push', ['Bench Press', 'Incline DB Press', 'Shoulder Press', 'Lateral Raises', 'Tricep Pushdown']), day('Pull', ['Deadlift', 'Pull ups', 'Barbell Row', 'Face pulls', 'Barbell Curl'])], unparsed: [] };
  if (user.includes('monday legs')) return { name: 'x', notes: '', days: [day('Monday', ['Squats']), day('Wednesday', ['Bench']), day('Friday', ['Deadlift'])], unparsed: [] };
  if (user.includes('Day | Exercise')) return { name: 'x', notes: '', days: [day('A', ['Back Squat', 'Romanian Deadlift']), day('B', ['Bench Press', 'Dumbbell Lateral Raise'])], unparsed: [] };
  if (user.includes('W0RKOUT')) return { name: 'x', notes: '', days: [day('Workout A', ['Barbell Bench Press', 'Incline Dumbbell Press', 'Cable Flye', 'Tricep Overhead Extension']), day('Workout B', ['Lat Pulldown', 'Seated Cable Row', 'Dumbbell Hammer Curl'])], unparsed: [] };
  if (user.includes('bodyweight')) return { name: 'x', notes: '', days: [day('Mon', ['Push-up', 'Bodyweight Squat']), rest('Tue'), day('Wed', ['Inverted Row']), rest('Thu'), day('Fri', ['Lunge']), rest('Sat'), rest('Sun')] };
  if (user.includes('dumbbells')) return { name: 'x', notes: '', days: [day('Mon', ['Goblet Squat']), rest('Tue'), day('Wed', ['Dumbbell Bench Press']), rest('Thu'), day('Fri', ['Dumbbell Row']), rest('Sat'), rest('Sun')] };
  return { name: 'x', notes: '', days: [day('Mon', ['Bench Press']), day('Tue', ['Row']), rest('Wed'), day('Thu', ['Squat']), day('Fri', ['Overhead Press']), rest('Sat'), rest('Sun')] };
}

const tok = mock ? await mockSetup() : await liveToken();
const results = [];
for (const c of CASES) {
  const r = await post(c.route, c.body, tok);
  const plan = r.j && r.j.plan;
  const problems = r.s === 200 ? evaluate(c, plan) : ['HTTP ' + r.s + ' ' + JSON.stringify(r.j)];
  results.push({ id: c.id, status: r.s, provider: r.j && r.j.provider, model: r.j && r.j.model, ms: r.ms, pass: problems.length === 0, problems, plan });
  console.log((problems.length ? 'FAIL' : 'PASS') + '  ' + c.id + '  [' + ((r.j && r.j.provider) || '-') + ' ' + ((r.j && r.j.model) || '') + ', ' + r.ms + ' ms]' + (problems.length ? '  ' + problems.join('; ') : ''));
}
const passed = results.filter(r => r.pass).length;
console.log('\n' + passed + '/' + results.length + ' passed (' + label + ')');
fs.writeFileSync(path.join(here, 'eval-results-' + label + '.json'), JSON.stringify({ label, at: new Date().toISOString(), passed, total: results.length, results }, null, 2));
