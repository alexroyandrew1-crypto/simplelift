// Offline tests for Workers AI as the primary provider with xAI Grok fallback.
// Run: node test/workers-ai.test.mjs   (D1 = sql.js, Workers AI = fake env.AI, xAI = fake fetch; no network)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build-wai'));
const W = (await import(pathToFileURL(path.join(b, 'index.mjs')).href)).default;
const CF = await import(pathToFileURL(path.join(b, 'workers-ai.js')).href);
const SQL = await initSqlJs(); const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) { try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8')); } catch (e) { if (!/duplicate column/.test(e.message)) throw e; } }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const o = []; while (st.step()) o.push(st.getAsObject()); st.free(); return o; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return {}; } }
const DB = { prepare: s => new Stmt(s), batch: async l => { for (const s of l) await s.run(); } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
let uid = 0;
const mkUser = () => { const id = 'w' + (++uid), tok = crypto.randomBytes(32).toString('hex');
  sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)', [id, id + '@x.com', '00', 'x', 1, 1, 1, 'paid']);
  sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)', [sha(tok), id, 'web', 1, Date.now() + 1e9]); return tok; };
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

const plan = { name: 'Upper Lower', notes: 'n', days: [
  { name: 'Mon · Upper', rest: false, estMinutes: 60, exercises: [
    { name: 'Barbell Bench Press', sets: 3, repMin: 6, repMax: 8, rest: 150, note: '' },
    { name: 'Incline Dumbbell Press', sets: 3, repMin: 8, repMax: 10, rest: 90, note: '' },
    { name: 'Barbell Row', sets: 3, repMin: 8, repMax: 10, rest: 120, note: '' },
    { name: 'Lat Pulldown', sets: 3, repMin: 8, repMax: 12, rest: 90, note: '' },
    { name: 'Dumbbell Lateral Raise', sets: 3, repMin: 12, repMax: 15, rest: 60, note: '' },
    { name: 'Tricep Pushdown', sets: 3, repMin: 10, repMax: 12, rest: 60, note: '' },
  ] },
  { name: 'Tue · Rest', rest: true, estMinutes: 0, exercises: [] }], unparsed: ['?? x'] };
const usage = { prompt_tokens: 1000, completion_tokens: 1000, total_tokens: 2000 };

// fake Workers AI: queue of replies; each is {response} | {throw} | OpenAI-style choices
let cfQueue = [], cfSeen = [];
const AI = { run: async (model, req) => { cfSeen.push({ model, req }); const r = cfQueue.length > 1 ? cfQueue.shift() : cfQueue[0];
  if (!r) throw new Error('no reply'); if (r.throw) throw new Error(r.throw); return r; } };
let grokCalls = 0, grokReply = { content: JSON.stringify(plan), status: 200 };
const FETCH = async () => { grokCalls++; return new Response(JSON.stringify({ choices: [{ message: { content: grokReply.content } }], usage }), { status: grokReply.status }); };
const base = { DB, FETCH, AI, XAI_API_KEY: 'test-key-not-real', AI_DAILY_LIMIT: '50', AI_GLOBAL_DAILY_LIMIT: '9999', AI_SPEND_CAP_USD: '20' };
const call = async (p, tok, body, e = base) => { const r = await W.fetch(new Request('https://a' + p, { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: JSON.stringify(body || {}) }), e); return { s: r.status, j: await r.json() }; };
const answers = { answers: { goal: 'muscle', days: 4, minutes: 60, equipment: 'full' } };
const cfRow = () => { try { return sdb.exec('SELECT neurons,calls,est_usd_micros,fallbacks FROM ai_cf_usage')[0]?.values[0] || [0, 0, 0, 0]; } catch { return null; } };
const reset = () => { cfSeen = []; grokCalls = 0; try { sdb.run('DELETE FROM ai_cf_usage'); } catch {} sdb.run('UPDATE ai_spend SET total_usd_micros=0,calls=0'); };
const good = { response: JSON.stringify(plan), usage };

console.log('helpers');
ok(CF.parseJsonLoose('```json\n{"a":1}\n```').a === 1, 'fenced JSON parsed');
ok(CF.parseJsonLoose('Sure! {"a":2} done').a === 2, 'JSON with surrounding text parsed');
ok(CF.cfContent({ choices: [{ message: { content: '{"a":3}' } }] }) === '{"a":3}', 'OpenAI-style choices content');
ok(CF.cfContent({ response: { a: 4 } }).a === 4, 'already-parsed response object');
let threw = false; try { CF.checkPlanShape({ days: [{ exercises: [{ sets: 3 }] }] }); } catch { threw = true; } ok(threw, 'exercise without a name fails shape check');
threw = false; try { CF.checkPlanShape({ days: [] }); } catch { threw = true; } ok(threw, 'no exercises fails shape check');
ok(CF.neuronsFor(usage, {}, CF.CF_DEFAULT_TEXT_MODEL) === Math.ceil((1000 * 9091 + 1000 * 27273) / 1e6), 'neurons = tokens x model rates');
ok(CF.isNeuronLimitError(new Error('you have used up your daily free allocation of 10,000 neurons')), 'daily neuron allocation error detected');

console.log('Workers AI primary');
{ reset(); cfQueue = [good]; const t = mkUser();
  let r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'workers-ai' && r.j.model === '@cf/google/gemma-4-26b-a4b-it' && r.j.plan.days.length === 2, 'plan built by Workers AI: ' + JSON.stringify({ s: r.s, p: r.j.provider, m: r.j.model }));
  ok(grokCalls === 0, 'Grok not called when Workers AI succeeds');
  const c = cfSeen[0];
  ok(c.req.response_format.type === 'json_object' && c.req.messages[0].content.includes('JSON schema for your answer') && c.req.messages[0].content.includes('"days"') && c.req.messages.length === 2, 'JSON object mode + schema in system prompt + messages sent to Workers AI');
  ok(c.req.chat_template_kwargs && c.req.chat_template_kwargs.enable_thinking === false, 'thinking turned off (Gemma 4 default thinking made requests take 45-80 s)');
  const row = cfRow(), expN = Math.ceil((1000 * 9091 + 1000 * 27273) / 1e6);
  ok(row[0] === expN && row[1] === 1 && row[2] === CF.neuronsToMicros(expN), 'neurons, calls and estimated cost recorded: ' + JSON.stringify(row));
  ok(sdb.exec('SELECT calls FROM ai_spend')[0].values[0][0] === 0, 'xAI spend not touched by a Workers AI answer');
  ok(r.j.remaining === 49, 'per-user daily limit still counted once');

  reset(); cfQueue = [good]; r = await call('/ai/parse', t, { text: 'Bench 3x5' });
  ok(r.s === 200 && r.j.provider === 'workers-ai' && r.j.unparsed[0] === '?? x', 'pasted text parsed by Workers AI with unparsed');
  ok(cfSeen[0].req.messages[0].content.includes('"unparsed"'), 'parse schema used for pasted text');

  reset(); cfQueue = [good]; r = await call('/ai/plan', t, { edit: { instruction: 'swap squats for leg press', plan } });
  ok(r.s === 200 && r.j.provider === 'workers-ai' && /updating an existing/.test(cfSeen[0].req.messages[0].content) && /leg press/.test(cfSeen[0].req.messages[1].content), 'edit with AI goes to Workers AI with the edit prompt');

  reset(); cfQueue = [{ choices: [{ message: { content: '```json\n' + JSON.stringify(plan) + '\n```' } }], usage }];
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]).toString('base64');
  r = await call('/ai/parse-image', t, { images: [png, png] });
  const uc = cfSeen[0].req.messages[1].content;
  ok(r.s === 200 && r.j.provider === 'workers-ai' && Array.isArray(r.j.unparsed), 'photos read by Workers AI (fenced OpenAI-style reply)');
  ok(cfSeen[0].model === '@cf/google/gemma-4-26b-a4b-it' && uc.filter(x => x.type === 'image_url').length === 2 && uc[0].image_url.url.startsWith('data:image/png'), 'vision model gets both images as image_url parts');

  reset(); cfQueue = [good]; r = await call('/ai/plan', t, answers, { ...base, CF_AI_MODEL: '@cf/zai-org/glm-4.7-flash' });
  ok(r.s === 200 && cfSeen[0].model === '@cf/zai-org/glm-4.7-flash' && r.j.model === '@cf/zai-org/glm-4.7-flash', 'CF_AI_MODEL override');
}

console.log('schema drift');
{ const t = mkUser(); reset();
  cfQueue = [{ response: '```json\n' + JSON.stringify({ notes: '', days: { Wednesday: { exercises: [{ exercise: 'Bench Press', sets: 3, reps: '8-10', rest: 90 }] }, Monday: { day: 'Monday', exercises: [{ name: 'Squat', sets: 4, reps: 5 }] } } }) + '\n```', usage }];
  const r = await call('/ai/plan', t, answers);
  const dn = r.j.plan && r.j.plan.days.map(d => d.name), e0 = r.j.plan && r.j.plan.days[0].exercises[0];
  ok(r.s === 200 && r.j.provider === 'workers-ai' && dn[0] === 'Monday' && dn[1] === 'Wednesday' && e0.repMin === 5, 'days keyed by weekday -> ordered array; reps -> repMin/repMax: ' + JSON.stringify(dn));
  ok(r.j.plan.days[1].exercises[0].name === 'Bench Press' && r.j.plan.days[1].exercises[0].repMax === 10, 'exercise/reps aliases mapped');
  reset(); cfQueue = [{ response: JSON.stringify(plan), usage: { ...usage, neurons: 41.2 } }];
  await call('/ai/plan', t, answers);
  ok(cfRow()[0] === 42, 'neurons reported by Workers AI are recorded as-is: ' + cfRow()[0]);
  reset(); cfQueue = [good];
  await call('/ai/plan', t, answers, { ...base, CF_AI_JSON_MODE: 'json_schema' });
  ok(cfSeen[0].req.response_format.type === 'json_schema' && cfSeen[0].req.response_format.json_schema.required.includes('days'), 'CF_AI_JSON_MODE=json_schema sends the schema as response_format');
}
console.log('retry then fallback');
{ const t = mkUser();
  reset(); cfQueue = [{ response: 'not json', usage }, good];
  let r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'workers-ai' && cfSeen.length === 2 && grokCalls === 0, 'invalid output -> retried once -> Workers AI ok');
  ok(cfRow()[1] === 2, 'both attempts recorded');

  reset(); cfQueue = [{ response: '{"days":[{"exercises":[{"sets":3}]}]}', usage }];
  r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'xai' && cfSeen.length === 2 && grokCalls === 1, 'invalid twice (bad shape) -> Grok fallback');
  ok(cfRow()[3] === 1, 'fallback counted');
  ok(sdb.exec('SELECT calls FROM ai_spend')[0].values[0][0] === 1, 'Grok fallback spend recorded in ai_spend');

  reset(); cfQueue = [{ throw: 'AiError: 3040: Capacity temporarily exceeded' }];
  r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'xai' && cfSeen.length === 1 && grokCalls === 1, 'Workers AI error -> Grok fallback (no retry)');

  reset(); cfQueue = [{ throw: 'you have used up your daily free allocation of 10,000 neurons' }];
  r = await call('/ai/parse', t, { text: 'Bench 3x5' });
  ok(r.s === 200 && r.j.provider === 'xai' && grokCalls === 1, 'daily neuron limit error -> Grok fallback');

  reset(); sdb.run("INSERT INTO ai_cf_usage(day,neurons) VALUES(?, 10000)", [new Date().toISOString().slice(0, 10)]); cfQueue = [good];
  r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'xai' && cfSeen.length === 0, 'our daily neuron budget used up -> straight to Grok');
  r = await call('/ai/plan', t, answers, { ...base, CF_AI_DAILY_NEURONS: '0' });
  ok(r.s === 200 && r.j.provider === 'workers-ai', 'CF_AI_DAILY_NEURONS=0 -> no budget of ours');

  reset(); cfQueue = [{ throw: 'boom' }];
  r = await call('/ai/plan', t, answers, { ...base, XAI_API_KEY: undefined });
  ok(r.s === 502 && r.j.error === 'ai_failed', 'Workers AI fails and no Grok key -> 502 ai_failed');
  r = await call('/ai/plan', t, answers, { ...base, AI_PROVIDER: 'workers' });
  ok(r.s === 502 && grokCalls === 0, 'AI_PROVIDER=workers -> no Grok fallback');

  reset(); cfQueue = [{ throw: 'boom' }]; sdb.run('UPDATE ai_spend SET total_usd_micros=?', [20e6]);
  r = await call('/ai/plan', t, answers);
  ok(r.s === 502, 'Workers AI fails and xAI cap reached -> error, Grok not called: ' + r.s);
  cfQueue = [good]; r = await call('/ai/plan', t, answers);
  ok(r.s === 200 && r.j.provider === 'workers-ai', 'xAI cap reached but Workers AI still answers');
  sdb.run('UPDATE ai_spend SET total_usd_micros=0');

  reset(); cfQueue = [good]; r = await call('/ai/plan', t, answers, { ...base, AI_PROVIDER: 'xai' });
  ok(r.s === 200 && r.j.provider === 'xai' && cfSeen.length === 0, 'AI_PROVIDER=xai -> old Grok-only behaviour');
  reset(); r = await call('/ai/plan', t, answers, { ...base, AI: undefined });
  ok(r.s === 200 && r.j.provider === 'xai', 'no AI binding -> Grok');
}

console.log('limits + status');
{ reset(); cfQueue = [good]; const t = mkUser(); const e = { ...base, AI_DAILY_LIMIT: '1' };
  ok((await call('/ai/plan', t, answers, e)).s === 200, 'first call ok');
  const r = await call('/ai/plan', t, answers, e); ok(r.s === 429 && cfSeen.length === 1, 'per-user daily limit still applies to Workers AI');
  const st = await W.fetch(new Request('https://a/ai/budget', { headers: { Authorization: 'Bearer adm' } }), { ...base, ADMIN_TOKEN: 'adm' }); const sj = await st.json();
  ok(st.status === 200 && sj.workers_ai && sj.workers_ai.enabled && sj.workers_ai.today_calls >= 1 && sj.workers_ai.today_neurons > 0, '/ai/budget shows Workers AI usage ' + JSON.stringify(sj.workers_ai));
  sdb.run('DROP TABLE ai_cf_usage'); cfSeen = []; grokCalls = 0;
  reset(); const r2 = await call('/ai/plan', mkUser(), answers);
  ok(r2.s === 200 && r2.j.provider === 'workers-ai', 'migration not applied (no ai_cf_usage table) -> Workers AI still works');
}
console.log(`\n${n} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
