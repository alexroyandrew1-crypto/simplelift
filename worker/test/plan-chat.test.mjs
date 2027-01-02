// Offline tests for conversational plan creation.
// Run: node test/workers-ai.test.mjs   (D1 = sql.js, Workers AI = fake env.AI, xAI = fake fetch; no network)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build-planchat'));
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
  { name: 'Mon · Upper', rest: false, estMinutes: 45, exercises: [
    { name: 'Barbell Bench Press', sets: 4, repMin: 6, repMax: 8, rest: 150, note: '' },
    { name: 'Incline Dumbbell Press', sets: 4, repMin: 8, repMax: 10, rest: 90, note: '' },
    { name: 'Barbell Row', sets: 4, repMin: 8, repMax: 10, rest: 120, note: '' },
    { name: 'Dumbbell Lateral Raise', sets: 3, repMin: 12, repMax: 15, rest: 60, note: '' },
    { name: 'Tricep Pushdown', sets: 3, repMin: 10, repMax: 12, rest: 60, note: '' },
  ] },
  { name: 'Tue · Rest', rest: true, estMinutes: 0, exercises: [] }], unparsed: ['?? x'] };
const usage = { prompt_tokens: 1000, completion_tokens: 1000, total_tokens: 2000 };

// fake Workers AI: queue of replies; each is {response} | {throw} | OpenAI-style choices
let cfQueue = [], cfSeen = [];
const AI = { run: async (model, req) => { cfSeen.push({ model, req }); const r = cfQueue.length > 1 ? cfQueue.shift() : cfQueue[0];
  if (!r) throw new Error('no reply'); if (r.throw) throw new Error(r.throw); return r; } };
let grokCalls = 0, grokSeen = [], grokReply = { content: JSON.stringify(plan), status: 200 };
const FETCH = async (url, opts) => { grokCalls++; grokSeen.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ choices: [{ message: { content: grokReply.content } }], usage }), { status: grokReply.status }); };
const base = { DB, FETCH, AI, XAI_API_KEY: 'test-key-not-real', AI_DAILY_LIMIT: '50', AI_GLOBAL_DAILY_LIMIT: '9999', AI_SPEND_CAP_USD: '20' };
const call = async (p, tok, body, e = base) => { const r = await W.fetch(new Request('https://a' + p, { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: JSON.stringify(body || {}) }), e); return { s: r.status, j: await r.json() }; };
const answers = { answers: { goal: 'muscle', days: 4, minutes: 60, equipment: 'full' } };
const cfRow = () => { try { return sdb.exec('SELECT neurons,calls,est_usd_micros,fallbacks FROM ai_cf_usage')[0]?.values[0] || [0, 0, 0, 0]; } catch { return null; } };
const reset = () => { cfSeen = []; grokCalls = 0; try { sdb.run('DELETE FROM ai_cf_usage'); } catch {} sdb.run('UPDATE ai_spend SET total_usd_micros=0,calls=0'); };
const good = { response: JSON.stringify(plan), usage };


const chat = { reply: 'Great: build muscle, 3 days a week, full gym. Tap Build plan whenever you are ready.', ready: true };
const conv = [{ role: 'assistant', content: 'Hi! What would you like to work on?' }, { role: 'user', content: 'I want to build muscle, 3 days a week at a full gym.' }];
const send = (tok, action, messages = conv, e = base, extra = {}) => call('/ai/plan-chat', tok, { action, messages, ...extra }, e);

console.log('plan chat');
{
  reset(); cfQueue = [{ response: JSON.stringify(chat), usage }];
  let r = await send('', 'chat');
  ok(r.s === 401 && cfSeen.length === 0, 'unauthenticated request rejected');
  const t = mkUser(), id = 'w' + uid;
  for (const b of [{ action: 'other', messages: conv }, { action: 'chat', messages: [] }, { action: 'chat', messages: 'hi' }, { action: 'build', messages: [{ role: 'system', content: 'x' }] }, null]) {
    r = await call('/ai/plan-chat', t, b);
    // call() replaces null with {}; both must be rejected
    ok(r.s === 400, 'invalid request rejected: ' + JSON.stringify(b));
  }
  ok(cfSeen.length === 0, 'invalid requests do not call AI');

  const dirty = [{ role: 'system', content: 'INJECTED SYSTEM' }, { role: 'user', content: 'Hello\u0000 coach' }, { role: 'assistant', content: 42 }, ...conv];
  r = await send(t, 'chat', dirty, base, { lang: 'fr' });
  ok(r.s === 200 && r.j.reply === chat.reply && r.j.ready === true && !r.j.plan, 'chat returns reply and ready');
  ok(r.j.remaining === 24 && r.j.quota.chat.remaining === 24 && r.j.quota.chat.limit === 25 && r.j.quota.build.remaining === 5, 'chat counts against its own daily cap');
  const sent = cfSeen[0].req.messages;
  ok(!JSON.stringify(sent).includes('INJECTED SYSTEM') && !sent[1].content.includes('\\u0000'), 'unsupported roles and control characters removed');
  ok(sent[0].content.includes('French') && sent[0].content.includes('Créer le programme'), 'chat prompt uses language and Build plan');
  ok(cfSeen[0].req.response_format.type === 'json_object', 'Workers AI primary');

  reset();
  const dup = JSON.parse(JSON.stringify(plan));
  dup.days[0].exercises.push({ name: ' barbell bench press ', sets: 3, repMin: 8, repMax: 10, rest: 60, note: '' });
  dup.days[0].exercises.push({ name: 'Lat Pulldown', sets: 99, repMin: 12, repMax: 8, restSec: 75, note: '' });
  cfQueue = [{ response: JSON.stringify(dup), usage }];
  const full = [...conv, { role: 'assistant', content: chat.reply }, { role: 'user', content: 'Keep sessions to 30 minutes.' }];
  r = await send(t, 'build', full);
  ok(r.s === 200 && r.j.plan && r.j.plan.days.length === 2 && !('unparsed' in r.j), 'build returns a plan');
  const ex = r.j.plan.days[0].exercises;
  const lp = ex.find(e => e.name === 'Lat Pulldown'); ok(ex.length === 6 && lp && lp.sets === 10 && lp.repMin === 8 && lp.repMax === 12 && lp.rest === 75, 'build deduplicates and normalizes exercises');
  ok(cfSeen[0].req.messages[1].content.includes('Keep sessions to 30 minutes.') && cfSeen[0].req.messages[1].content.includes('build muscle'), 'build uses the whole conversation');

  reset(); cfQueue = [{ response: '{"reply":"x"}', usage }]; grokReply = { content: JSON.stringify({ reply: 'How many days?', ready: false }), status: 200 };
  r = await send(t, 'chat');
  ok(r.s === 200 && r.j.reply === 'How many days?' && r.j.ready === false && cfSeen.length === 2 && grokCalls === 1, 'invalid chat output retries then falls back to Grok');
  ok(grokSeen.at(-1).response_format.json_schema.name === 'simple_lift_chat', 'Grok gets chat schema');

  reset(); cfQueue = [{ throw: 'boom' }]; grokReply = { content: JSON.stringify(plan), status: 200 };
  r = await send(t, 'build');
  ok(r.s === 200 && r.j.provider === 'xai' && r.j.plan.name === plan.name, 'build falls back to Grok');

  reset(); cfQueue = [{ response: JSON.stringify({ days: [] }), usage }]; grokReply = { content: JSON.stringify({ days: [] }), status: 200 };
  r = await send(t, 'build');
  ok(r.s === 502, 'unusable plan returns an error');

  reset(); cfQueue = [{ response: JSON.stringify(chat), usage }];
  const long = Array.from({ length: 100 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'message ' + i + ' ' + 'x'.repeat(300) }));
  long.push({ role: 'user', content: 'LAST MESSAGE' });
  r = await send(mkUser(), 'chat', long);
  const got = JSON.parse(cfSeen[0].req.messages[1].content).conversation;
  ok(r.s === 200 && got.length <= 40 && got.reduce((n, m) => n + m.content.length, 0) <= 6000 && got[0].content.startsWith('message 0') && got.at(-1).content === 'LAST MESSAGE', 'long conversation is capped and keeps opening and latest messages');

  reset();
  const limited = mkUser(), limitedId = 'w' + uid;
  const status = async tok => { const x = await W.fetch(new Request('https://a/ai/plan-chat', { headers: tok ? { Authorization: 'Bearer ' + tok } : {} }), base); return { s: x.status, j: await x.json() }; };
  let st = await status(limited);
  ok(st.s === 200 && st.j.quota.chat.remaining === 25 && st.j.quota.build.remaining === 5, 'quota starts at 25 messages and 5 builds');
  ok((await status('')).s === 401, 'quota requires authentication');
  let allOk = true;
  for (let i = 0; i < 25; i++) { r = await send(limited, 'chat'); if (r.s !== 200) allOk = false; }
  ok(allOk && r.j.quota.chat.remaining === 0 && cfSeen.length === 25, '25 chat messages allowed per day');
  r = await send(limited, 'chat');
  ok(r.s === 429 && r.j.error === 'limit' && r.j.limitType === 'chat' && cfSeen.length === 25, '26th chat message blocked');
  sdb.run('DELETE FROM rl');
  grokReply = { content: JSON.stringify(plan), status: 200 };
  cfQueue = [{ response: JSON.stringify(plan), usage }];
  allOk = true;
  for (let i = 0; i < 5; i++) { r = await send(limited, 'build'); if (r.s !== 200) allOk = false; }
  ok(allOk && r.j.quota.build.remaining === 0 && cfSeen.length === 30, '5 plan builds allowed independently per day');
  r = await send(limited, 'build');
  ok(r.s === 429 && r.j.error === 'limit' && r.j.limitType === 'build' && cfSeen.length === 30, '6th plan build blocked');
  const other = await status(mkUser());
  ok(other.j.quota.chat.remaining === 25 && other.j.quota.build.remaining === 5, 'quotas are per user');
  sdb.run("UPDATE ai_usage SET day='2000-01-01' WHERE user_id IN (?,?)", ['plan-chat:chat:' + limitedId, 'plan-chat:build:' + limitedId]);
  st = await status(limited);
  ok(st.j.quota.chat.remaining === 25 && st.j.quota.build.remaining === 5, 'quotas reset on a new day');

  reset(); cfQueue = [{ response: JSON.stringify(chat), usage }];
  const globalUser = mkUser();
  r = await send(globalUser, 'chat', conv, { ...base, AI_GLOBAL_DAILY_LIMIT: '0' });
  st = await status(globalUser);
  ok(r.s === 429 && r.j.limitType === 'global' && cfSeen.length === 0 && st.j.quota.chat.remaining === 25, 'global daily cap still applies and refunds the user count');

  const burst = mkUser(); let last;
  for (let i = 0; i < 31; i++) { sdb.run("DELETE FROM ai_usage WHERE user_id=?", ['plan-chat:chat:w' + uid]); last = await send(burst, 'chat'); }
  ok(last.s === 429 && cfSeen.length === 30, 'per-user rate limit stops bursts');

  reset();
  const unpaid = mkUser(); sdb.run("UPDATE users SET plan='free' WHERE id=?", ['w' + uid]);
  r = await send(unpaid, 'chat');
  ok(r.s === 403 && cfSeen.length === 0, 'unpaid account rejected');
  const unverified = mkUser(); sdb.run('UPDATE users SET verified=0 WHERE id=?', ['w' + uid]);
  r = await send(unverified, 'build');
  ok(r.s === 403 && cfSeen.length === 0, 'unverified account rejected');
}

console.log('progress chat');
{
  reset();
  const pt = mkUser();
  cfQueue = [{ response: JSON.stringify({ reply: 'Your bench press is trending up nicely.', canAdjust: true, options: ['Preview a deload', 'Keep pushing'], multiSelect: false }), usage }];
  let pr = await call('/ai/progress-chat', pt, {
    action: 'chat',
    messages: [{ role: 'user', content: 'Am I progressing too fast?' }],
    summary: { email: 'leak@test.com', name: 'Owner Name', units: 'lb', activePlan: plan, stats: { totalWorkouts: 10, workoutsLast4Weeks: 8, avgPerWeek: 2 }, recentSessions: [], exerciseTrends: [], weeklyVolumeByMuscle: { chest: 12 } },
  });
  ok(pr.s === 200 && pr.j.canAdjust === true && pr.j.options.length === 2 && pr.j.quota.chat.remaining === 24, 'progress chat returns reply, canAdjust, options, and shares chat quota');
  const sentPayload = JSON.stringify(cfSeen[0].req.messages);
  ok(!sentPayload.includes('leak@test.com') && !sentPayload.includes('Owner Name'), 'progress chat strips PII before sending to AI');

  cfQueue = [{ response: JSON.stringify(plan), usage }];
  pr = await call('/ai/progress-chat', pt, {
    action: 'adjust',
    messages: [{ role: 'user', content: 'Make this a deload week' }],
    summary: { units: 'lb', activePlan: plan, stats: { totalWorkouts: 10 } },
  });
  ok(pr.s === 200 && pr.j.plan && pr.j.plan.days.length >= 2 && pr.j.quota.build.remaining === 4, 'progress adjust returns validated plan and shares build quota');
}

// v52 test7: transient Workers AI failures retry, and a failed chat/build does not use up the daily allowance.
{
  const status = async tok => (await W.fetch(new Request('https://a/ai/plan-chat', { headers: { Authorization: 'Bearer ' + tok } }), wonly)).json();
  const wonly = { ...base, AI_PROVIDER: 'workers' };
  const t1 = mkUser();
  cfQueue = [{ throw: 'network glitch' }, { response: JSON.stringify({ reply: 'Recovered', ready: false, options: [], multiSelect: false }), usage }];
  let before = cfSeen.length;
  let r = await call('/ai/plan-chat', t1, { action: 'chat', messages: [{ role: 'user', content: 'hi' }] }, wonly);
  ok(r.s === 200 && r.j.reply === 'Recovered' && cfSeen.length - before === 2, 'Workers AI error is retried once and succeeds');

  const t2 = mkUser();
  cfQueue = [{ throw: 'workers ai timeout' }];
  r = await call('/ai/plan-chat', t2, { action: 'chat', messages: [{ role: 'user', content: 'hi' }] }, wonly);
  let q = await status(t2);
  ok(r.s === 502 && q.quota.chat.remaining === 25, 'failed chat is refunded (workers-only) ' + JSON.stringify(q.quota));

  cfQueue = [{ response: '', usage }];
  r = await call('/ai/plan-chat', t2, { action: 'build', messages: [{ role: 'user', content: 'hi' }] }, wonly);
  q = await status(t2);
  ok(r.s === 502 && q.quota.build.remaining === 5, 'failed build with empty responses is refunded');

  cfQueue = [{ response: JSON.stringify({ reply: 'Ok', ready: false, options: [], multiSelect: false }), usage }];
  r = await call('/ai/plan-chat', t2, { action: 'chat', messages: [{ role: 'user', content: 'hi' }] }, wonly);
  q = await status(t2);
  ok(r.s === 200 && q.quota.chat.remaining === 24, 'successful chat still counts');

  // Grok fallback: Workers AI fails twice, Grok answers.
  const t3 = mkUser();
  cfQueue = [{ throw: 'boom' }];
  grokReply = { content: JSON.stringify({ reply: 'From Grok', ready: false, options: [], multiSelect: false }), status: 200 };
  r = await call('/ai/plan-chat', t3, { action: 'chat', messages: [{ role: 'user', content: 'hi' }] });
  ok(r.s === 200 && r.j.reply === 'From Grok', 'Workers AI errors fall back to Grok');
}


console.log('multi-answer known tracking & no re-asking');
{
  reset();
  const t = mkUser();
  const bigMsg =
    'I want to build muscle. I have been lifting for about 5 years so I am advanced. ' +
    'I can lift 4 days a week for 60 minutes per session at a full gym. ' +
    'I like an Upper / Lower split and want to focus on chest and arms, and avoid heavy barbell squats because I prefer machines for squats.';
  const multiConv = [
    { role: 'assistant', content: 'Hi! Tell me about your goals and schedule.' },
    { role: 'user', content: bigMsg },
  ];
  // Mocked AI response: marks all 7 fields in known and confirms ready without re-asking anything.
  cfQueue = [{
    response: JSON.stringify({
      known: {
        goal: 'Build muscle',
        experience: 'Advanced',
        days: '4 days/week',
        sessionLength: '60 min',
        equipment: 'Full gym',
        split: 'Upper / Lower',
        focusOrAvoid: 'Focus on chest and arms; avoid heavy barbell squats (prefers machines)',
      },
      reply: 'Got it: 4-day Upper/Lower muscle plan, 60 min at a full gym, emphasizing chest and arms while skipping heavy barbell squats. Tap Build plan whenever you are ready.',
      ready: true,
      options: [],
      multiSelect: false,
    }),
    usage,
  }];
  let r = await send(t, 'chat', multiConv);
  const sentPayload = JSON.parse(cfSeen[0].req.messages[1].content);
  const sysPrompt = cfSeen[0].req.messages[0].content;
  ok(r.s === 200 && r.j.ready === true, 'multi-answer message returns ready=true without extra turns');
  ok(/never\s+re-ask/i.test(sysPrompt) && sysPrompt.includes('"known"'), 'system prompt instructs model to extract known answers first and never re-ask');
  ok(
    sentPayload.known.goal === 'Build muscle' &&
    sentPayload.known.experience === 'Advanced' &&
    sentPayload.known.days === '4 days/week' &&
    sentPayload.known.sessionLength === '60 min' &&
    sentPayload.known.equipment === 'Full gym' &&
    sentPayload.known.split === 'Upper / Lower' &&
    !!sentPayload.known.focusOrAvoid,
    'server extracts all 7 answered fields from one long message before calling the model: ' + JSON.stringify(sentPayload.known)
  );
  ok(Array.isArray(sentPayload.missing) && sentPayload.missing.length === 0, 'no fields left in missing list when all are answered: ' + JSON.stringify(sentPayload.missing));
  ok(
    r.j.known &&
    r.j.known.goal === 'Build muscle' &&
    r.j.known.experience === 'Advanced' &&
    r.j.known.days === '4 days/week' &&
    r.j.known.sessionLength === '60 min' &&
    r.j.known.equipment === 'Full gym' &&
    r.j.known.split === 'Upper / Lower' &&
    r.j.known.focusOrAvoid.includes('squats'),
    'response returns structured known object with all fields marked answered'
  );

  // Partial multi-answer message: answers 4 fields in one message; only the remaining unanswered fields appear in missing.
  reset();
  const partialConv = [
    { role: 'assistant', content: 'Hi! What are you aiming for?' },
    { role: 'user', content: 'Looking to get stronger, I am an intermediate lifter, 3 days a week, 45 min sessions.' },
  ];
  cfQueue = [{
    response: JSON.stringify({
      known: { goal: 'Get stronger', experience: 'Intermediate', days: '3 days/week', sessionLength: '45 min', equipment: '', split: '', focusOrAvoid: '' },
      reply: 'Nice! What equipment do you have available?',
      ready: false,
      options: ['Full gym', 'Dumbbells only', 'Barbell + rack'],
      multiSelect: true,
    }),
    usage,
  }];
  r = await send(t, 'chat', partialConv);
  const p1 = JSON.parse(cfSeen[0].req.messages[1].content);
  ok(r.s === 200 && r.j.ready === false, 'partial multi-answer asks only for remaining info');
  ok(
    p1.known.goal === 'Get stronger' &&
    p1.known.experience === 'Intermediate' &&
    p1.known.days === '3 days/week' &&
    p1.known.sessionLength === '45 min' &&
    !p1.missing.includes('goal') &&
    !p1.missing.includes('experience') &&
    !p1.missing.includes('days') &&
    !p1.missing.includes('sessionLength') &&
    p1.missing.includes('equipment'),
    'answered fields are excluded from missing list and unanswered equipment remains'
  );

  // Follow-up turn passes prior known back + overrides days; also survives long conversation truncation.
  reset();
  const filler = Array.from({ length: 24 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'turn ' + i + ' ' + 'a'.repeat(300),
  }));
  const longFollowUp = [
    ...partialConv,
    { role: 'assistant', content: 'Nice! What equipment do you have available?' },
    ...filler,
    { role: 'user', content: 'I have a barbell + rack at home, actually make it 5 days a week, and coach\'s pick for split, no injuries.' },
  ];
  cfQueue = [{
    response: JSON.stringify({
      known: { goal: '', experience: '', days: '5 days/week', sessionLength: '', equipment: 'Barbell + rack', split: "Coach's pick", focusOrAvoid: 'None / balanced' },
      reply: 'Updated to 5 days/week with barbell + rack. Tap Build plan when ready.',
      ready: true,
      options: [],
      multiSelect: false,
    }),
    usage,
  }];
  r = await send(t, 'chat', longFollowUp, base, { known: r.j.known });
  const p2 = JSON.parse(cfSeen[0].req.messages[1].content);
  ok(
    r.s === 200 &&
    p2.known.goal === 'Get stronger' &&
    p2.known.experience === 'Intermediate' &&
    p2.known.days === '5 days/week' &&
    p2.known.sessionLength === '45 min' &&
    p2.known.equipment === 'Barbell + rack' &&
    p2.missing.length === 0,
    'prior known answers survive long history truncation and later user overrides take precedence'
  );
  ok(
    r.j.known.goal === 'Get stronger' &&
    r.j.known.days === '5 days/week' &&
    r.j.known.equipment === 'Barbell + rack',
    'merged known keeps earlier answers even if model returns blanks for unchanged fields'
  );

  // Grok fallback also receives known + missing and returns merged known.
  reset();
  cfQueue = [{ throw: 'boom' }];
  grokReply = {
    content: JSON.stringify({
      known: { goal: 'Lean / higher reps', experience: 'Beginner', days: '3 days/week', sessionLength: '30 min', equipment: 'Dumbbells only', split: '', focusOrAvoid: '' },
      reply: 'Got it! Any split preference?',
      ready: false,
      options: ["Coach's pick", 'Full Body', 'Upper / Lower'],
      multiSelect: false,
    }),
    status: 200,
  };
  r = await send(t, 'chat', [{ role: 'user', content: 'I want to lose fat, beginner, 3 days a week, 30 min, dumbbells only.' }]);
  const gPayload = JSON.parse(grokSeen.at(-1).messages[1].content);
  ok(
    r.s === 200 &&
    gPayload.known.goal === 'Lean / higher reps' &&
    gPayload.known.equipment === 'Dumbbells only' &&
    !gPayload.missing.includes('goal') &&
    !gPayload.missing.includes('equipment') &&
    r.j.known.sessionLength === '30 min',
    'Grok fallback receives full known context and preserves all extracted answers'
  );
}

console.log(n + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
