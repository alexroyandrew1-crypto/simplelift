// Check-off modes: picker, each layout, rest, and the sets that land in history.
// Screenshots go to ARTIFACTS_DIR/check-mode (or the system temp directory).
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {execFileSync} from 'child_process';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SHOTS = artifactDir('check-mode');
const CHROME = chromePath();
const BEFORE = process.env.CHECK_MODE_BEFORE || path.join(os.tmpdir(), 'simplelift-check-mode-before');

const PLAN = {
  id:'p1', name:'Test Plan', created:1, next:0,
  days:[{id:'d1', name:'Push', rest:false, color:'#4ade80', exercises:[
    {id:'e1', name:'Bench Press', sets:3, repMin:8, repMax:10, weight:135, rest:90, note:''},
    {id:'e2', name:'Row', sets:2, repMin:10, repMax:12, weight:95, rest:60, note:''}
  ]}]
};

let failed = 0;
function check(cond, msg) {
  if (!cond) { failed++; console.error('FAIL:', msg); }
  else console.log('ok:', msg);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Settings re-renders when the startup sync finishes, which detaches a button Puppeteer already found.
// Re-query the control and click the current node. Retry only if that node was replaced mid-click.
async function clickStable(page, sel) {
  const deadline = Date.now() + 8000;
  let last;
  while (Date.now() < deadline) {
    try {
      await page.waitForSelector(sel, { visible: true, timeout: 2000 });
      await page.waitForFunction(s => {
        const el = document.querySelector(s);
        return !!(el && el.isConnected);
      }, { timeout: 2000 }, sel);
      const handle = await page.$(sel);
      if (!handle) { await sleep(80); continue; }
      const connected = await handle.evaluate(el => el.isConnected);
      if (!connected) { await sleep(80); continue; }
      await handle.click();
      return;
    } catch (e) {
      last = e;
      if (!/detached|not clickable|Execution context was destroyed|Node is/i.test(String(e && e.message || e))) throw e;
    }
    await sleep(80);
  }
  throw last || new Error('could not click ' + sel);
}
// The check-mode picker moved to Settings > Workout. Pick a mode there with real clicks, then go back to where we were.
async function pickMode(page, v) {
  await page.evaluate(() => { window.__cmBack = {route: JSON.parse(JSON.stringify(route)), stack: stack.slice()}; go('settings', {sec: 'workout'}); });
  await page.waitForSelector('#checkModeCard #modePicker');
  await clickStable(page, '#modePicker button[data-v="' + v + '"]');
  await sleep(120);
  await page.evaluate(() => { const s = window.__cmBack; stack = s.stack; route = s.route; render(); });
  await sleep(250);
}

function serve(root, port) {
  const server = http.createServer((req, res) => {
    let u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') u = '/index.html';
    const file = path.join(root, u);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(file);
    const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
    res.writeHead(200, {'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store'});
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r(server)));
}

async function openApp(browser, port, lang) {
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2});
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.goto('http://127.0.0.1:' + port + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate((plan, lang) => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', lang);
    localStorage.setItem('simplelift_lang_toast', lang);
    localStorage.setItem('simplelift_bgalert_asked', '1'); // v42: keep the one-time rest-alert banner out of these layouts
    const db = {version:1, settings:{units:'lb', unitsChosen:true}, plans:[plan], activePlanId:plan.id, history:[], active:null, updatedAt:1};
    if (window.Store) { Store.reset(); Object.assign(Store.db, db); Store.db.active = null; Store.save(); }
    else localStorage.setItem('simplelift_v1', JSON.stringify(db));
  }, PLAN, lang);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#title') && document.body.innerText.length > 20);
  await sleep(400);
  return page;
}

async function shot(page, name) {
  await page.screenshot({path: path.join(SHOTS, name), fullPage: false});
  console.log('shot', name);
}

async function main() {
  fs.mkdirSync(SHOTS, {recursive: true});
  if (!fs.existsSync(path.join(BEFORE, 'index.html'))) {
    execFileSync('git', ['worktree', 'add', '--detach', BEFORE, 'origin/main'], {cwd: ROOT, stdio: 'inherit'});
  }
  const beforeSrv = await serve(BEFORE, 8771);
  const afterSrv = await serve(ROOT, 8772);
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-cm-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });

  const before = await openApp(browser, 8771, 'en');
  await before.waitForSelector('[data-act="start"]');
  console.log('before build mode picker:', !!(await before.$('#modePicker')));
  await shot(before, 'before-start.png');
  await clickStable(before, '[data-act="start"]');
  await before.waitForSelector('[data-act="setDone"]');
  await shot(before, 'before-session.png');
  await before.close();

  const page = await openApp(browser, 8772, 'en');
  check(!(await page.$('#modePicker')), 'Today no longer shows the check-mode picker');
  await page.evaluate(() => go('settings', {sec: 'workout'}));
  await page.waitForSelector('#modePicker');
  const labels = await page.$$eval('#modePicker button', bs => bs.map(b => b.textContent.trim()));
  check(labels.join('|') === 'Check each set|Check each exercise|No checks', 'three modes in Settings > Workout: ' + labels.join('|'));
  check(await page.$eval('#modePicker button[data-v="set"]', b => b.getAttribute('aria-pressed')) === 'true', 'each set is the default');
  await shot(page, 'after-start.png');

  await clickStable(page, '#modePicker button[data-v="exercise"]');
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.evaluate(() => go('settings', {sec: 'workout'}));
  await page.waitForSelector('#modePicker');
  check(await page.$eval('#modePicker button[data-v="exercise"]', b => b.getAttribute('aria-pressed')) === 'true', 'last choice is remembered');
  await clickStable(page, '#modePicker button[data-v="set"]');
  await page.evaluate(() => go('home'));
  await page.waitForSelector('[data-act="start"]');

  await clickStable(page, '[data-act="start"]');
  await page.waitForSelector('[data-act="setDone"]');
  check(!(await page.$('#modePicker')), 'the workout screen no longer shows the check-mode picker');
  const setCount = await page.$$eval('[data-act="setDone"]', ns => ns.length);
  check(setCount === 5 && !(await page.$('[data-act="exDone"]')), 'set mode keeps a check on every row');
  await shot(page, 'mode-set.png');
  await clickStable(page, '[data-act="setDone"][data-j="0"][data-k="0"]');
  await sleep(200);
  const afterOne = await page.evaluate(() => {
    const a = Store.db.active;
    const timer = !!document.querySelector('#timer');
    return { done: a.exercises[0].sets.map(s => s.done), timer, mode: a.checkMode };
  });
  check(afterOne.done[0] === true && afterOne.done[1] === false && afterOne.timer, 'checking one set starts rest and leaves the others open');

  await pickMode(page, 'exercise');
  await page.waitForSelector('[data-act="exDone"]');
  const laid = await page.evaluate(() => {
    const card = document.querySelector('.ex-card');
    const title = card.querySelector('h3').getBoundingClientRect();
    const btn = card.querySelector('[data-act="exDone"]').getBoundingClientRect();
    const stepper = !!card.querySelector('[data-bind="set.0.0.w"]');
    const rowChecks = card.querySelectorAll('[data-act="setDone"]').length;
    return { btnRight: btn.left > title.right - 8, stepper, rowChecks, big: btn.width >= 52 };
  });
  check(laid.stepper && laid.rowChecks === 0 && laid.big && laid.btnRight, 'exercise mode: large check by the header, steppers stay, row checks hidden');
  await shot(page, 'mode-exercise.png');
  const leftover = await page.$('[data-act="tskip"]');
  if (leftover) { await clickStable(page, '[data-act="tskip"]'); await sleep(80); }
  await page.evaluate(() => {
    const w = document.querySelector('[data-bind="set.1.0.w"]');
    w.value = '105';
    w.dispatchEvent(new Event('input', {bubbles: true}));
  });
  await clickStable(page, '[data-act="exDone"][data-j="1"]');
  await sleep(250);
  const ex = await page.evaluate(() => {
    const e = Store.db.active.exercises[1];
    return { sets: e.sets.map(s => ({w: s.w, r: s.r, done: s.done})), timer: !!document.querySelector('#timer') };
  });
  check(ex.sets.every(s => s.done && s.w === 105 && s.r === 10) && !ex.timer, 'exercise check logs every set with the weight and reps shown and does not start rest');
  const exRest = await page.$$eval('[data-act="restGo"]', ns => ns.length);
  check(exRest === 2, 'exercise mode offers Start rest on each exercise');
  await clickStable(page, '[data-act="restGo"][data-j="0"]');
  await sleep(150);
  check(!!(await page.$('#timer')), 'exercise-mode Start rest starts the timer');
  await clickStable(page, '[data-act="tskip"]');
  await sleep(80);
  const saved = await page.evaluate(() => {
    const a = Store.db.active;
    saveExerciseRest(a, a.exercises[0], 45);
    const plan = Store.plan(a.planId).days[a.dayIndex].exercises[0];
    return { live: a.exercises[0].rest, plan: plan.rest, auto: plan.restAuto, id: plan.id === a.exercises[0].id };
  });
  check(saved.live === 45 && saved.plan === 45 && saved.auto == null, 'edited rest is stored on the plan and the live session');

  await pickMode(page, 'none');
  await sleep(100);
  const noneUi = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ex-card .settools')];
    const laid = rows.map(row => {
      const add = row.querySelector('[data-act="setAdd"]').getBoundingClientRect();
      const rest = row.querySelector('[data-act="restGo"]').getBoundingClientRect();
      const card = row.closest('.ex-card').getBoundingClientRect();
      return {
        sameRow: Math.abs(add.top - rest.top) < 8,
        end: document.documentElement.dir === 'rtl' ? rest.left < add.left : rest.left > add.left,
        flush: document.documentElement.dir === 'rtl' ? rest.left - card.left < 24 : card.right - rest.right < 24
      };
    });
    return {
      checks: document.querySelectorAll('[data-act="setDone"], [data-act="exDone"]').length,
      rest: document.querySelectorAll('[data-act="restGo"]').length,
      laid
    };
  });
  check(noneUi.checks === 0 && noneUi.rest === 2, 'no-checks hides every check and offers a manual rest');
  check(noneUi.laid.length === 2 && noneUi.laid.every(r => r.sameRow && r.end && r.flush), 'Start rest shares the + Set row and sits at the end');
  const skip = await page.$('[data-act="tskip"]');
  if (skip) await clickStable(page, '[data-act="tskip"]');
  await sleep(100);
  check(!(await page.$('#timer')), 'no-checks does not keep an automatic rest running after skip');
  await shot(page, 'mode-none.png');
  await clickStable(page, '[data-act="restGo"][data-j="0"]');
  await sleep(150);
  check(!!(await page.$('#timer')), 'manual rest starts the timer');
  // The rest panel sits above the tab bar; scroll Finish out from behind it before leaving.
  await page.evaluate(() => { const f = document.querySelector('[data-act="finish"]'); if (f) f.scrollIntoView({block: 'center'}); });
  await sleep(80);
  await clickStable(page, '[data-act="finish"]');
  await page.waitForFunction(() => document.querySelector('#title') && ['Progress','Workout summary'].includes(document.querySelector('#title').textContent));
  const hist = await page.evaluate(() => {
    const w = Store.db.history[0];
    return { n: w.exercises.reduce((s, e) => s + e.sets.length, 0), bench: w.exercises[0].sets.map(s => s.w), row: w.exercises[1].sets.map(s => s.w) };
  });
  check(hist.n === 5 && hist.row.every(w => w === 105), 'history keeps every set, including the edited exercise: ' + JSON.stringify(hist));
  await page.evaluate(() => { const d = document.querySelector('[data-act="cnDone"]'); if (d) d.click(); }); // Coach notes: Done leaves the summary for Progress
  await new Promise(r => setTimeout(r, 200));
  const landing = await page.evaluate(() => ({
    bars: document.querySelectorAll('.bars').length,
    stats: document.querySelectorAll('.stat-card').length,
    workouts: document.body.innerText.includes('Tracked workouts'),
    exercises: document.body.innerText.includes('Tracked exercises')
  }));
  check(landing.bars === 0 && landing.stats === 0 && landing.workouts && landing.exercises, 'history landing is tracked workouts and exercises, without the week chart');
  const marks = await page.evaluate(() => {
    Store.db.history = [
      {id:'h0', date:1, planId:'p1', planName:'Test Plan', dayName:'Push', units:'lb', minutes:20, exercises:[{name:'Bench Press', sets:[{w:95, r:8}]}]},
      {id:'h1', date:2, planId:'p1', planName:'Test Plan', dayName:'Push', units:'lb', minutes:20, exercises:[{name:'Bench Press', sets:[{w:135, r:8}]}]}
    ];
    return exSeries('Bench Press').map(r => r.mark);
  });
  check(marks[0] === 'baseline' && marks[1] === 'best', 'first log is a baseline and a later heavier set is a best: ' + marks.join(','));

  // v46: the check-mode row and Finish bar stay in the page flow and scroll away (they used to stick).
  {
    const long = await openApp(browser, 8772, 'en');
    await long.waitForSelector('[data-act="start"]');
    await clickStable(long, '[data-act="start"]');
    await long.waitForSelector('[data-act="setDone"]');
    await long.evaluate(() => {
      const a = Store.db.active;
      const mk = (id, name) => ({id, name, sets:[{w:185,r:8,done:false},{w:185,r:8,done:false},{w:185,r:8,done:false}], repMin:8, repMax:10, rest:90, note:''});
      a.exercises.push(mk('e3','Overhead Press'), mk('e4','Incline Dumbbell Press'), mk('e5','Barbell Hip Thrust'), mk('e6','Triceps Pushdown'));
      render();
    });
    await long.waitForSelector('.ex-card[data-ex="4"]');
    const flow = await long.evaluate(() => {
      const foot = document.querySelector('.sessfoot');
      const last = [...document.querySelectorAll('.ex-card')].at(-1);
      const fs = getComputedStyle(foot);
      const hip = [...document.querySelectorAll('.ex-card')].find(c => /Hip Thrust/i.test(c.textContent));
      const y = hip ? scrollY + hip.getBoundingClientRect().top - 160 : 900;
      scrollTo(0, Math.max(500, y));
      const hdr = document.querySelector('header').getBoundingClientRect();
      return {
        footPos: fs.position,
        footTop: foot.getBoundingClientRect().top, footBottom: foot.getBoundingClientRect().bottom,
        lastTop: last.getBoundingClientRect().top, hdrBottom: hdr.bottom, vh: innerHeight,
        afterLast: foot.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_PRECEDING
      };
    });
    check(!(await long.$('#modePicker')), 'the long workout has no check-mode row');
    check(flow.footPos !== 'sticky' && flow.footPos !== 'fixed', 'Finish bar is not sticky or fixed (' + flow.footPos + ')');
    check(flow.footTop > flow.vh - 2, 'after scrolling mid-workout, Finish is not floating at the bottom of the screen (top ' + flow.footTop.toFixed(0) + ', vh ' + flow.vh + ')');
    check(!!flow.afterLast, 'Finish sits in the document after the last exercise');
    await long.evaluate(() => document.querySelector('.sessfoot').scrollIntoView({block:'end'}));
    await sleep(200);
    const end = await long.evaluate(() => {
      const foot = document.querySelector('.sessfoot').getBoundingClientRect();
      const last = [...document.querySelectorAll('.ex-card')].at(-1).getBoundingClientRect();
      const tabs = document.querySelector('#tabs').getBoundingClientRect();
      return {gap: foot.top - last.bottom, footBottom: foot.bottom, tabsTop: tabs.top, overlap: foot.top < last.bottom - 1};
    });
    check(!end.overlap && end.gap >= 0, 'at the end of the workout, Finish sits below the last exercise, not over it (gap ' + end.gap.toFixed(0) + ')');
    await long.evaluate(() => { Store.db.active = null; Store.save(); });
    await long.close();
  }

  const rtl = await openApp(browser, 8772, 'ar');
  await rtl.waitForFunction(() => document.documentElement.dir === 'rtl');
  await rtl.waitForSelector('[data-act="start"]');
  await shot(rtl, 'rtl-start.png');
  const rtlOrder = await rtl.evaluate(() => document.querySelector('.daycard') ? document.documentElement.dir : null);
  check(rtlOrder === 'rtl', 'arabic start screen is RTL');
  await rtl.evaluate(() => go('settings', {sec: 'workout'}));
  await rtl.waitForSelector('#modePicker');
  await shot(rtl, 'rtl-settings-workout.png');
  check(await rtl.evaluate(() => document.documentElement.dir === 'rtl' && !!document.querySelector('#modePicker')), 'arabic Settings > Workout shows the check-mode picker, RTL');

  await browser.close();
  beforeSrv.close();
  afterSrv.close();
  if (failed) process.exit(1);
  console.log('check-mode: all checks passed');
}

main().catch(e => { console.error(e); process.exit(1); });
