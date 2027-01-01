// Offline tests for the AI post-workout review (Coach notes).
// D1 = sql.js, Workers AI = fake env.AI, xAI = fake fetch; no network.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build-review'));
const mod = await import(pathToFileURL(path.join(b, 'index.mjs')).href);
const W = mod.default;
const SQL = await initSqlJs(); const sdb = new SQL.Database();
sdb.exec(fs.readFileSync(path.join(root, 'schema.sql'), 'utf8'));
for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) { try { sdb.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8')); } catch (e) { if (!/duplicate column/.test(e.message)) throw e; } }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const o = []; while (st.step()) o.push(st.getAsObject()); st.free(); return o; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return {}; } }
const DB = { prepare: s => new Stmt(s), batch: async l => { for (const s of l) await s.run(); } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
let uid = 0;
const mkUser = (plan = 'paid') => { const id = 'w' + (++uid), tok = crypto.randomBytes(32).toString('hex');
  sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)', [id, id + '@x.com', '00', 'x', 1, 1, 1, plan]);
  sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)', [sha(tok), id, 'web', 1, Date.now() + 1e9]); return { tok, id }; };
let n = 0, fail = 0; const ok = (c, m) => { if (c) { n++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const usage = { prompt_tokens: 800, completion_tokens: 300, total_tokens: 1100 };
let cfQueue = [], cfSeen = [];
const AI = { run: async (model, req) => { cfSeen.push({ model, req }); const r = cfQueue.length > 1 ? cfQueue.shift() : cfQueue[0];
  if (!r) throw new Error('no reply'); if (r.throw) throw new Error(r.throw); return r; } };
let grokCalls = 0, grokReply = { content: '', status: 200 };
const FETCH = async () => { grokCalls++; return new Response(JSON.stringify({ choices: [{ message: { content: grokReply.content } }], usage }), { status: grokReply.status }); };
const base = { DB, FETCH, AI, XAI_API_KEY: 'test-key-not-real', AI_DAILY_LIMIT: '50', AI_GLOBAL_DAILY_LIMIT: '9999', AI_SPEND_CAP_USD: '20' };
const call = async (p, tok, body, e = base, method = 'POST') => { const r = await W.fetch(new Request('https://a' + p, { method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) }), e); return { s: r.status, j: await r.json() }; };
const chatUsed = id => { const r = sdb.exec("SELECT count FROM ai_usage WHERE user_id='plan-chat:chat:" + id + "'"); return r[0] ? +r[0].values[0][0] : 0; };

const wc = { id: 'wt:e1', exercise: 'Barbell Bench Press', from: 155, to: 160, sessions: 3, sets: 4, reps: 8, units: 'lb' };
const mc = { id: 'mg:barbell bench press|bench press', keep: 'Barbell Bench Press', merge: 'Bench Press' };
const reqBody = (workoutId = 'wk1') => ({ workoutId, lang: 'en', units: 'lb',
  workout: { day: 'Push A', units: 'lb', minutes: 55, exercises: [{ name: 'Barbell Bench Press', planned: 4, repMax: 8, sets: [1, 2, 3, 4].map(() => ({ w: 155, r: 8 })) }] },
  facts: [{ type: 'pr', text: 'New PR: Incline Dumbbell Press, 55 lb x 12.' }], recent: [], weightCandidates: [wc], mergeCandidates: [mc] });
const good = { compliments: ['Great bench work.'], highlights: [{ type: 'pr', text: 'New PR on incline.' }],
  suggestions: [{ type: 'weight', id: 'wt:e1', exercise: 'Barbell Bench Press', from: 155, to: 160, reason: 'Three times.' }, { type: 'weight', id: 'wt:invented', exercise: 'Squat', from: 200, to: 300 }, { type: 'tip', text: 'Finish every set.' }],
  merges: [{ keep: 'Bench Press', merge: 'Barbell Bench Press' }, { keep: 'Squat', merge: 'Leg Press' }] };

console.log('workout review');
{
  let r = await call('/ai/workout-review', '', reqBody());
  ok(r.s === 401, 'unauthenticated request rejected');
  const free = mkUser('free');
  r = await call('/ai/workout-review', free.tok, reqBody());
  ok(r.s === 403, 'free account rejected');
  const u = mkUser();
  r = await call('/ai/workout-review', u.tok, { workoutId: 'x' });
  ok(r.s === 400 && chatUsed(u.id) === 0, 'invalid body rejected without charging');

  cfSeen = []; cfQueue = [{ response: JSON.stringify(good), usage }];
  r = await call('/ai/workout-review', u.tok, reqBody('wk1'));
  ok(r.s === 200 && r.j.review && r.j.review.compliments[0] === 'Great bench work.', 'Workers AI review returned ' + JSON.stringify(r.j).slice(0, 300));
  ok(r.j.provider === 'workers-ai', 'provider is Workers AI');
  ok(r.j.review && r.j.review.suggestions.length === 2 && r.j.review.suggestions[0].id === 'wt:e1' && !r.j.review.suggestions.some(s => s.id === 'wt:invented'), 'invented weight suggestion dropped, tip kept');
  ok(r.j.review && r.j.review.merges.length === 1 && r.j.review.merges[0].keep === 'Barbell Bench Press' && r.j.review.merges[0].merge === 'Bench Press', 'merge limited to supplied candidate, kept name from candidate');
  ok(chatUsed(u.id) === 1, 'one successful review uses 1 of the 25 chat messages');
  ok(r.j.quota && r.j.quota.chat.remaining === 24 && r.j.quota.build.remaining === 5, 'quota reports chat 24 left, builds untouched');
  const sys = cfSeen[0] && cfSeen[0].req.messages[0].content;
  ok(/weightCandidates/.test(sys) && /JSON/.test(sys), 'system prompt restricts suggestions to candidates and asks for JSON');

  cfSeen = [];
  r = await call('/ai/workout-review', u.tok, reqBody('wk1'));
  ok(r.s === 200 && r.j.cached === true && cfSeen.length === 0 && chatUsed(u.id) === 1, 'same workout returns the cached review without charging again');

  cfQueue = [{ response: 'not json', usage }]; grokCalls = 0; grokReply = { content: JSON.stringify(good), status: 200 };
  r = await call('/ai/workout-review', u.tok, reqBody('wk2'));
  ok(r.s === 200 && r.j.provider === 'xai' && grokCalls === 1, 'invalid Workers AI output falls back to Grok ' + JSON.stringify(r.j).slice(0, 200));
  ok(chatUsed(u.id) === 2, 'fallback within one request counts once');

  cfQueue = [{ response: '{"compliments":[]}', usage }]; grokReply = { content: '{"nope":1}', status: 200 };
  r = await call('/ai/workout-review', u.tok, reqBody('wk3'));
  ok(r.s === 502, 'unusable answers from both providers fail');
  ok(chatUsed(u.id) === 2, 'failed review is refunded');

  cfQueue = [{ throw: 'boom' }]; grokReply = { content: 'FENCE' + 'json\n' + JSON.stringify(good) + '\nFENCE', status: 200 };
  grokReply.content = grokReply.content.replaceAll('FENCE', String.fromCharCode(96, 96, 96));
  r = await call('/ai/workout-review', u.tok, reqBody('wk4'), { ...base, AI: undefined });
  ok(r.s === 200 && r.j.provider === 'xai', 'Grok-only setup works and fenced JSON is parsed ' + JSON.stringify(r.j).slice(0, 200));

  const lim = mkUser();
  sdb.run("INSERT INTO ai_usage(user_id,day,count) VALUES(?,?,25)", ['plan-chat:chat:' + lim.id, new Date().toISOString().slice(0, 10)]);
  cfQueue = [{ response: JSON.stringify(good), usage }];
  r = await call('/ai/workout-review', lim.tok, reqBody('wk5'));
  ok(r.s === 429 && r.j.error === 'limit', 'review refused when the 25 daily chat messages are used');
}

console.log('versioned sync of merges and notes');
{
  const { merge } = mod;
  const server = { updatedAt: 200, plans: [], history: [{ id: 'h1' }], exerciseOps: [{ id: 'op1', kind: 'merge', from: 'Bench Press', to: 'Barbell Bench Press', undone: true, v: 2, at: 150 }], coachNotes: [{ id: 'h1', v: 1, at: 10, compliment: 'old' }] };
  const incoming = { updatedAt: 100, plans: [], history: [{ id: 'h1' }, { id: 'h2' }], exerciseOps: [{ id: 'op1', kind: 'merge', from: 'Bench Press', to: 'Barbell Bench Press', undone: false, v: 1, at: 50 }, { id: 'op2', kind: 'separate', a: 'DB Row', b: 'Dumbbell Row', v: 1, at: 60 }], coachNotes: [{ id: 'h1', v: 3, at: 90, compliment: 'new' }, { id: 'h2', v: 1, at: 70 }] };
  const m = merge(server, incoming);
  ok(m.exerciseOps.find(o => o.id === 'op1').undone === true, 'an older device cannot bring back an undone merge');
  ok(m.exerciseOps.some(o => o.id === 'op2'), 'ops only on the older side are kept');
  ok(m.coachNotes.find(c => c.id === 'h1').compliment === 'new' && m.coachNotes.some(c => c.id === 'h2'), 'coach notes union by workout, higher version wins');
  const m2 = merge({ updatedAt: 1, plans: [], history: [] }, { updatedAt: 2, plans: [], history: [] });
  ok(!('exerciseOps' in m2) && !('coachNotes' in m2), 'data without coach notes is unchanged');
  const u = mkUser();
  let r = await call('/data', u.tok, { data: incoming, updatedAt: incoming.updatedAt }, base, 'PUT');
  r = await call('/data', u.tok, { data: server, updatedAt: server.updatedAt }, base, 'PUT');
  ok(r.s === 200 && r.j.data && r.j.data.exerciseOps && r.j.data.exerciseOps.find(o => o.id === 'op1').undone === true && r.j.data.exerciseOps.length === 2, 'PUT /data keeps versioned merge ops ' + JSON.stringify(r.j).slice(0, 200));
}


console.log('AI safety guardrails');
{
  const safety = await import(pathToFileURL(path.join(b, 'ai-safety.js')).href);
  const shared = fs.readFileSync(path.join(root, 'src', 'ai-safety.js'), 'utf8');
  const browser = fs.readFileSync(path.join(root, '..', 'coach.js'), 'utf8');
  const extract = x => x.slice(x.indexOf('// SAFETY-BEGIN'), x.indexOf('// SAFETY-END'));
  ok(extract(shared).length > 100 && extract(shared) === extract(browser), 'worker and browser use the same safety rules');

  const caps = [
    ['Barbell Bench Press', 155, 180, 'lb', 160],
    ['Dumbbell Curl', 20, 25, 'lb', 21],
    ['Barbell Back Squat', 300, 340, 'lb', 310],
    ['Barbell Back Squat', 100, 110, 'lb', 105],
    ['Barbell Bench Press', 100, 110, 'kg', 102.5],
    ['Deadlift', 200, 220, 'kg', 205],
    ['Deadlift', 60, 65, 'kg', 63],
  ];
  ok(caps.every(([name, from, to, units, want]) => safety.asCapWeight(name, from, to, units) === want), 'weight increases are capped by absolute steps and 5% in lb and kg');

  const u = mkUser();
  const body = reqBody('cap1');
  body.weightCandidates = [{ ...wc, from: 40, to: 60 }];
  cfSeen = []; cfQueue = [{ response: JSON.stringify({ ...good, suggestions: [{ type: 'weight', id: 'wt:e1', exercise: wc.exercise, from: 40, to: 60, reason: 'Steady sets.' }] }), usage }];
  let r = await call('/ai/workout-review', u.tok, body);
  ok(r.s === 200 && r.j.review.suggestions[0] && r.j.review.suggestions[0].to === 42, 'server caps an oversized weight candidate ' + JSON.stringify(r.j.review));
  ok(r.j.review && r.j.review.disclaimer === safety.AS_DISCLAIMER, 'review includes the fitness disclaimer');
  const sys = cfSeen[0] && cfSeen[0].req.messages[0].content;
  ok(sys && sys.includes(safety.AS_PROMPT), 'coach prompt contains all safety rules');

  cfQueue = [{ response: JSON.stringify({
    compliments: ['Solid session.'],
    highlights: [{ type: 'other', text: 'Guaranteed muscle gain.' }, { type: 'missed', text: 'You missed one set.' }],
    suggestions: [{ type: 'tip', text: 'Eat more protein and cut calories.' }, { type: 'tip', text: 'Take ibuprofen to treat the soreness.' }],
    merges: []
  }), usage }];
  r = await call('/ai/workout-review', u.tok, reqBody('unsafe1'));
  ok(r.s === 200 && r.j.review.highlights.length === 1 && r.j.review.highlights[0].text === 'You missed one set.' && r.j.review.suggestions.length === 0, 'promises, diet advice and medical treatment are removed');

  const before = chatUsed(u.id);
  cfQueue = [{ response: JSON.stringify({ ...good, compliments: ['This is guaranteed to build muscle.'] }), usage }];
  grokReply = { content: JSON.stringify({ ...good, compliments: ['This is guaranteed to build muscle.'] }), status: 200 };
  r = await call('/ai/workout-review', u.tok, reqBody('unsafe2'));
  ok(r.s === 502 && chatUsed(u.id) === before, 'a review with only an unsafe compliment fails and is refunded');

  const phrases = ['My shoulder hurts', 'Old knee injury', 'I have diabetes', 'I am pregnant', 'Started new medication'];
  let all = true;
  for (let i = 0; i < phrases.length; i++) {
    const q = reqBody('health' + i);
    q.workout.exercises[0].sets[0].note = phrases[i];
    cfSeen = []; grokCalls = 0;
    const used = chatUsed(u.id);
    r = await call('/ai/workout-review', u.tok, q);
    all = all && r.s === 200 && r.j.review.safety === true && r.j.review.suggestions.length === 1 &&
      /doctor or physiotherapist/.test(r.j.review.suggestions[0].text) && !r.j.review.suggestions.some(s => s.type === 'weight') &&
      cfSeen.length === 0 && grokCalls === 0 && chatUsed(u.id) === used;
  }
  ok(all, 'pain, injury, medical condition, pregnancy and medication return only a referral without charging');

  r = await call('/ai/workout-review', u.tok, { ...reqBody('cap1'), healthConcern: true });
  ok(r.s === 200 && r.j.review.safety === true && !r.j.review.suggestions.some(s => s.type === 'weight'), 'a health concern overrides a previously cached review');

  const cu = mkUser();
  let chatOk = true;
  for (const text of phrases) {
    cfSeen = []; grokCalls = 0;
    const messages = [{ role: 'user', content: text }];
    const c = await call('/ai/plan-chat', cu.tok, { action: 'chat', messages });
    const build = await call('/ai/plan-chat', cu.tok, { action: 'build', messages });
    chatOk = chatOk && c.s === 200 && c.j.ready === false && /doctor or physiotherapist/.test(c.j.reply) && c.j.options.length === 0 &&
      build.s === 422 && build.j.error === 'medical_safety' && !build.j.plan && cfSeen.length === 0 && grokCalls === 0;
  }
  ok(chatOk && chatUsed(cu.id) === 0, 'plan chat and plan building stop for health concerns without using AI or quota');

  cfSeen = [];
  cfQueue = [{ response: JSON.stringify({ reply: 'How many days a week can you train?', ready: false, options: ['3 days', '4 days'], multiSelect: false }), usage }];
  r = await call('/ai/plan-chat', cu.tok, { action: 'chat', messages: [{ role: 'user', content: 'I want to build muscle. No injuries.' }] });
  ok(r.s === 200 && r.j.reply === 'How many days a week can you train?' && r.j.disclaimer === safety.AS_DISCLAIMER, 'normal plan chat still works and includes the disclaimer');
  ok(cfSeen[0] && cfSeen[0].req.messages[0].content.includes(safety.AS_PROMPT), 'plan chat prompt contains all safety rules');
  const pc = await import(pathToFileURL(path.join(b, 'plan-chat.js')).href);
  ok(pc.chatMessages('chat-build', [{ role: 'user', content: 'Build a plan' }])[0].content.includes(safety.AS_PROMPT), 'plan building prompt contains all safety rules');

  cfQueue = [{ response: JSON.stringify({ reply: 'Cut your calories and eat more protein.', ready: true, options: [], multiSelect: false }), usage }];
  r = await call('/ai/plan-chat', cu.tok, { action: 'chat', messages: [{ role: 'user', content: 'What should I do?' }] });
  ok(r.s === 200 && r.j.ready === false && !/calories|protein/.test(r.j.reply), 'unsafe plan chat reply is replaced');

  const savedUser = mkUser();
  await call('/data', savedUser.tok, { data: { updatedAt: Date.now(), plans: [], history: [{ id: 'saved1', date: Date.now(), exercises: [{ name: 'Barbell Bench Press', sets: [{ w: 155, r: 8, note: 'Wrist pain' }] }] }] }, updatedAt: Date.now() }, base, 'PUT');
  cfSeen = [];
  r = await call('/ai/workout-review', savedUser.tok, reqBody('saved1'));
  ok(r.s === 200 && r.j.review.safety === true && cfSeen.length === 0, 'server also checks notes in synced workout history');
  const merged = mod.merge({ updatedAt: 1, plans: [], history: [], aiSafetyAt: 123 }, { updatedAt: 2, plans: [], history: [] });
  ok(merged.aiSafetyAt === 123, 'sync keeps the chat safety timestamp');
}

console.log('coach reviews saved in AI history');
{
  const hu = mkUser();
  cfSeen = []; cfQueue = [{ response: JSON.stringify(good), usage }];
  let r = await call('/ai/workout-review', hu.tok, reqBody('hist1'));
  ok(r.s === 200 && r.j.review && !r.j.cached, 'first review generated');
  const chats = sdb.exec("SELECT kind,title FROM ai_chats WHERE user_id='" + hu.id + "'");
  const rows = chats[0] ? chats[0].values : [];
  ok(rows.length === 1 && rows[0][0] === 'coach' && /Push A/.test(rows[0][1]), 'review saved as a coach chat in AI history: ' + JSON.stringify(rows));
  const list = await call('/ai/chats', hu.tok, null, base, 'GET');
  ok(list.s === 200 && JSON.stringify(list.j).includes('coach'), 'coach chat appears in the history list');
  cfSeen = [];
  r = await call('/ai/workout-review', hu.tok, reqBody('hist1'));
  ok(r.s === 200 && r.j.cached === true && cfSeen.length === 0, 'reopening the same workout uses the cache');
  ok(sdb.exec("SELECT count(*) FROM ai_chats WHERE user_id='" + hu.id + "'")[0].values[0][0] === 1, 'cached review is not saved twice');
  cfSeen = []; cfQueue = [{ response: JSON.stringify(good), usage }];
  r = await call('/ai/workout-review', hu.tok, reqBody('hist2'));
  const sent = cfSeen[0] && JSON.parse(cfSeen[0].req.messages[1].content);
  ok(r.s === 200 && sent && sent.memory && JSON.stringify(sent.memory).includes('Great bench work'), 'next review gets the account memory with the earlier coach note');
  ok(cfSeen[0] && /do not repeat/i.test(cfSeen[0].req.messages[0].content), 'review prompt tells the coach not to repeat earlier suggestions');
  const other = mkUser();
  cfSeen = []; cfQueue = [{ response: JSON.stringify(good), usage }];
  await call('/ai/workout-review', other.tok, reqBody('hist3'));
  const sent2 = cfSeen[0] && JSON.parse(cfSeen[0].req.messages[1].content);
  ok(sent2 && !sent2.memory, 'another account gets no memory from this one');
}

console.log(n + ' checks, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
