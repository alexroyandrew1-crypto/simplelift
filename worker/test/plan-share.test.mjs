// node worker/test/plan-share.test.mjs — shared plan links: create, fetch, web page, limits, rate limit, weights stripped.
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), b = stageWorker(path.join(dir, '.build-share'));
const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

// tiny in-memory D1 stand-in for the statements the share routes use
function fakeDB() {
  const shares = new Map(), rl = new Map();
  return { shares, prepare(sql) { let a = []; const st = { bind(...x) { a = x; return st; },
    async run() {
      if (/^CREATE TABLE/.test(sql)) return {};
      if (/^INSERT INTO shared_plans/.test(sql)) { if (shares.has(a[0])) throw new Error('UNIQUE constraint failed'); shares.set(a[0], { plan: a[1], created: a[2], expires: a[3] }); return {}; }
      if (/^DELETE FROM shared_plans/.test(sql)) { for (const [k, v] of shares) if (v.expires < a[0]) shares.delete(k); return {}; }
      if (/^DELETE FROM rl/.test(sql)) return {};
      throw new Error('unexpected run ' + sql);
    },
    async first() {
      if (/INSERT INTO rl/.test(sql)) { const v = (rl.get(a[0]) || 0) + 1; rl.set(a[0], v); return { n: v }; }
      if (/FROM shared_plans/.test(sql)) { const r = shares.get(a[0]); return r ? { plan: r.plan, expires: r.expires } : null; }
      throw new Error('unexpected first ' + sql);
    } }; return st; } };
}
const env = { ALLOWED_ORIGIN: 'https://alexroyandrew1-crypto.github.io,https://localhost', DB: fakeDB() };
const post = (plan, ip = '1.1.1.1') => W.fetch(new Request('https://api/plans/share', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, Origin: 'https://localhost' }, body: JSON.stringify({ plan }) }), env);
const PLAN = { id: 'secret-id', name: 'Fat Loss Full Body – Full Gym, 3 days', schedule: 'week', email: 'someone@example.com',
  days: [{ id: 'd1', name: 'Full Body A', rest: false, exercises: [{ id: 'e1', name: 'Barbell Back Squat', sets: 3, repMin: 10, repMax: 12, weight: 185, rest: 75, note: '' }, { name: 'Plank', sets: 3, repMin: 30, repMax: 60, weight: '' }] },
    { name: 'Tue · Rest', rest: true, exercises: [] }] };

let r = await post(PLAN); let j = await r.json();
ok(r.status === 200 && /^[A-Za-z0-9]{8}$/.test(j.id) && j.path === '/p/' + j.id, 'POST /plans/share returns a short id');
ok(r.headers.get('Access-Control-Allow-Origin') === 'https://localhost', 'CORS for the app origin');
const stored = JSON.parse([...env.DB.shares.values()][0].plan);
ok(!JSON.stringify(stored).includes('weight') && !JSON.stringify(stored).includes('185'), 'weights are not stored');
ok(!JSON.stringify(stored).includes('example.com') && !JSON.stringify(stored).includes('secret-id') && !JSON.stringify(stored).includes('"id"'), 'no personal data or ids stored');

r = await W.fetch(new Request('https://api/plans/share/' + j.id), env); const g = await r.json();
ok(r.status === 200 && g.plan.name === PLAN.name && g.plan.days.length === 2 && g.plan.days[0].exercises[0].name === 'Barbell Back Squat' && g.plan.days[0].exercises[0].repMax === 12 && g.plan.days[1].rest === true, 'GET /plans/share/<id> returns the same plan');
r = await W.fetch(new Request('https://api/plans/share/zzzzzzzz'), env); ok(r.status === 404, 'unknown id -> 404');

r = await W.fetch(new Request('https://api/p/' + j.id), env); let html = await r.text();
ok(r.status === 200 && /text\/html/.test(r.headers.get('Content-Type')) && html.includes('Fat Loss Full Body') && html.includes('Barbell Back Squat') && html.includes('3 × 10–12') && html.includes('Get it on Google Play') && html.includes('play.google.com/store/apps/details?id=app.simplelift'), 'GET /p/<id> shows the branded page with summary and Play button');
ok(!html.includes('185'), 'web page shows no weights');
r = await W.fetch(new Request('https://api/p/zzzzzzzz'), env); ok(r.status === 404 && /Plan not found/.test(await r.text()), 'unknown web link -> 404 page');
r = await W.fetch(new Request('https://api/p/<script>'), env); ok(r.status === 404, 'bad id rejected');

r = await post({ name: 'x', days: [{ name: 'A', exercises: [] }] }); ok(r.status === 400, 'plan without exercises -> 400');
r = await post({ name: 'big', days: [{ name: 'A', exercises: Array.from({ length: 20 }, (_, i) => ({ name: 'Exercise ' + i + ' ' + 'x'.repeat(300), sets: 3, repMin: 8, repMax: 12 })) }, ...Array.from({ length: 13 }, () => ({ name: 'B', exercises: Array.from({ length: 20 }, (_, i) => ({ name: 'Row ' + i + ' ' + 'y'.repeat(300), sets: 3 })) }))] });
ok(r.status === 413, 'oversized body -> 413');

let last; for (let i = 0; i < 31; i++) last = await post(PLAN, '9.9.9.9');
ok(last.status === 429, 'rate limit: 31st share in an hour from one IP -> 429');

r = await W.fetch(new Request('https://api/.well-known/assetlinks.json'), env); const al = await r.json();
ok(r.status === 200 && al[0].target.package_name === 'app.simplelift', 'assetlinks.json served');

// expiry
const id = j.id; env.DB.shares.get(id).expires = Date.now() - 1;
r = await W.fetch(new Request('https://api/plans/share/' + id), env); ok(r.status === 404, 'expired link -> 404');

// AI edit prompt
const AI = await import(pathToFileURL(path.join(b, 'ai.js')).href);
const ed = AI.normEdit({ instruction: 'swap squats for leg press', plan: { name: 'P', days: [{ name: 'A', exercises: [{ name: 'Squat', sets: 3, repMin: 8, repMax: 12, weight: 100 }] }] } });
ok(ed && !JSON.stringify(ed).includes('weight'), 'normEdit keeps instruction and plan, drops weights');
const m = AI.messages('plan', { edit: ed }); ok(/updating an existing/i.test(m[0].content) && m[1].content.includes('leg press'), 'edit prompt used when edit is present');
ok(AI.normEdit({ instruction: '' }) === null && AI.normEdit(undefined) === null, 'no edit -> normal plan generation');
console.log(`${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
