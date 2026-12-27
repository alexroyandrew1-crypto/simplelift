// v52: cardio inside active workouts, same-day cardio in tracked exercise history, and the Progress cardio trend.
// Run: node test/cardio-progress.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('cardio-progress');
let PORT = 0;
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: ''}]},
  {id: 'd2', name: 'Pull', rest: false, exercises: [{id: 'e2', name: 'Barbell Row', sets: 3, repMin: 6, repMax: 8, weight: 115, rest: 120, note: ''}]},
  {id: 'd3', name: 'Legs', rest: false, exercises: [{id: 'e3', name: 'Squat', sets: 3, repMin: 5, repMax: 5, weight: 185, rest: 120, note: ''}]},
  {id: 'd4', name: 'Rest', rest: true, exercises: []}]};

async function openApp(browser, {hist, settings = {}, lang = 'en', width = 390, mock = false}) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width, height: 844, deviceScaleFactor: 2});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument((mock) => {
    window.fetch = async () => new Response('{}', {status: 200});
    if (mock) { // a recording Screen Wake Lock
      window.__wl = {requests: 0, releases: 0, live: 0};
      Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => {
        window.__wl.requests++; window.__wl.live++;
        const l = {}; let on = true;
        const s = {addEventListener: (e, f) => { l[e] = f; }, release: async () => { if (on) { on = false; window.__wl.releases++; window.__wl.live--; l.release && l.release(); } }};
        return s; }}});
    }
  }, mock);
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate((plan, hist, lang, settings) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', lang); localStorage.setItem('simplelift_lang_toast', lang);
    localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: Object.assign({units: 'lb', unitsChosen: true}, settings), plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
  }, PLAN, hist, lang, settings);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
  return page;
}

const KEYS = ['cd.trend','cd.day','cd.totalSessions','cd.totalMin','cd.thisWeek','cd.weekly','cd.empty','cd.deleted'];
const langFiles = ['i18n.js', ...fs.readdirSync(ROOT).filter(f => /^lang-\w+\.js$/.test(f))];
for (const f of langFiles) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const x = src.indexOf('"__ex":');
  const bad = KEYS.filter(k => {
    const at = src.indexOf('"' + k + '":');
    const line = src.split('\n').find(l => l.startsWith('"' + k + '":'));
    if (at < 0 || !line || (f !== 'i18n.js' && (x < 0 || at > x))) return true;
    try {
      const v = JSON.parse(line.slice(line.indexOf(':') + 1).trim().replace(/,$/, ''));
      return typeof v !== 'string' || !v.trim() || (k === 'cd.day' && !v.includes('{v}'));
    } catch (e) { return true; }
  });
  check(!bad.length, f + ': new cardio strings translated' + (f === 'i18n.js' ? '' : ' before __ex') + (bad.length ? ' missing ' + bad.join(',') : ''));
}
check(langFiles.length === 16, 'all 16 language files checked');

const local = (y, m, d, h = 12, min = 0) => new Date(y, m, d, h, min).getTime();
const workout = (id, date, extra = {}) => Object.assign({id, date, planId:'p1', planName:'PPL', dayName:'Push', units:'lb', minutes:40,
  exercises:[{name:'Bench Press', sets:[{w:155,r:8}]}]}, extra);
const cardio = (id, date, sec, type, notes = '') => ({id, date, kind:'cardio', planId:'p1', planName:'PPL', dayName:'Cardio', units:'lb',
  minutes:Math.round(sec/60), cardio:{sec,type,notes}, exercises:[]});

async function nav(page, v, p = {}) {
  await page.evaluate((v,p) => { stack=[]; route={v,p}; afterNav(); }, v, p);
  await sleep(100);
}
async function overflow(page, selector) {
  return page.evaluate(selector => {
    const doc = document.documentElement;
    const els = [...document.querySelectorAll(selector)];
    const bad = [];
    for (const el of els) for (const e of [el, ...el.querySelectorAll('*')]) {
      const b = e.getBoundingClientRect();
      if (b.width && (b.left < -1 || b.right > innerWidth + 1)) bad.push(e.className || e.tagName);
    }
    return {ok: doc.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth && !bad.length,
      scroll:doc.scrollWidth, width:innerWidth, bad:bad.slice(0,5)};
  }, selector);
}
async function addCardio(page, min, type, notes) {
  await page.evaluate(() => document.querySelector('.sess-cardio .add-cardio-btn').click());
  await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
  if (min) await page.type('#cdMin', String(min));
  if (type) await page.evaluate(type => document.querySelector('.sheet [data-act="cardioType"][data-v="' + type + '"]').click(), type);
  if (notes) await page.type('#cdNotes', notes);
  await page.evaluate(() => document.querySelector('.sheet [data-sv="0"]').click());
  await page.waitForFunction(() => !document.querySelector('.sheet-bg'));
  await sleep(100);
}

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  PORT = server.address().port;
  const browser = await puppeteer.launch({executablePath:chromePath(), headless:'new', userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-cdpg-')), args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  try {
    // ---------- active workout ----------
    let page = await openApp(browser, {hist:[]});
    await page.emulateTimezone('America/Los_Angeles');
    await page.evaluate(async () => { await startWorkout(0); });
    await page.waitForSelector('.ex-card');
    check(await page.evaluate(() => !document.querySelector('#sessCardioList .cd-entry')), 'active workout starts without a cardio list');

    await page.evaluate(() => {
      const s=db().active.exercises[0].sets[0]; s.w=185; s.r=7; s.done=true; Store.save(); render();
      window.__exercise=document.querySelector('.ex-card');
      window.__anims=[];
      document.addEventListener('animationstart', e => { if(e.target.id==='view') window.__anims.push(e.animationName); }, true);
    });
    await sleep(450);
    await page.evaluate(() => { window.__anims=[]; window.__scroll=scrollY; });
    await addCardio(page, 20, 'run', 'easy 3 km');
    let r = await page.evaluate(() => {
      const a=db().active, list=document.querySelector('#sessCardioList');
      return {view:route.v, text:list && list.textContent, n:list ? list.querySelectorAll('.cd-entry').length : 0,
        same:window.__exercise===document.querySelector('.ex-card'), set:a.exercises[0].sets[0],
        shown:document.querySelector('.ex-card [data-bind="set.0.0.w"]').value,
        anims:window.__anims, scroll:scrollY===window.__scroll, opacity:getComputedStyle(document.querySelector('#view')).opacity,
        under:!!document.querySelector('.sess-cardio .add-cardio-btn + #sessCardioList')};
    });
    check(r.view==='session' && r.n===1 && r.under && /Run/.test(r.text) && /20 min/.test(r.text) && /easy 3 km/.test(r.text), 'cardio added during a workout appears under + Add cardio (' + JSON.stringify(r) + ')');
    check(r.same && String(r.set.w)==='185' && String(r.set.r)==='7' && r.set.done && r.shown==='185', 'adding cardio preserves lifting sets and the existing exercise elements');
    check(!r.anims.length && r.scroll && +r.opacity>0.99, 'adding cardio does not flash or move the workout screen');

    await addCardio(page, 0, 'bike', '<b>notes only</b>');
    r=await page.evaluate(() => ({n:document.querySelectorAll('#sessCardioList .cd-entry').length, text:document.querySelector('#sessCardioList').textContent, html:!!document.querySelector('#sessCardioList .cd-entry-note b')}));
    check(r.n===2 && r.text.includes('<b>notes only</b>') && !r.html, 'a second, notes-only cardio entry is shown and escaped');

    await page.evaluate(() => document.querySelectorAll('#sessCardioList .cd-remove')[1].click());
    await page.waitForSelector('.sheet [data-sv="1"]');
    await page.evaluate(() => document.querySelector('.sheet [data-sv="1"]').click());
    await sleep(100);
    check(await page.evaluate(() => document.querySelectorAll('#sessCardioList .cd-entry').length===2), 'cancelling removal keeps the cardio entry');
    await page.evaluate(() => document.querySelectorAll('#sessCardioList .cd-remove')[1].click());
    await page.waitForSelector('.sheet [data-sv="0"]');
    await page.evaluate(() => document.querySelector('.sheet [data-sv="0"]').click());
    await sleep(100);
    r=await page.evaluate(() => ({view:route.v,n:document.querySelectorAll('#sessCardioList .cd-entry').length,cd:db().history.filter(h=>h.kind==='cardio').length,done:db().active.exercises[0].sets[0].done,same:window.__exercise===document.querySelector('.ex-card')}));
    check(r.view==='session' && r.n===1 && r.cd===1 && r.done && r.same, 'removing cardio deletes only that entry and keeps the workout open');

    // Overnight: cardio logged during this workout before midnight remains visible; unrelated older cardio does not.
    r=await page.evaluate(() => {
      const a=db().active, saved=JSON.stringify(db().history), started=a.started;
      const today=pgDayStart(Date.now()), yesterday=pgAddDays(today,-1);
      a.started=yesterday+22*3600e3;
      db().history.push({id:'before',date:yesterday+20*3600e3,kind:'cardio',cardio:{sec:600,type:'walk',notes:''},exercises:[]});
      db().history.push({id:'during',date:yesterday+23*3600e3,kind:'cardio',cardio:{sec:300,type:'row',notes:''},exercises:[]});
      render();
      const ids=[...document.querySelectorAll('#sessCardioList .cd-entry')].map(e=>e.dataset.cd);
      db().history=JSON.parse(saved); a.started=started; Store.save(); render();
      return ids;
    });
    check(r.length===2 && r.includes('during') && !r.includes('before'), 'overnight workout keeps cardio logged during the session and excludes earlier cardio');

    await page.evaluate(() => scrollTo(0,0));
    await sleep(300);
    await page.screenshot({path:path.join(ART,'active-workout.png')});
    r=await overflow(page,'.sess-cardio');
    check(r.ok,'active workout cardio fits at 390px ('+JSON.stringify(r)+')');

    const wid=await page.evaluate(() => { const id=db().active.id; finishWorkout(); return id; });
    r=await page.evaluate(wid => ({
      active:db().active, cardio:db().history.filter(h=>h.kind==='cardio').length,
      workouts:db().history.filter(h=>h.kind!=='cardio').length,
      total:document.querySelector('#cdTotalSessions')?.textContent,
      mins:document.querySelector('#cdTotalMin')?.textContent,
      week:pgStats().n
    }),wid);
    check(!r.active && r.cardio===1 && r.workouts===1 && r.total==='1' && r.mins==='20' && r.week===1, 'finishing keeps one cardio entry and counts it once ('+JSON.stringify(r)+')');
    await nav(page,'hist',{id:wid});
    check(await page.evaluate(() => /Run/.test(document.querySelector('#histCardio')?.textContent || '')), 'finished workout history shows the same-day cardio');
    await page.close();

    // ---------- tracked exercises and trend ----------
    const now=new Date();
    const mon=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    mon.setDate(mon.getDate()-((mon.getDay()+6)%7));
    const prevWeek=new Date(mon); prevWeek.setDate(prevWeek.getDate()-7);
    const old=new Date(mon); old.setDate(old.getDate()-7*10);

    // Fixed past dates around DST; evening local time in Los Angeles is the next UTC day.
    const d1=local(2026,3,5,12), d2=local(2026,3,6,12), d3=local(2026,3,7,12);
    const hist=[
      workout('w1',d1),
      workout('w2',d2),
      workout('w3',d3),
      cardio('c1',local(2026,3,5,0,5),1200,'run'),
      cardio('c2',local(2026,3,5,23,55),600,'bike'),
      cardio('c3',local(2026,3,7,21,0),900,'walk'),
      cardio('c4',mon.getTime()+1000,1500,'row'),
      cardio('c5',prevWeek.getTime()+12*3600e3,1800,'swim'),
      cardio('c6',old.getTime()+12*3600e3,600,'run')
    ];
    page=await openApp(browser,{hist,settings:{track:{days:[],exercises:['Bench Press']}}});
    await page.emulateTimezone('America/Los_Angeles');
    // Rebuild fixed dates inside the browser's timezone.
    await page.evaluate(() => {
      const L=(d,h,m=0)=>new Date(2026,3,d,h,m).getTime();
      const set=(id,date)=>{db().history.find(h=>h.id===id).date=date;};
      set('w1',L(5,12)); set('w2',L(6,12)); set('w3',L(7,12));
      const now=new Date(), mon=new Date(now.getFullYear(),now.getMonth(),now.getDate());
      mon.setDate(mon.getDate()-((mon.getDay()+6)%7));
      const week=(n)=>{const d=new Date(mon);d.setDate(d.getDate()+7*n);d.setHours(0,1);return d.getTime();};
      set('c4',week(0)); set('c5',week(-1)); set('c6',week(-10));
      set('c1',L(5,0,5)); set('c2',L(5,23,55)); set('c3',L(7,21));
      Store.save();
    });
    await nav(page,'history',{kind:'exercises'});
    await page.evaluate(() => document.querySelector('[data-act="openTrack"][data-name="Bench Press"]').click());
    await sleep(450);
    r=await page.evaluate(() => [...document.querySelectorAll('#view .lrow')].map(e=>({text:e.textContent,cardio:[...e.querySelectorAll('.ex-cardio')].map(x=>x.textContent),cls:e.className})));
    check(r.length===3, 'tracked exercise shows three history rows');
    check(r[2] && r[2].cardio.length===1 && r[2].cardio[0].includes('Cardio: 20 min Run, 10 min Bike'), 'same-day cardio entries are joined on the exercise row, including early morning and late evening ('+JSON.stringify(r[2])+')');
    check(r[0] && r[0].cardio.length===1 && r[0].cardio[0].includes('Cardio: 15 min Walk'), 'evening cardio matches the local calendar day ('+JSON.stringify(r[0])+')');
    check(r[1] && r[1].cardio.length===0 && !/cardio/i.test(r[1].text) && !r[1].cls.includes('has-cardio'), 'a day without cardio has no cardio text ('+JSON.stringify(r[1])+')');
    check(await page.evaluate(() => !document.querySelector('#pgCardio') && !/no cardio/i.test(document.querySelector('#view').textContent)), 'exercise detail keeps its layout and never says no cardio');
    await page.screenshot({path:path.join(ART,'tracked-exercise.png')});

    r=await page.evaluate(() => {
      const L=(d,h,m=0)=>new Date(2026,3,d,h,m).getTime();
      const row={date:L(6,0,30),started:L(5,23,0)};
      return cdForLog(row,cdByDay()).map(c=>c.id);
    });
    check(JSON.stringify(r)==='["c2"]','overnight exercise history includes cardio logged during that workout before midnight ('+JSON.stringify(r)+')');

    await nav(page,'history');
    await sleep(450);
    r=await page.evaluate(() => ({
      title:document.querySelector('#pgCardio')?.previousElementSibling?.textContent,
      bars:[...document.querySelectorAll('#pgCardio .pgwk > div > span')].map(e=>e.textContent),
      sessions:document.querySelector('#cdTotalSessions')?.textContent,
      mins:document.querySelector('#cdTotalMin')?.textContent,
      week:document.querySelector('#cdThisWeek')?.textContent,
      cur:document.querySelectorAll('#pgCardio .pgwk .cur').length,
      after:document.querySelector('#pgTrends').compareDocumentPosition(document.querySelector('#pgCardio'))===Node.DOCUMENT_POSITION_FOLLOWING
    }));
    // Total: 20+10+15+25+30+10 = 110 minutes. Some fixed April dates could overlap recent weeks only in April 2026.
    check(r.title==='Cardio trend' && r.bars.length===8 && r.cur===1 && r.after,'Progress shows an 8-week Cardio trend after the existing trends ('+JSON.stringify(r)+')');
    check(r.sessions==='6' && r.mins==='110','cardio totals count each cardio log once and exclude lifting workouts');
    check(r.bars[7]==='25' && r.bars[6]==='30' && r.week==='25','weekly cardio bars show this week and last week');
    r=await overflow(page,'#pgCardio');
    check(r.ok,'cardio trend fits at 390px ('+JSON.stringify(r)+')');
    await page.evaluate(() => document.querySelector('#pgCardio').scrollIntoView({block:'center'}));
    await page.screenshot({path:path.join(ART,'cardio-trend.png')});

    await nav(page,'history',{kind:'workouts'});
    check(await page.evaluate(() => !!document.querySelector('#pgCardio .pgwk')),'cardio trend is also on the Tracked workouts overview');

    // Long notes and translated / RTL layouts.
    await page.evaluate(() => {
      const c=db().history.find(h=>h.id==='c3'); c.cardio.sec=0; c.cardio.type=''; c.cardio.notes='X'.repeat(300);
      Store.save();
    });
    for (const lang of ['de','ru','ar']) {
      await page.evaluate(async lang => { await I18N.use(lang); },lang);
      await nav(page,'history');
      const a=await overflow(page,'#pgCardio');
      const translated=await page.evaluate(() => document.querySelector('#pgCardio').previousElementSibling.textContent===t('cd.trend') && t('cd.trend')!=='Cardio trend');
      await nav(page,'history',{kind:'exercises',ex:'Bench Press'});
      const b=await overflow(page,'#view .lrow');
      check(a.ok && b.ok && translated,lang+': translated cardio views fit at 390px, including long notes ('+JSON.stringify({a,b})+')');
    }
    await page.close();

    // ---------- no cardio ----------
    page=await openApp(browser,{hist:[workout('w1',Date.now())]});
    await nav(page,'history');
    r=await page.evaluate(() => ({text:document.querySelector('#pgCardio')?.textContent,bars:document.querySelectorAll('#pgCardio .pgwk').length}));
    check(r.text==='Log cardio to see your cardio trend here.' && r.bars===0,'Progress with no cardio shows a clean empty state ('+JSON.stringify(r)+')');
    r=await overflow(page,'#pgCardio');
    check(r.ok,'empty cardio trend fits at 390px');
    await nav(page,'history',{kind:'exercises',ex:'Bench Press'});
    check(await page.evaluate(() => !document.querySelector('.ex-cardio') && !/cardio/i.test(document.querySelector('#view').textContent)),'exercise history with no cardio contains no cardio label');
    await page.close();

    page=await openApp(browser,{hist:[]});
    await nav(page,'history');
    check(await page.evaluate(() => !!document.querySelector('#view .empty')),'completely empty Progress still renders');
    await page.close();
  } finally {
    await browser.close(); server.close();
  }
  console.log(failed ? '\n'+failed+' check(s) FAILED' : '\nall cardio-progress checks passed');
  process.exit(failed?1:0);
}
main().catch(e=>{console.error(e);process.exit(1);});
