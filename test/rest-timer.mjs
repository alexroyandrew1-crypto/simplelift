// Rest timer panel, min:sec editor, and rest persistence across workouts (Puppeteer).
// Run: node test/rest-timer.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8784;

const PLAN = {
  id: 'p1', name: 'Push Pull Legs', created: 1, next: 0,
  days: [{id: 'd1', name: 'Push', rest: false, color: '#3dcf97', exercises: [
    {id: 'e1', name: 'Barbell Bench Press', sets: 4, repMin: 5, repMax: 8, weight: 185, rest: 150, note: ''},
    {id: 'e2', name: 'Shoulder Press', sets: 3, repMin: 8, repMax: 10, weight: 75, rest: 90, note: ''},
    {id: 'e3', name: 'Incline Dumbbell Press', sets: 3, repMin: 10, repMax: 12, weight: 50, rest: 90, note: ''}
  ]}]
};

let failed = 0;
function check(cond, msg) {
  if (!cond) { failed++; console.error('FAIL:', msg); }
  else console.log('ok:', msg);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

async function seed(page) {
  await page.evaluate(plan => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    Store.reset();
    Object.assign(Store.db, {version: 1, settings: {units: 'lb', unitsChosen: true, themeVer: 46}, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1});
    Store.save();
  }, PLAN);
}

async function startWorkout(page) {
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent) && document.querySelector('[data-act="start"]'));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Workout');
  await page.evaluate(() => { const later = document.querySelector('[data-act="bnLater"]'); if (later) later.click(); });
  await sleep(150);
}

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: chromePath(), headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-rest-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.reload({waitUntil: 'networkidle2'});
  await startWorkout(page);

  // --- parse / clamp ---
  const parsed = await page.evaluate(() => {
    const cases = [
      ['2', '30', 150],
      ['0', '45', 45],
      ['', '', 0],
      ['2', '90', 179], // seconds clamped to 59
      ['11', '00', 600], // minutes clamped to 10
      ['10', '30', 600], // total capped at 10:00
      ['-1', '0', null],
      ['1', 'abc', null]
    ];
    return cases.map(([m, s, want]) => {
      const p = parseRestTime(m, s);
      return {m, s, ok: p.ok, sec: p.sec, want, pass: want == null ? !p.ok : p.ok && p.sec === want};
    });
  });
  parsed.forEach(r => check(r.pass, `parseRestTime(${JSON.stringify(r.m)}, ${JSON.stringify(r.s)}) => ${r.ok ? r.sec : 'err'} (want ${r.want})`));

  // --- panel shows / hides ---
  await page.click('[data-act="setDone"][data-j="0"][data-k="0"]');
  await sleep(200);
  const shown = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    if (!el) return {ok: false};
    const r = el.getBoundingClientRect();
    const tabs = document.querySelector('nav#tabs').getBoundingClientRect();
    const drain = el.querySelector('.drain i');
    const cs = getComputedStyle(el);
    const header = getComputedStyle(document.querySelector('header'));
    const pk = document.querySelector('#modePicker'); const picker = pk ? getComputedStyle(pk) : {position: 'static'};
    const day = document.querySelector('main h2');
    const dayPos = day ? getComputedStyle(day).position + ' ' + getComputedStyle(day.parentElement).position : '';
    const edit = document.querySelector('.ex-card[data-ex="0"] [data-act="restEdit"]');
    const editCs = edit ? getComputedStyle(edit, '::before') : null;
    return {
      ok: true,
      vis: r.height > 80 && cs.position === 'fixed' && r.bottom <= tabs.top + 1,
      lab: (el.querySelector('.tlab') || {}).textContent,
      clock: (el.querySelector('#tl') || {}).textContent,
      skip: !!el.querySelector('[data-act="tskip"]'),
      plus: !!el.querySelector('[data-act="t15"]'),
      drain: !!(drain && drain.getBoundingClientRect().width > 10),
      resting: document.body.classList.contains('resting'),
      headerPad: parseFloat(header.paddingBottom),
      pickerPos: picker.position,
      dayPos,
      editBefore: editCs && editCs.content && editCs.content !== 'none' ? editCs.content : 'none'
    };
  });
  check(shown.ok && shown.vis && shown.resting, 'rest panel is pinned above the tab bar when a set is checked');
  check(shown.lab && /rest/i.test(shown.lab) && /^\d+:\d{2}$/.test(shown.clock || ''), 'panel shows REST label and mm:ss (' + shown.clock + ')');
  check(shown.skip && shown.plus && shown.drain, 'panel has +15s, Skip, and a draining bar');
  check(shown.headerPad <= 16, 'Workout header does not grow a spacer for the old pill (' + shown.headerPad + ')');
  check(shown.pickerPos !== 'sticky' && shown.pickerPos !== 'fixed' && !/sticky|fixed/.test(shown.dayPos || ''), 'check bar and Push header are not floating');
  check(shown.editBefore === 'none', 'Edit rest is a plain button with no countdown bar');

  await page.click('[data-act="tskip"]');
  await sleep(120);
  const hidden = await page.evaluate(() => ({timer: !!document.querySelector('#timer'), resting: document.body.classList.contains('resting')}));
  check(!hidden.timer && !hidden.resting, 'Skip hides the panel');

  // --- running timer length updates when this exercise's rest is saved ---
  await page.evaluate(() => {
    startTimer(150, 0);
    timer.end = Date.now() + 72 * 1000;
    timer.total = 150 * 1000;
    if (timer.h) { clearInterval(timer.h); timer.h = 0; }
    renderTimer();
  });
  await sleep(80);
  const beforeEdit = await page.evaluate(() => Math.ceil((timer.end - Date.now()) / 1000));
  await page.evaluate(() => saveExerciseRest(Store.db.active, Store.db.active.exercises[0], 180));
  const afterSame = await page.evaluate(() => Math.ceil((timer.end - Date.now()) / 1000));
  check(Math.abs(beforeEdit - 72) <= 2, 'timer was frozen near 1:12 (' + beforeEdit + ')');
  check(Math.abs(afterSame - 102) <= 3, 'editing this exercise extends remaining rest by the same delta (' + afterSame + ')');

  const otherBefore = await page.evaluate(() => Math.ceil((timer.end - Date.now()) / 1000));
  await page.evaluate(() => saveExerciseRest(Store.db.active, Store.db.active.exercises[1], 30));
  const otherAfter = await page.evaluate(() => Math.ceil((timer.end - Date.now()) / 1000));
  check(Math.abs(otherAfter - otherBefore) <= 2, 'editing a different exercise does not change the running timer');

  // --- last card can scroll fully above the panel ---
  const room = await page.evaluate(() => {
    const fin = document.querySelector('[data-act="finish"]');
    const panel = document.querySelector('#timer');
    if (!fin || !panel) return {ok: false};
    fin.scrollIntoView({block: 'end'});
    const f = fin.getBoundingClientRect(), t = panel.getBoundingClientRect();
    return {ok: true, above: f.bottom <= t.top + 2, finBottom: Math.round(f.bottom), panelTop: Math.round(t.top)};
  });
  check(room.ok && room.above, 'Finish can scroll fully above the rest panel (' + room.finBottom + ' vs ' + room.panelTop + ')');

  await page.click('[data-act="tskip"]');
  await sleep(80);

  // --- min:sec sheet ---
  await page.click('.ex-card[data-ex="0"] [data-act="restEdit"]');
  await page.waitForSelector('.sheet #restMin');
  const sheetUi = await page.evaluate(() => {
    const min = document.querySelector('#restMin'), sec = document.querySelector('#restSec');
    return {
      min: min && min.value, sec: sec && sec.value,
      minMode: min && min.getAttribute('inputmode'), secMode: sec && sec.getAttribute('inputmode'),
      minMax: min && min.getAttribute('max'), secMax: sec && sec.getAttribute('max'),
      title: (document.querySelector('#shT') || {}).textContent
    };
  });
  check(sheetUi.title === 'Edit rest' && sheetUi.min === '3' && sheetUi.sec === '00' && sheetUi.minMode === 'numeric' && sheetUi.secMode === 'numeric' && sheetUi.secMax === '59',
    'Edit rest sheet has minutes and seconds with numeric keyboards (got min=' + sheetUi.min + ' sec=' + sheetUi.sec + ')');
  // 3:00 because we just saved 180s on this exercise. Good — also set a distinctive 3:15.
  await page.evaluate(() => {
    const min = document.querySelector('#restMin'), sec = document.querySelector('#restSec');
    min.value = '3'; sec.value = '15';
  });
  await page.click('.sheet-acts .btn.acc');
  await sleep(200);
  const saved = await page.evaluate(() => {
    const a = Store.db.active, plan = Store.plan(a.planId).days[a.dayIndex].exercises[0];
    const meta = document.querySelector('.ex-card[data-ex="0"] .exmeta .mut');
    return {live: a.exercises[0].rest, plan: plan.rest, auto: plan.restAuto, meta: meta && meta.textContent};
  });
  check(saved.live === 195 && saved.plan === 195 && saved.auto == null && /3:15/.test(saved.meta || ''),
    'saved 3:15 on the session, the plan exercise, and the card meta');

  // Alternate of the same slot shares the plan-exercise rest (no per-variant override).
  const alt = await page.evaluate(() => {
    const a = Store.db.active, e = a.exercises[0];
    e.alt = 'Seated bench press';
    saveExerciseRest(a, e, 195);
    const plan = Store.plan(a.planId).days[a.dayIndex].exercises[0];
    const extra = Object.keys(Store.db.settings || {}).filter(k => /rest/i.test(k));
    return {planName: plan.name, planRest: plan.rest, sessionName: e.name, alt: e.alt, sessionRest: e.rest, extra};
  });
  check(alt.planName === 'Barbell Bench Press' && alt.planRest === 195 && alt.sessionName === 'Barbell Bench Press' && alt.sessionRest === 195 && alt.extra.length === 0,
    'alternate uses the plan-exercise rest; no per-variant rest map');

  // --- next workout picks up the saved rest ---
  await page.evaluate(() => { if (typeof finishWorkout === 'function') finishWorkout(); });
  await sleep(250);
  await page.evaluate(() => { if (typeof tab === 'function') tab('home'); });
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent));
  await startWorkout(page);
  const next = await page.evaluate(() => {
    const a = Store.db.active, plan = Store.plan(a.planId).days[a.dayIndex].exercises[0];
    const meta = document.querySelector('.ex-card[data-ex="0"] .exmeta .mut');
    return {live: a.exercises[0].rest, plan: plan.rest, meta: meta && meta.textContent};
  });
  check(next.live === 195 && next.plan === 195 && /3:15/.test(next.meta || ''),
    'the next workout of the same plan day uses the saved rest (' + next.meta + ')');

  // Hide on natural end
  await page.evaluate(() => {
    startTimer(150, 0);
    timer.end = Date.now() - 10;
    renderTimer();
  });
  await sleep(80);
  const ended = await page.evaluate(() => ({timer: !!document.querySelector('#timer'), resting: document.body.classList.contains('resting')}));
  check(!ended.timer && !ended.resting, 'panel disappears when rest is over');

  // --- supersets ---
  await page.evaluate(() => {
    startTimer(150, 0);
    startTimer(120, 0);
    const r0 = timer.rows.find(r => r.ex === 0);
    r0.end = Date.now() + 120 * 1000; r0.total = 120 * 1000;
    if (timer.h) { clearInterval(timer.h); timer.h = 0; }
    renderTimer();
  });
  const sameOne = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    return {ui: el && el.dataset.ui, n: (timer.rows || []).length, title: !!(el && el.querySelector('.ss-title')), lab: (el.querySelector('.tlab') || {}).textContent, left: Math.ceil((timer.rows[0].end - Date.now()) / 1000)};
  });
  check(sameOne.n === 1 && sameOne.ui === 'panel' && !sameOne.title && /rest/i.test(sameOne.lab || '') && Math.abs(sameOne.left - 120) <= 2,
    'checking a set on the same exercise restarts that row and stays a single panel');

  await page.evaluate(() => {
    startTimer(90, 1);
    const now = Date.now();
    const r0 = timer.rows.find(r => r.ex === 0);
    const r1 = timer.rows.find(r => r.ex === 1);
    r0.end = now + 72 * 1000; r0.total = 150 * 1000;
    r1.end = now + 48 * 1000; r1.total = 90 * 1000;
    if (timer.h) { clearInterval(timer.h); timer.h = 0; }
    saveRest();
    renderTimer();
  });
  const two = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    const rows = [...el.querySelectorAll('.ss-row')].map(r => ({
      name: (r.querySelector('.ss-name') || {}).textContent,
      time: (r.querySelector('.ss-time') || {}).textContent,
      plus: !!r.querySelector('[data-act="t15"]'),
      skip: !!r.querySelector('[data-act="tskip"]'),
      drain: !!(r.querySelector('.ss-bar i') && r.querySelector('.ss-bar i').getBoundingClientRect().width > 4)
    }));
    const a = Store.db.active;
    return {
      ui: el && el.dataset.ui,
      title: (el.querySelector('.ss-title') || {}).textContent,
      rows, n: timer.rows.length,
      restEx: a.restEx, rests: (a.rests || []).map(r => r.ex).slice().sort((x, y) => x - y),
      primaryIsShoulder: Math.abs(a.restEnd - timer.rows.find(r => r.ex === 1).end) < 2
    };
  });
  check(two.ui === 'superset' && two.n === 2 && /superset activated/i.test(two.title || ''), 'two timers show the compact SUPERSET ACTIVATED panel');
  check(two.rows.length === 2 && /bench/i.test(two.rows[0].name) && /shoulder/i.test(two.rows[1].name), 'rows are keyed by exercise and show names in workout order');
  check(two.rows.every(r => /^\d+:\d{2}$/.test(r.time || '') && r.plus && r.skip && r.drain), 'each running row has mm:ss, a drain bar, +15s, and Skip');
  check(two.restEx === 1 && two.rests.join(',') === '0,1' && two.primaryIsShoulder, 'primary rest/restTotal is the most recently started active timer');

  await page.evaluate(() => {
    startTimer(150, 0);
    const r0 = timer.rows.find(r => r.ex === 0);
    r0.end = Date.now() + 99 * 1000; r0.total = 150 * 1000;
    if (timer.h) { clearInterval(timer.h); timer.h = 0; }
    renderTimer();
  });
  const restarted = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    const r0 = timer.rows.find(r => r.ex === 0);
    return {ui: el.dataset.ui, n: timer.rows.length, left: Math.ceil((r0.end - Date.now()) / 1000)};
  });
  check(restarted.n === 2 && restarted.ui === 'superset' && Math.abs(restarted.left - 99) <= 2, 'a same-exercise restart in a superset only resets that row');

  const beforeRow = await page.evaluate(() => ({
    b: Math.ceil((timer.rows.find(r => r.ex === 0).end - Date.now()) / 1000),
    s: Math.ceil((timer.rows.find(r => r.ex === 1).end - Date.now()) / 1000)
  }));
  await page.evaluate(() => saveExerciseRest(Store.db.active, Store.db.active.exercises[0], 210));
  const afterRow = await page.evaluate(() => ({
    b: Math.ceil((timer.rows.find(r => r.ex === 0).end - Date.now()) / 1000),
    s: Math.ceil((timer.rows.find(r => r.ex === 1).end - Date.now()) / 1000)
  }));
  check(Math.abs(afterRow.b - (beforeRow.b + 60)) <= 3, 'editing rest on a running exercise adjusts only that row (' + afterRow.b + ')');
  check(Math.abs(afterRow.s - beforeRow.s) <= 2, 'the other running row is unchanged by that edit');

  await page.reload({waitUntil: 'networkidle2'});
  await page.waitForFunction(() => document.querySelector('#timer') && document.querySelector('#timer').dataset.ui === 'superset');
  const reloaded = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    if (timer && timer.h) { clearInterval(timer.h); timer.h = 0; }
    return {ui: el && el.dataset.ui, n: (timer && timer.rows || []).filter(r => !r.done).length, title: (el.querySelector('.ss-title') || {}).textContent};
  });
  check(reloaded.ui === 'superset' && reloaded.n === 2 && /superset/i.test(reloaded.title || ''), 'both running timers resume after a reload');

  await page.evaluate(() => {
    if (timer.h) { clearInterval(timer.h); timer.h = 0; }
    const r1 = timer.rows.find(r => r.ex === 1);
    r1.end = Date.now() - 10;
    renderTimer();
  });
  await sleep(80);
  const oneDone = await page.evaluate(() => {
    const el = document.querySelector('#timer');
    const rows = [...el.querySelectorAll('.ss-row')].map(r => ({
      ex: r.dataset.ex, done: r.classList.contains('is-done'),
      time: (r.querySelector('.ss-time') || {}).textContent,
      acts: !!r.querySelector('.ss-acts')
    }));
    return {ui: el && el.dataset.ui, title: (el.querySelector('.ss-title') || {}).textContent, rows, resting: document.body.classList.contains('resting')};
  });
  check(oneDone.ui === 'superset' && /superset/i.test(oneDone.title || '') && oneDone.resting, 'title stays after one timer finishes');
  const doneRow = oneDone.rows.find(r => r.ex === '1'), liveRow = oneDone.rows.find(r => r.ex === '0');
  check(doneRow && doneRow.done && /done/i.test(doneRow.time || '') && !doneRow.acts, 'the finished row shows Done and no actions');
  check(liveRow && !liveRow.done && /^\d+:\d{2}$/.test(liveRow.time || ''), 'the other row keeps counting down');

  await page.evaluate(() => {
    const r0 = timer.rows.find(r => r.ex === 0 && !r.done);
    r0.end = Date.now() - 10;
    renderTimer();
  });
  await sleep(80);
  const last = await page.evaluate(() => ({timer: !!document.querySelector('#timer'), resting: document.body.classList.contains('resting'), t: !!timer}));
  check(!last.timer && !last.resting && !last.t, 'panel and title hide when the last timer finishes');

  await browser.close();
  server.close();
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('all rest-timer checks passed');
}

main().catch(e => { console.error(e); process.exit(1); });
