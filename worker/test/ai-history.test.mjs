import assert from 'node:assert/strict';
// Offline tests for conversational plan creation.
// Run: node test/workers-ai.test.mjs   (D1 = sql.js, Workers AI = fake env.AI, xAI = fake fetch; no network)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url'; import initSqlJs from 'sql.js';
import { stageWorker } from './load-worker.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), root = path.join(dir, '..'), b = stageWorker(path.join(dir, '.build-aihistory'));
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
let checks = 0, fail = 0; const ok = (c, m) => { assert.ok(c,m); if (c) { checks++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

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



const H = await import(pathToFileURL(path.join(b, 'ai-history.js')).href);


const rows = (sql, ...args) => { const st=sdb.prepare(sql); st.bind(args); const out=[]; while(st.step())out.push(st.getAsObject()); st.free(); return out; };
const count = table => rows('SELECT COUNT(*) AS n FROM '+table)[0].n;
const req = async (method,p,tok,body,e=env) => {
 const r=await W.fetch(new Request('https://a'+p,{method,headers:{...(tok?{Authorization:'Bearer '+tok}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),e);
 return {s:r.status,j:await r.json()};
};
let seq=0;
const A=mkUser(), aId='w'+uid;
const B=mkUser(), bId='w'+uid;
const env={DB,AI_PROVIDER:'xai',XAI_API_KEY:'test-key-not-real',AI_DAILY_LIMIT:'50',AI_GLOBAL_DAILY_LIMIT:'9999',AI_SPEND_CAP_USD:'20'};
let seen=[], reply=null, failAI=false, during=null;
env.FETCH=async(url,opts)=>{
 const sent=JSON.parse(opts.body);seen.push(sent);
 if(during){const fn=during;during=null;await fn();}
 if(failAI)return new Response('{}',{status:500});
 const name=sent.response_format.json_schema.name;
 let out;
 if(reply){out=reply;reply=null;}
 else if(name==='simple_lift_chat')out={known:{goal:'',experience:'',days:'',sessionLength:'',equipment:'',split:'',focusOrAvoid:''},reply:'Noted. Which days can you train?',ready:false,options:['Monday','Friday'],multiSelect:false};
 else if(name==='simple_lift_progress_chat')out={reply:'Consider a lighter week to recover.',canAdjust:true,options:[],multiSelect:false};
 else out=plan;
 return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(out)}}],usage}),{status:200});
};
const payload=()=>JSON.parse(seen.at(-1).messages[1].content);
const clearLimits=()=>{sdb.run('DELETE FROM rl');sdb.run('DELETE FROM ai_usage');};
const say=async(tok,text,extra={},p='/ai/plan-chat')=>{
 clearLimits();
 const action=extra.action||'chat';
 const body={history:true,action,turnId:'turn-'+String(++seq),newUser:action==='chat',messages:[{role:'user',content:text}],summary:{units:'lb',activePlan:plan,stats:{totalWorkouts:5}},...extra};
 return req('POST',p,tok,body);
};
const check=async(c,label)=>ok(c,label);

console.log('saved AI history');
assert.equal((await req('GET','/ai/chats')).s,401);
assert.equal((await req('DELETE','/ai/chats')).s,401);
ok(true,'history endpoints require authentication');

let first=await say(A,'I want to build muscle. I am a beginner and train at a full gym. Contact a@example.com',{turnId:'first-turn'});
assert.equal(first.s,200,JSON.stringify(first));
ok(first.j.saved===true&&!!first.j.chatId,'plan chat saves the first turn');
const chatA=first.j.chatId;
let got=await req('GET','/ai/chats/'+chatA,A);
assert.deepEqual(got.j.messages.map(m=>m.role),['user','assistant']);
assert.equal(got.j.chat.known.goal,'Build muscle');
ok(true,'saved chat contains both messages and known answers');

let before=seen.length;
let replay=await say(A,'I want to build muscle.',{turnId:'first-turn'});
ok(replay.s===200&&replay.j.chatId===chatA&&seen.length===before,'retry returns saved reply without calling AI again');
assert.equal(rows('SELECT * FROM ai_messages WHERE chat_id=?',chatA).length,2);

for(let i=0;i<8;i++){
 const r=await say(A,'Continue with schedule detail '+i,{chatId:chatA,messages:[{role:'user',content:'Continue with schedule detail '+i}]});
 assert.equal(r.s,200,JSON.stringify(r));
 assert.equal(r.j.chatId,chatA);
}
let p=payload();
ok(p.conversation.length<=8&&p.conversation.at(-1).content==='Continue with schedule detail 7','provider receives only recent messages');
ok(!!p.memory.earlierInThisChat&&p.memory.earlierInThisChat.includes('build muscle'),'older messages are represented by a rolling recap');
ok(p.known.goal==='Build muscle'&&p.known.experience==='Beginner'&&!p.missing.includes('goal'),'saved known answers prevent re-asking');

let built=await say(A,'ignored',{chatId:chatA,action:'build',newUser:false,messages:[{role:'user',content:'Continue with schedule detail 7'}]});
assert.equal(built.s,200,JSON.stringify(built));
got=await req('GET','/ai/chats/'+chatA,A);
ok(got.j.messages.filter(m=>m.role==='user').length===9&&got.j.messages.at(-1).type==='plan','building a plan saves the result without duplicating the user message');
ok(!!built.j.suggestionId&&got.j.chat.state.suggestionStatus==='given'&&got.j.chat.state.plan.name==='Upper Lower','generated plan is saved as a suggestion');

let fb=await req('POST','/ai/chats/'+chatA+'/feedback',A,{suggestionId:built.j.suggestionId,status:'applied'});
assert.equal(fb.s,200);

const prog=await say(A,'Should I take a deload?',{},'/ai/progress-chat');
assert.equal(prog.s,200,JSON.stringify(prog));
p=payload();
ok(p.memory.previousChats.length>=1&&p.memory.preferences.goal==='Build muscle','progress chat receives recap and preferences from previous chats');
ok(p.memory.suggestions.some(s=>s.status==='applied'),'applied suggestions are included in memory');
ok(!JSON.stringify(p.memory).includes('a@example.com')&&!JSON.stringify(p.memory).includes(chatA),'memory sent to provider omits email addresses and chat ids');

fb=await req('POST','/ai/chats/'+prog.j.chatId+'/feedback',A,{suggestionId:prog.j.suggestionId,status:'dismissed'});
assert.equal(fb.s,200);
const adjust=await say(A,'Make it lighter',{chatId:prog.j.chatId,action:'adjust',newUser:true},'/ai/progress-chat');
assert.equal(adjust.s,200,JSON.stringify(adjust));
ok(payload().memory.suggestions.some(s=>s.status==='dismissed'),'dismissed suggestions are included in memory');
ok(payload().conversation.at(-1).content==='Make it lighter','progress adjustment continues the saved chat');

const second=await say(A,'Help me plan another block');
assert.equal(second.s,200);
ok(second.j.chatId!==chatA&&payload().known.equipment==='Full gym','new plan chat remembers preferences from earlier chats');
const secondData=await req('GET','/ai/chats/'+second.j.chatId,A);
ok(!secondData.j.chat.known.equipment,'inherited preferences are not copied into another chat');

const coach=await H.saveCoachNote(env,aId,{title:'Push day',content:'Great consistency today.',suggestions:['Add a pause to your rows']});


const coachGot=await req('GET','/ai/chats/'+coach.chatId,A);
ok(coachGot.s===200&&coachGot.j.chat.kind==='coach'&&coachGot.j.messages.length===2,'coach notes can be saved in the same account history');

const bChat=await say(B,'I am advanced and want to get stronger. PRIVATE-B');
assert.equal(bChat.s,200);
ok(!JSON.stringify(seen.at(-1)).includes('build muscle')&&!payload().memory,'another user receives none of the first user history');

let list=await req('GET','/ai/chats',A);
ok(list.j.chats.length===4&&list.j.chats.every(c=>c.id!==bChat.j.chatId),'list contains only the signed-in user chats');
const page1=await req('GET','/ai/chats?limit=2',A);
const page2=await req('GET','/ai/chats?limit=2&cursor='+encodeURIComponent(page1.j.next),A);
ok(page1.j.chats.length===2&&page2.j.chats.length===2&&!page2.j.next&&new Set([...page1.j.chats,...page2.j.chats].map(c=>c.id)).size===4,'chat list supports pagination');
const only=await req('GET','/ai/chats?kind=progress',A);
ok(only.j.chats.length===1&&only.j.chats[0].id===prog.j.chatId,'chat list filters by kind');

assert.equal((await req('GET','/ai/chats/'+chatA,B)).s,404);
assert.equal((await req('DELETE','/ai/chats/'+chatA,B)).s,404);
assert.equal((await req('POST','/ai/chats/'+chatA+'/feedback',B,{suggestionId:built.j.suggestionId,status:'dismissed'})).s,404);
before=seen.length;
const cross=await say(B,'Try to use another chat',{chatId:chatA});
ok(cross.s>=400&&seen.length===before,'another user cannot read, delete, update, or continue a chat');

const watchTok=crypto.randomBytes(32).toString('hex');
sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)',[sha(watchTok),aId,'watch',1,Date.now()+1e9]);
ok((await req('GET','/ai/chats',watchTok)).s===401,'watch tokens cannot access AI chat history');

let n=count('ai_messages');
failAI=true;
const failed=await say(A,'This request will fail',{chatId:chatA});
failAI=false;
ok(failed.s===502&&count('ai_messages')===n,'failed AI request saves nothing');

const epoch=(await req('GET','/ai/chats',A)).j.epoch;
let del=await req('DELETE','/ai/chats/'+chatA,A);
ok(del.s===200&&(await req('GET','/ai/chats/'+chatA,A)).s===404&&rows('SELECT * FROM ai_messages WHERE chat_id=?',chatA).length===0,'deleting one chat removes its messages');
ok((await req('GET','/ai/chats',A)).j.chats.length===3,'deleting one chat keeps the other chats');
before=seen.length;
const stale=await say(A,'Continue deleted chat',{chatId:chatA,known:{goal:'Build muscle'}});
ok(stale.s===409&&seen.length===before,'deleted chat cannot be continued or recreated');
const staleRetry=await say(A,'I want to build muscle.',{turnId:'first-turn',historyEpoch:epoch});
ok(staleRetry.s===409,'stale retry cannot recreate deleted first message');

const afterDelete=await say(A,'Start something different',{known:{goal:'old value'}});
assert.equal(afterDelete.s,200);
ok(!JSON.stringify(payload()).includes('PRIVATE-B'),'recap remains private to the account');
ok(!JSON.stringify(payload().memory||{}).includes('Contact [email]')&&!payload().known.goal,'deleted chat is removed from AI memory');

// Workers AI (primary provider) receives the same compact memory.
let cfMemory=null;
const cfEnv={...env,AI_PROVIDER:'workers',AI:{run:async(model,request)=>{cfMemory=request.messages;return {response:JSON.stringify({reply:'Your progress is steady.',canAdjust:false,options:[],multiSelect:false}),usage};}}};
clearLimits();
const cf=await req('POST','/ai/progress-chat',A,{history:true,action:'chat',newUser:true,turnId:'cf-turn',messages:[{role:'user',content:'How am I doing?'}],summary:{stats:{totalWorkouts:5}}},cfEnv);
ok(cf.s===200&&cf.j.saved&&!!JSON.parse(cfMemory[1].content).memory,'Workers AI receives compact memory and saves its reply');

sdb.run("INSERT INTO ai_reports(id,created,user_id,source,reason) VALUES('report-a',1,?,'plan','other')",[aId]);
const cleared=await req('DELETE','/ai/chats',A);
ok(cleared.s===200&&rows('SELECT * FROM ai_chats WHERE user_id=?',aId).length===0&&rows('SELECT * FROM ai_messages WHERE user_id=?',aId).length===0,'clear all removes every chat and message for the user');
ok((await req('GET','/ai/chats',B)).j.chats.length===1,'clearing one account does not affect another');
ok(rows("SELECT * FROM ai_reports WHERE id='report-a'").length===1,'clearing AI history leaves AI reports unchanged');

during=async()=>{await req('DELETE','/ai/chats',A);};
const raced=await say(A,'Message while clearing history');
ok(raced.s===200&&raced.j.saved===false&&rows('SELECT * FROM ai_chats WHERE user_id=?',aId).length===0,'clearing history during an AI request prevents the reply from restoring it');

const legacy=await req('POST','/ai/progress-chat',A,{action:'chat',messages:[{role:'user',content:'Legacy question'}],summary:{stats:{totalWorkouts:5}}});
assert.equal(legacy.s,200,JSON.stringify(legacy));
const legacy2=await req('POST','/ai/progress-chat',A,{action:'chat',messages:[{role:'user',content:'Legacy question'},{role:'assistant',content:legacy.j.reply},{role:'user',content:'Legacy follow-up'}],summary:{stats:{totalWorkouts:5}}});
ok(legacy2.s===200&&legacy2.j.chatId===legacy.j.chatId&&rows('SELECT * FROM ai_messages WHERE chat_id=?',legacy.j.chatId).length===4,'older app versions also save and continue conversations');

await say(A,'Another chat for account deletion');
sdb.run('UPDATE users SET has_pw=0 WHERE id=?',[aId]);
const account=await req('POST','/auth/delete-account',A,{confirm:'DELETE'});
ok(account.s===200&&account.j.deleted===true,'account deletion succeeds');
ok(rows('SELECT * FROM ai_chats WHERE user_id=?',aId).length===0&&rows('SELECT * FROM ai_messages WHERE user_id=?',aId).length===0&&rows('SELECT * FROM ai_history_state WHERE user_id=?',aId).length===0,'account deletion immediately removes all AI history');
ok((await req('GET','/ai/chats',B)).j.chats.length===1,'account deletion keeps other users chats');

// A database that has not received the migration still supports AI and account deletion.
sdb.exec('DROP TABLE ai_messages; DROP TABLE ai_chats; DROP TABLE ai_history_state;');
const old=await say(B,'Works before migration');
ok(old.s===200&&!old.j.chatId,'AI continues to work before the migration is applied');
sdb.run('UPDATE users SET has_pw=0 WHERE id=?',[bId]);
ok((await req('POST','/auth/delete-account',B,{confirm:'DELETE'})).s===200,'account deletion works before the migration is applied');

console.log(`${checks} checks, ${fail} failed`);
process.exit(fail?1:0); 
