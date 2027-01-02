// Offline tests for the AI routes: auth/verified gate, missing key, budget cap, daily + global caps, validation, spend tracking, /ai/budget.
// Run: node test/ai.test.mjs   (D1 = sql.js, xAI = fake fetch; no network, no real key)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build'));
const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
const AI = await import(pathToFileURL(path.join(b, 'ai.js')).href);
const SQL = await initSqlJs(); const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8').replace(/CREATE TABLE IF NOT EXISTS ai_[\s\S]*$/, '').replace(/-- v16[^\n]*\n/, ''));
sdb.exec(fs.readFileSync(path.join(root, 'migrations/0003_ai.sql'), 'utf8'));
sdb.exec(fs.readFileSync(path.join(root, 'migrations/0004_plans_admin.sql'), 'utf8')); sdb.exec(fs.readFileSync(path.join(root, 'migrations/0005_watches.sql'), 'utf8'));
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const o = []; while (st.step()) o.push(st.getAsObject()); st.free(); return o; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return {}; } }
const DB = { prepare: s => new Stmt(s), batch: async l => { for (const s of l) await s.run(); } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const mkUser = (id, verified, plan = 'paid', email = id + '@x.com') => { const tok = crypto.randomBytes(32).toString('hex');
  sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)', [id, email, '00', 'x', 1, 1, verified, plan]);
  sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)', [sha(tok), id, 'web', 1, Date.now() + 1e9]); return tok; };
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const good = { name: 'Push Pull Legs', notes: 'n', unknown: 1, days: [
  { name: 'Mon · Push', rest: false, estMinutes: 55, exercises: [{ name: 'Barbell Bench Press', sets: 99, repMin: 10, repMax: 6, rest: 9999, note: 'x', evil: '<script>' }, ...Array.from({length:20},(_,i)=>({ name: 'Cable Fly ' + (i+1), sets: 3, repMin: 12, repMax: 15, rest: 60, note: '' }))] },
  { name: 'Tue · Rest', rest: true, estMinutes: 0, exercises: [] }, ...Array(9).fill({ name: 'X', rest: false, estMinutes: 30, exercises: [{ name: 'Squat', sets: 3, repMin: 5, repMax: 5, rest: 180, note: '' }] })], unparsed: ['?? line'] };
let reply = { content: JSON.stringify(good), usage: { prompt_tokens: 1500, completion_tokens: 2000, total_tokens: 3500 }, status: 200 }, seen = null;
const FETCH = async (url, o) => { seen = { url, o }; if (reply.throw) throw new Error('net');
  return new Response(JSON.stringify({ choices: [{ message: { content: reply.content } }], usage: reply.usage }), { status: reply.status }); };
let mails = []; const SEND_MAIL = async (e, m) => { if (mailDown) throw new Error('down'); mails.push(m); }; let mailDown = false;
const env = { DB, FETCH, SEND_MAIL, OWNER_ALERT_EMAIL: 'owner@example.com', AI_DAILY_LIMIT: '3', AI_GLOBAL_DAILY_LIMIT: '5', AI_SPEND_CAP_USD: '20' };
const call = async (p, tok, body, e = env, method = 'POST') => { const r = await W.fetch(new Request('https://a' + p, { method, headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: method === 'POST' ? JSON.stringify(body || {}) : undefined }), e); return { s: r.status, j: await r.json() }; };
const tv = mkUser('v1', 1), tu = mkUser('u1', 0), tv2 = mkUser('v2', 1), tv3 = mkUser('v3', 1);
const answers = { answers: { goal: 'muscle', days: 4, minutes: 60, equipment: 'full', injuries: 'knee', focus: ['chest'] } };
const tf = mkUser('f1', 1, 'free'), tadm = mkUser('ad1', 1, 'free', 'admin@example.com'), tadmU = mkUser('ad2', 0, 'paid', 'boss@x.com');
console.log('gates');
ok((await call('/ai/plan', null, answers)).s === 401, 'not signed in -> 401');
let r = await call('/ai/plan', tu, answers); ok(r.s === 403 && r.j.error === 'unverified', 'unverified -> 403 unverified');
r = await call('/ai/plan', tv, answers); ok(r.s === 503 && r.j.error === 'ai_unavailable' && !r.j.reason, 'no XAI_API_KEY -> 503 ai_unavailable');
env.XAI_API_KEY = 'test-key-not-real';
console.log('happy path + validation');
r = await call('/ai/plan', tv, answers);
ok(r.s === 200 && r.j.ai && r.j.remaining === 2, 'plan ok, remaining 2');
const d0 = r.j.plan.days[0], e0 = d0.exercises[0];
ok(r.j.plan.days.length === 7, 'days capped at 7'); ok(d0.exercises.length === 12, 'exercises capped at 12');
ok(e0.sets === 10 && e0.rest === 600 && e0.repMin === 6 && e0.repMax === 10, 'sets/rest clamped, reps swapped'); ok(!('evil' in e0) && !('unknown' in r.j.plan), 'unknown fields dropped');
ok(d0.estMinutes >= 15 && d0.estMinutes <= 180 && d0.estMinutes !== 55, 'estMinutes recalculated realistically');
const sent = JSON.parse(seen.o.body); ok(sent.model === 'grok-4.3' && sent.response_format.type === 'json_schema' && sent.max_tokens === 4000, 'model/json_schema/max_tokens sent');
ok(seen.o.headers.Authorization === 'Bearer test-key-not-real' && !JSON.stringify(r.j).includes('test-key'), 'key only in header, never returned');
ok(!JSON.stringify(sdb.exec('SELECT * FROM ai_usage')).includes('knee'), 'no plan text stored');
r = await call('/ai/parse', tv, { text: 'Bench 3x5\n'.repeat(2000) });
ok(r.s === 200 && Array.isArray(r.j.unparsed) && r.j.unparsed[0] === '?? line', 'parse ok with unparsed');
ok(JSON.parse(seen.o.body).messages[1].content.length <= 6000, 'input text capped at 6000');
reply.content = 'not json'; r = await call('/ai/plan', tv, answers); ok(r.s === 502 && r.j.error === 'ai_failed' && r.j.remaining === 0, 'bad JSON -> 502 ai_failed (counted)');
r = await call('/ai/plan', tv, answers); ok(r.s === 429 && r.j.error === 'limit' && r.j.remaining === 0 && /T00:00:00/.test(r.j.resetsAt), 'per-user daily cap -> 429 limit + resetsAt');
reply.content = JSON.stringify(good);
console.log('global cap');
ok((await call('/ai/plan', tv2, answers)).s === 200, 'user2 call 4 globally'); ok((await call('/ai/plan', tv2, answers)).s === 200, 'user2 call 5 globally');
r = await call('/ai/plan', tv3, answers); ok(r.s === 429 && r.j.error === 'limit', 'global cap -> 429');
ok(sdb.exec("SELECT count FROM ai_usage WHERE user_id='v3'")[0].values[0][0] === 0, 'user not charged when global cap hit');
console.log('spend');
const sp = () => sdb.exec('SELECT total_usd_micros,calls FROM ai_spend')[0].values[0];
ok(sp()[1] === 6, 'spend calls = 6 billed responses (an unusable Grok answer is retried once)'); const exp = Math.ceil((1500 * 1.25 + 2000 * 2.5) * 1.2);
ok(sp()[0] === exp * 6, `token-priced cost ${exp} micros/call (with 20% margin)`);
ok(AI.costMicros({ cost_in_usd_ticks: 1e8 }, {}) === 12000, 'cost_in_usd_ticks used when present (1e8 ticks = $0.01 +20%)');
ok(AI.costMicros({ prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1600, completion_tokens_details: { reasoning_tokens: 500 }, prompt_tokens_details: { cached_tokens: 400 } }, {}) === Math.ceil((600 * 1.25 + 400 * 0.2 + 600 * 2.5) * 1.2), 'reasoning + cached tokens priced');
console.log('budget cap');
const e2 = { ...env, AI_DAILY_LIMIT: '99', AI_GLOBAL_DAILY_LIMIT: '999' }; sdb.run('UPDATE ai_spend SET total_usd_micros=?', [20e6 - AI.worstMicros(env) + 1]);
r = await call('/ai/plan', tv3, answers, e2); ok(r.s === 503 && r.j.error === 'ai_unavailable' && r.j.reason === 'budget', 'near $20 cap -> 503 budget');
sdb.run('UPDATE ai_spend SET total_usd_micros=?', [20e6 - AI.worstMicros(env) - 1]); ok((await call('/ai/plan', tv3, answers, e2)).s === 200, 'just under cap -> allowed');
ok(AI.worstMicros(env) < 50000, 'worst case per call < $0.05: ' + AI.worstMicros(env));
console.log('/ai/budget');
ok((await call('/ai/budget', null, null, env, 'GET')).s === 404, 'disabled without ADMIN_TOKEN');
const e3 = { ...env, ADMIN_TOKEN: 'adm' }; ok((await call('/ai/budget', 'nope', null, e3, 'GET')).s === 404, 'wrong token -> 404');
r = await call('/ai/budget', 'adm', null, e3, 'GET'); ok(r.s === 200 && r.j.cap_usd === 20 && r.j.calls === 7 && r.j.today_calls >= 5 && r.j.remaining_usd > 0, 'budget status ' + JSON.stringify(r.j));
console.log('owner alerts');
const subj = r => mails.filter(m => m.subject.includes(r)).length;
ok(subj('cap reached') === 1, 'cap alert sent once (budget refusal) to ' + (mails[0] && mails[0].to));
ok(mails.every(m => m.text.includes('https://console.x.ai (Billing > API spend management)') && /Spend so far: US\$\d+\.\d\d of US\$20/.test(m.text) && !m.text.includes('test-key')), 'alert body: spend, console link, no secrets');
sdb.run('UPDATE ai_spend SET total_usd_micros=?', [16.5e6]); await call('/ai/plan', tv3, answers, e2); ok(subj('80%') === 1, '80% alert'); await call('/ai/plan', tv3, answers, e2); ok(subj('80%') === 1, '80% alert not repeated within 24h');
reply.status = 402; reply.content = '{"error":"Your team has run out of credits"}'; r = await call('/ai/plan', tv3, answers, e2);
ok(r.s === 502 && subj('credit needs attention') === 1 && /HTTP 402/.test(mails.at(-1).text), 'xAI 402 -> credit alert, user gets 502 fallback');
reply.status = 401; sdb.run("DELETE FROM ai_alerts"); mailDown = true; r = await call('/ai/plan', tv3, answers, e2); ok(r.s === 502, 'mail failure does not break the request');
mailDown = false; sdb.run("UPDATE ai_alerts SET sent_at=sent_at-86400001"); r = await call('/ai/plan', tv3, answers, e2); ok(subj('credit needs attention') === 2, 'alert again after 24h (401)');
reply.status = 200; reply.content = JSON.stringify(good);
console.log('plans + admin');
const e4 = { ...env, ADMIN_EMAILS: 'admin@example.com,boss@x.com', AI_DAILY_LIMIT: '99', AI_GLOBAL_DAILY_LIMIT: '999' };
sdb.run('UPDATE ai_spend SET total_usd_micros=0');
r = await call('/ai/plan', tf, answers, e4); ok(r.s === 403 && r.j.error === 'not_paid', 'free user -> 403 not_paid');
for (const [t, who] of [[tf, 'free user'], [tv, 'paid non-admin'], [tadmU, 'unverified admin email'], [null, 'signed out']]) {
  const l = await call('/admin/users', t, null, e4, 'GET'), g = await call('/admin/users/f1/plan', t, { plan: 'paid' }, e4), st = await call('/admin/ai-status', t, null, e4, 'GET');
  ok([401, 403].includes(l.s) && [401, 403].includes(g.s) && [401, 403].includes(st.s), who + ' cannot list/toggle/status (' + l.s + ')'); }
ok(sdb.exec("SELECT plan FROM users WHERE id='f1'")[0].values[0][0] === 'free', 'f1 still free');
r = await call('/admin/users', tadm, null, e4, 'GET'); const row = r.j.users && r.j.users.find(u => u.id === 'v1');
ok(r.s === 200 && row && row.plan === 'paid' && row.aiToday >= 1 && 'verified' in row, 'admin lists users with plan/AI counts');
ok(!/salt|hash|token|"x"/.test(JSON.stringify(r.j)), 'no hashes/salts/tokens exposed');
ok((await call('/admin/users?q=ADMIN@', tadm, null, e4, 'GET')).j.users.length === 1, 'search by email');
r = await call('/admin/users/f1/plan', tadm, { plan: 'paid' }, e4); ok(r.s === 200 && r.j.plan === 'paid', 'admin sets f1 paid');
r = await call('/ai/plan', tf, answers, e4); ok(r.s === 200 && r.j.ai, 'f1 now gets AI');
await call('/admin/users/f1/plan', tadm, { plan: 'free' }, e4); ok((await call('/ai/plan', tf, answers, e4)).j.error === 'not_paid', 'set back to free -> not_paid');
ok((await call('/admin/users/f1/plan', tadm, { plan: 'gold' }, e4)).s === 400, 'bad plan value -> 400');
const log = sdb.exec('SELECT admin_id,user_id,from_plan,to_plan FROM admin_log ORDER BY id')[0].values; ok(log.length === 2 && log[0].join() === 'ad1,f1,free,paid' && log[1].join() === 'ad1,f1,paid,free', 'audit log rows');
r = await call('/admin/ai-status', tadm, null, e4, 'GET'); ok(r.s === 200 && r.j.cap_usd === 20, 'admin ai-status');
r = await call('/auth/me', tf, null, e4, 'GET'); ok(r.j.plan === 'free' && r.j.admin === false, '/auth/me plan free'); r = await call('/auth/me', tadm, null, e4, 'GET'); ok(r.j.admin === true, '/auth/me admin');
const ap = await W.fetch(new Request('https://a/admin'), e4); const ah = await ap.text();
ok(ap.status === 200 && /noindex/.test(ap.headers.get('X-Robots-Tag')) && ap.headers.get('Cache-Control') === 'no-store' && /<meta name="robots" content="noindex/.test(ah) && !/https?:\/\/(?!console)/.test(ah.replace(/http:\/\/www\.w3\.org[^"]*/g, '')), '/admin page: noindex, no-store, no external assets');
console.log('parse-image');
{ const e5 = { ...env, ADMIN_EMAILS: '', AI_DAILY_LIMIT: '2', AI_GLOBAL_DAILY_LIMIT: '999', AI_VISION_MODEL: 'grok-vis-test' }; sdb.run('UPDATE ai_spend SET total_usd_micros=0,calls=0');
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]).toString('base64');
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]).toString('base64');
  const pi = mkUser('pi1', 1), pi2 = mkUser('pi2', 1), piu = mkUser('pi3', 0), pif = mkUser('pi4', 1, 'free');
  ok((await call('/ai/parse-image', null, { image: png }, e5)).s === 401, 'signed out -> 401');
  ok((await call('/ai/parse-image', piu, { image: png }, e5)).j.error === 'unverified', 'unverified -> 403');
  r = await call('/ai/parse-image', pif, { image: png }, e5); ok(r.s === 403 && r.j.error === 'not_paid', 'free -> 403 not_paid');
  ok((await call('/ai/parse-image', pi, {}, e5)).j.error === 'bad_image', 'no image -> 400');
  ok((await call('/ai/parse-image', pi, { image: 'data:image/gif;base64,R0lGODlh' }, e5)).s === 415, 'gif -> 415');
  ok((await call('/ai/parse-image', pi, { image: 'data:image/webp;base64,UklGRg==' }, e5)).s === 415, 'webp -> 415 (xAI takes jpeg/png only)');
  ok((await call('/ai/parse-image', pi, { image: 'data:image/png;base64,' + jpg }, e5)).s === 415, 'mime/magic mismatch -> 415');
  ok((await call('/ai/parse-image', pi, { image: 'data:image/png;base64,@@@@' }, e5)).s === 400, 'bad base64 -> 400');
  const big = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(Math.ceil(4.1 * 1024 * 1024 * 4 / 3));
  r = await call('/ai/parse-image', pi, { image: big }, e5); ok(r.s === 413, '> 4 MB -> 413');
  ok(sdb.exec("SELECT count(*) FROM ai_usage WHERE user_id='pi1'")[0].values[0][0] === 0, 'rejected uploads not counted');
  seen = null; r = await call('/ai/parse-image', pi, { image: jpg, mime: 'image/jpg' }, e5);
  ok(r.s === 200 && r.j.ai && r.j.model === 'grok-vis-test' && r.j.remaining === 1 && Array.isArray(r.j.unparsed), 'bare base64 + mime ok, counted as one AI call');
  const sb = JSON.parse(seen.o.body), uc = sb.messages[1].content;
  ok(sb.model === 'grok-vis-test' && Array.isArray(uc) && uc[0].type === 'image_url' && uc[0].image_url.url.startsWith('data:image/jpeg;base64,/9j/') && sb.response_format.json_schema.schema.required.includes('unparsed'), 'vision model, image_url part, parse schema');
  ok(r.j.plan.days[0].exercises[0].sets === 10 && r.j.plan.days.length === 7, 'same clamping as /ai/parse');
  ok(!JSON.stringify(sdb.exec('SELECT * FROM ai_usage') + JSON.stringify(sdb.exec('SELECT * FROM ai_spend'))).includes('/9j/'), 'image not stored');
  ok(sp()[1] === 1 && sp()[0] === exp, 'spend recorded from usage tokens');
  reply.usage = { cost_in_usd_ticks: 5e7 }; r = await call('/ai/parse-image', pi, { image: png }, e5); ok(r.s === 200 && sp()[0] === exp + 6000, 'png ok; cost_in_usd_ticks used');
  r = await call('/ai/parse-image', pi, { image: png }, e5); ok(r.s === 429 && r.j.error === 'limit', 'daily limit shared -> 429');
  ok((await call('/ai/parse', pi, { text: 'Bench 3x5' }, e5)).s === 429, 'image calls count toward the same daily limit');
  sdb.run('UPDATE ai_spend SET total_usd_micros=?', [20e6 - AI.worstImageMicros(env) + 1]);
  r = await call('/ai/parse-image', pi2, { image: png }, e5); ok(r.s === 503 && r.j.reason === 'budget', 'image worst-case reserve hits cap -> 503 budget');
  ok(AI.worstImageMicros(env) > AI.worstMicros(env) && AI.worstImageMicros(env) < 60000, 'image worst case reserved: ' + AI.worstImageMicros(env));
  sdb.run('UPDATE ai_spend SET total_usd_micros=0'); reply.content = JSON.stringify({ name: '', notes: '', days: [], unparsed: [] });
  r = await call('/ai/parse-image', pi2, { image: png }, e5); ok(r.s === 502 && r.j.error === 'ai_failed', 'no workout in photo -> 502 (client falls back)');
  reply.content = JSON.stringify(good); reply.status = 500; r = await call('/ai/parse-image', pi2, { image: png }, e5); ok(r.s === 502, 'xAI 5xx -> 502');
  reply.status = 200; reply.usage = { prompt_tokens: 1500, completion_tokens: 2000, total_tokens: 3500 };
}
console.log('multi-image'); { const em = { ...env, ADMIN_EMAILS: '', AI_DAILY_LIMIT: '3', AI_GLOBAL_DAILY_LIMIT: '999', AI_SPEND_CAP_USD: '9999' }; reply = { content: JSON.stringify(good), usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }, status: 200 };
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]).toString('base64');
  const jpg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]).toString('base64');
  const mu = mkUser('mi1', 1), cnt = () => sdb.exec("SELECT count FROM ai_usage WHERE user_id='mi1'")[0]?.values[0][0] || 0;
  ok((await call('/ai/parse-image', mu, { images: [] }, em)).j.error === 'bad_image', 'images: [] -> 400');
  r = await call('/ai/parse-image', mu, { images: Array(7).fill(jpg) }, em); ok(r.s === 413 && r.j.error === 'too_many_images', '7 images -> 413 too_many_images');
  r = await call('/ai/parse-image', mu, { images: [jpg, 'data:image/gif;base64,R0lGODlh'] }, em); ok(r.s === 415, 'one bad image rejects the batch');
  const big = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(Math.ceil(4.1 * 1024 * 1024 * 4 / 3));
  r = await call('/ai/parse-image', mu, { images: [jpg, big] }, em); ok(r.s === 413 && r.j.error === 'image_too_large', '4 MB limit applies per image');
  ok(cnt() === 0, 'rejected batches not counted');
  seen = null; r = await call('/ai/parse-image', mu, { images: [jpg, png, jpg], lang: 'es' }, em);
  const sb = JSON.parse(seen.o.body), uc = sb.messages[1].content;
  ok(r.s === 200 && r.j.ai && r.j.remaining === 2, '3 images -> 200, remaining 2');
  ok(cnt() === 1, '3 images counted as ONE AI call');
  ok(uc.filter(x => x.type === 'image_url').length === 3 && uc[1].image_url.url.startsWith('data:image/png') && /3 photos are parts of ONE/.test(uc[3].text), 'all images sent in order in one request + combine instruction');
  ok(/Spanish/.test(sb.messages[0].content), 'lang passed for images');
  r = await call('/ai/parse-image', mu, { images: Array(6).fill(jpg) }, em); ok(r.s === 200 && cnt() === 2, '6 images (max) ok, one call');
  ok(AI.worstImageMicros(env, 6) > AI.worstImageMicros(env, 1) * 3, 'worst-case reserve scales with image count');
  r = await call('/ai/parse-image', mu, { image: jpg }, em); ok(r.s === 200 && JSON.parse(seen.o.body).messages[1].content.length === 2, 'single {image} still works');
}
console.log('language'); { const tl = mkUser('lang1', 1), eL = { ...env, AI_DAILY_LIMIT: '99', AI_GLOBAL_DAILY_LIMIT: '9999', AI_SPEND_CAP_USD: '9999' }; reply = { content: JSON.stringify(good), usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }, status: 200 };
  r = await call('/ai/parse', tl, { text: 'Bench 3x5', lang: 'de' }, eL); ok(r.s === 200 && /German/.test(JSON.parse(seen.o.body).messages[0].content), 'lang=de -> German instruction');
  r = await call('/ai/parse', tl, { text: 'Bench 3x5', lang: 'klingon' }, eL); ok(r.s === 200 && !/LANGUAGE/.test(JSON.parse(seen.o.body).messages[0].content), 'unknown lang -> English (no error)');
  r = await call('/ai/plan', tl, answers, eL); ok(r.s === 200 && !/LANGUAGE/.test(JSON.parse(seen.o.body).messages[0].content), 'no lang -> unchanged English prompt'); }
console.log('normPlan dedupe'); {
  const dp = AI.normPlan({ name: 'P', notes: '', days: [{ name: 'Push', rest: false, estMinutes: 30, exercises: [
    { name: 'Leg Press', sets: 3, repMin: 8, repMax: 12, rest: 60, note: '' },
    { name: 'leg press', sets: 3, repMin: 10, repMax: 12, rest: 60, note: '' },
    { name: 'Bench Press', sets: 3, repMin: 8, repMax: 10, rest: 90, note: '' }
  ] }] });
  ok(dp.days[0].exercises.length === 2 && dp.days[0].exercises[0].name === 'Leg Press' && dp.days[0].exercises[1].name === 'Bench Press', 'normPlan deduplicates exercises within a day case-insensitively');
}
console.log('privacy'); const pv = await W.fetch(new Request('https://a/privacy'), env); const pvt = await pv.text(); ok(pvt.includes('Cloudflare (Workers AI)') && pvt.includes('xAI (Grok API)'), 'privacy mentions Cloudflare Workers AI and xAI'); ok(pvt.includes('photos, plan, progress summary or workout data you submit are sent to the My Bench Pad server'), 'privacy mentions photos');
console.log(`\n${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
