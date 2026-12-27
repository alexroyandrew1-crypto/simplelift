// v45: the Progress tab (was History) and keep-screen-awake (Puppeteer + file checks).
// Progress: summary (goal from the plan, day streak and best), Pinned sets near the top, personal records with est. 1RM and NEW,
// the 8-week trend chart with its three toggles, the full history list (filters, month headings, PR lines, detail/delete, show more),
// kg conversion, a big log, and every language. Keep awake: Wake Lock on during a workout, released on finish, Settings switch,
// re-acquired when the page returns, and the Android plugin path.
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/progress.mjs   (screenshots go to ARTIFACTS_DIR/progress)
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
const ART = artifactDir('progress');
const PORT = 8781;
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

// every new string exists in all 15 translations, and the tab is renamed in each
const en = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
const keys = [...en.matchAll(/^"((?:pg\.|set\.keepAwake)[^"]*)":/gm)].map(m => m[1]);
check(keys.length >= 38 && /^"tab\.history": "Progress"/m.test(en), 'English has the Progress strings (' + keys.length + ') and the tab is named Progress');
for (const f of fs.readdirSync(ROOT).filter(f => /^lang-\w+\.js$/.test(f))) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const miss = keys.filter(k => !s.includes('"' + k + '":'));
  const tab = (s.match(/^"tab\.history": "([^"]*)"/m) || [])[1];
  check(!miss.length && tab && tab !== 'History', f + ': all Progress strings translated, tab "' + tab + '"' + (miss.length ? ' missing ' + miss.join(',') : ''));
}

// Weekly log relative to now: this week and the 5 before it (a 6-week streak), a gap, then 9 weeks in a row (best 9).
const DAY = 864e5, WEEK = 7 * DAY, NOW = Date.now();
function workout(id, date, k, extra = {}) {
  const bench = 135 + (20 - k) * 2.5, squat = 185 + (20 - k) * 5;
  return Object.assign({id, date, planId: 'p1', planName: 'PPL', dayName: k % 2 ? 'Pull' : 'Push', units: 'lb', minutes: 40 + (k % 5) * 5,
    exercises: [{name: 'Bench Press', sets: [{w: bench, r: 5}, {w: bench, r: 5}]}, {name: 'Squat', sets: [{w: squat, r: 5}]}, {name: 'Plank', sets: [{w: 0, r: 60}]}]}, extra);
}
function sampleLog() {
  const h = [];
  for (let k = 0; k < 6; k++) h.push(workout('a' + k, NOW - k * WEEK - 60e3, k));
  for (let k = 8; k < 17; k++) h.push(workout('b' + k, NOW - k * WEEK - 60e3, k));
  return h;
}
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

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-prog-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await openApp(browser, {hist: sampleLog(), settings: {pins: ['Bench Press', 'Squat']}});
    await page.click('#tabs button[data-tab="history"]');
    await page.waitForSelector('#pgSummary');
    let st = await page.evaluate(() => ({title: document.querySelector('#title').textContent, tab: document.querySelector('#tabs button[data-tab="history"] span').textContent,
      order: [...document.querySelectorAll('#view > *')].map(e => e.id || e.className.split(' ')[0]).filter(x => /^(pgSummary|pinCard|pgRecords|pgTrends|pgCardio|sec|seg)$/.test(x))}));
    check(st.title === 'Progress' && st.tab === 'Progress', 'the tab and its header say Progress');
    check(st.order.join('>') === 'pgSummary>sec>pgRecords>sec>pgTrends>sec>seg', 'order: summary, records, trends, history (' + st.order.join('>') + ')');
    st = await page.evaluate(() => ({tabs: [...document.querySelectorAll('.seg [data-act="trackKind"]')].map(b => b.textContent.trim()), sel: (document.querySelector('.seg [data-act="trackKind"][aria-selected="true"]') || {}).dataset?.v, exPicker: !!document.querySelector('[data-act="openExPicker"]'), dayPicker: !!document.querySelector('[data-act="openDayPicker"]')}));
    check(st.tabs.join('|') === 'Tracked exercises|Tracked workouts', 'History tabs: Tracked exercises first (left), Tracked workouts second (' + st.tabs.join('|') + ')');
    check(st.sel === 'exercises' && st.exPicker && !st.dayPicker, 'Progress opens on Tracked exercises by default (' + st.sel + ')');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="trackKind"][data-v="workouts"]');
    st = await page.evaluate(() => { const S = pgStats(); return {streak: S.streak, best: S.best, goal: S.goal, n: S.n, recs: S.recs.length, bench: S.recs.find(r => r.name === 'Bench Press'), plank: S.recs.some(r => r.name === 'Plank')}; });
    check(Number.isInteger(st.streak) && Number.isInteger(st.best) && st.best >= st.streak, 'day streak and best are integers, and best is at least the current streak (' + st.streak + '/' + st.best + ')');
    check(st.goal === 3 && st.n === 1, 'the weekly goal is the plan\'s training days (3, the rest day is not counted); 1 workout this week');
    check(st.recs === 2 && !st.plank && st.bench.w === 185 && st.bench.sessions === 15, 'records: best set per weighted exercise (bodyweight Plank has none): bench 185 over 15 sessions');
    st = await page.evaluate(() => { const S = pgStats(); return {streak: S.streak, kick: document.querySelector('.pgkick').textContent.trim(), head: document.querySelector('.pghead').textContent, vals: [...document.querySelectorAll('#pgSummary .pgst .pgv')].map(e => e.textContent.replace(/\s+/g, ' ')),
      dots: document.querySelectorAll('.pgd').length, onDots: document.querySelectorAll('.pgd.on').length, today: document.querySelectorAll('.pgd.today').length, bar: document.querySelector('.pgbar').getAttribute('aria-valuenow')}; });
    const streakKick = st.streak ? (st.streak + '-day streak') : 'Log a workout to start a streak';
    check(st.kick.includes(streakKick) && /1 of 3 workouts/.test(st.head) && st.vals[0] === '1 / 3' && st.vals[1].startsWith(String(st.streak)) && /day/.test(st.vals[1]) && st.dots === 7 && st.onDots === 1 && st.today === 1 && st.bar === '33', 'summary card: day streak, headline, goal bar and the week dots (' + st.kick + ' | ' + st.head + ' | ' + st.vals.join(' ; ') + ')');
    check(await page.evaluate(() => !document.querySelector('#pinCard') && !/Pinned sets/.test(document.querySelector('#view').textContent)), 'Pinned sets is no longer shown on Progress (saved pins stay in settings)');
    st = await page.evaluate(() => ({first: document.querySelector('#pgRecords .pgrec').textContent.replace(/\s+/g, ' '), all2: document.querySelector('#pgRecords').textContent.replace(/\s+/g, ' '), new: document.querySelectorAll('#pgRecords .pgpill').length, all: !!document.querySelector('#pgRecords [data-act="recAll"]')}));
    check(/Squat NEW/.test(st.first) && /285 × 5/.test(st.first) && /est\. 1RM 333/.test(st.first) && /Bench Press NEW/.test(st.all2) && st.new === 2 && !st.all, 'records show the best set, est. 1RM (285×5 → 333) and NEW for fresh PRs; no "See all" with 2 records (' + st.first + ')');
    // trend chart + toggles
    st = await page.evaluate(() => ({bars: document.querySelectorAll('#pgTrends .pgwk > div').length, cur: document.querySelectorAll('#pgTrends .pgwk .cur').length, big: document.querySelector('.pgbig').textContent.replace(/\s+/g, ' '), sub: document.querySelector('#pgTrends .mut').textContent}));
    check(st.bars === 8 && st.cur === 1 && /lb \/ week avg/.test(st.big) && /Last 8 weeks/.test(st.sub), '8-week chart with the current week marked (' + st.big + ' | ' + st.sub + ')');
    await page.evaluate(s => document.querySelector(s).click(), '#pgTrends [data-v="w"]');
    st = await page.evaluate(() => ({big: document.querySelector('.pgbig').textContent.replace(/\s+/g, ' '), on: document.querySelector('#pgTrends [aria-pressed="true"]').dataset.v, vals: [...document.querySelectorAll('#pgTrends .pgwk span')].map(s => s.textContent).join(',')}));
    check(st.on === 'w' && /workouts \/ week/.test(st.big) && st.vals === ',,1,1,1,1,1,1', 'Workouts toggle (' + st.big + ' | ' + st.vals + ')');
    await page.evaluate(s => document.querySelector(s).click(), '#pgTrends [data-v="m"]');
    st = await page.evaluate(() => document.querySelector('.pgbig').textContent.replace(/\s+/g, ' '));
    check(/min \/ workout/.test(st), 'Avg time toggle (' + st + ')');
    await page.evaluate(s => document.querySelector(s).click(), '#pgTrends [data-v="v"]');
    st = await page.evaluate(() => {
      const tabs=[...document.querySelectorAll('#pgTrends [data-act="pgTrend"]')].map(b=>b.textContent.trim());
      document.querySelector('#pgTrends [data-act="pgTrend"][data-v="c"]').click();
      return {tabs,empty:document.querySelector('#pgTrends #pgCardio')?.textContent,
        separate:[...document.querySelectorAll('#view h2')].some(h=>h.textContent==='Cardio trend') || !!document.querySelector('.cd-trend'),
        overflow:document.documentElement.scrollWidth>innerWidth};
    });
    check(st.tabs.join('|')==='Volume|Workouts|Avg time|Cardio' && st.empty==='Log cardio to see your cardio trend here.' && !st.separate && !st.overflow,'Cardio is the fourth Trends tab, with an empty state and no separate section ('+JSON.stringify(st)+')');
    st = await page.evaluate(() => {
      const c={id:'progress-cardio',date:Date.now(),kind:'cardio',minutes:15,cardio:{sec:900,type:'run',notes:''},exercises:[]};
      db().history.push(c);render();
      const out={mins:document.querySelector('#pgTrends #cdTotalMin')?.textContent,bars:document.querySelectorAll('#pgTrends #pgCardio .pgwk > div').length,
        charts:document.querySelectorAll('#view .pgwk').length,overflow:document.documentElement.scrollWidth>innerWidth};
      db().history=db().history.filter(h=>h!==c);render();
      document.querySelector('#pgTrends [data-act="pgTrend"][data-v="v"]').click();
      return out;
    });
    check(st.mins==='15' && st.bars===8 && st.charts===1 && !st.overflow,'Cardio tab in Trends shows logged cardio at 390px ('+JSON.stringify(st)+')');
    // history list
    st = await page.evaluate(() => ({rows: document.querySelectorAll('.hrow').length, months: document.querySelectorAll('.pgmonth').length, pr: document.querySelectorAll('.pgprl').length, firstPr: (document.querySelector('.pgprl') || {}).textContent, hasPicker: !!document.querySelector('[data-act="openDayPicker"]'), inlineChips: document.querySelectorAll('#view [data-act="trackDay"]').length}));
    check(st.rows === 15 && st.months >= 3 && st.pr >= 1, 'history lists every workout (' + st.rows + ') with month headings (' + st.months + ') and PR lines (' + st.pr + ')');
    check(/New PR: Bench Press 185×5, Squat 285×5/.test(st.firstPr || '') && st.hasPicker && st.inlineChips === 0, 'the newest workout shows its PRs; compact workout picker button replaces inline day chips (' + st.firstPr + ')');
    await page.screenshot({path: path.join(ART, 'progress-top.png')});
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="openDayPicker"]');
    await page.waitForSelector('[data-act="trackDay"][data-name="Pull"]');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="trackDay"][data-name="Pull"]');
    await page.evaluate(s => document.querySelector(s).click(), '.sheet [data-sv="0"]');
    st = await page.evaluate(() => [...document.querySelectorAll('.hrow h3')].map(h => h.textContent));
    check(st.length > 0 && st.every(x => x === 'Pull'), 'picking a workout in the modal filters the list (' + st.length + ' Pull rows)');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="openDayPicker"]');
    await page.waitForSelector('[data-act="trackDay"][data-name="Pull"]');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="trackDay"][data-name="Pull"]');
    await page.evaluate(s => document.querySelector(s).click(), '.sheet [data-sv="0"]');
    await page.evaluate(s => document.querySelector(s).click(), '.hrow'); await page.waitForSelector('[data-act="delHist"]');
    check(await page.evaluate(() => document.querySelector('#title').textContent === 'Workout' && !!document.querySelector('[data-act="delHist"]')), 'tapping a row opens the workout with its delete button');
    await page.click('#back');
    await page.waitForSelector('#pgSummary');
    await page.click('#tabs button[data-tab="home"]'); await page.click('#tabs button[data-tab="history"]'); await page.waitForSelector('#pgSummary');
    check(await page.evaluate(() => document.querySelector('.seg [data-act="trackKind"][aria-selected="true"]').dataset.v === 'exercises'), 'leaving and reopening Progress resets to Tracked exercises');
    check(await page.evaluate(() => !!document.querySelector('#pgSummary') && !!document.querySelector('[data-act="openExPicker"]') && !document.querySelector('#view [data-act="trackEx"]')), 'Tracked exercises uses compact picker button (no inline wall of pills)');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="openExPicker"]');
    await page.waitForSelector('[data-act="trackEx"]');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="trackEx"]');
    await page.evaluate(s => document.querySelector(s).click(), '.sheet [data-sv="0"]');
    check(await page.evaluate(() => { const row = document.querySelector('[data-act="openTrack"]'); return !!row && (!!row.querySelector('.h-recent') || row.textContent.includes('No logs yet')); }), 'tracked exercise card shows most recent logged performance or No logs yet');
    await page.evaluate(s => document.querySelector(s).click(), '[data-act="openTrack"]');
    check(await page.evaluate(() => !document.querySelector('#pgSummary') && !document.querySelector('#pinCard') && document.body.textContent.includes('Bench Press')), 'an exercise track page opens without the dashboard above it');
    await page.close();

    // v52: weight PR badge in Tracked exercises history
    const prDay = (id, daysAgo, sets, units = 'lb', name = 'Bench Press') => ({id, date: NOW - daysAgo * DAY, planId: 'p1', planName: 'PPL', dayName: 'Push', units,
      exercises: [{name, sets}]});
    const openTrack = async (pg, name) => {
      await pg.click('#tabs button[data-tab="history"]'); await pg.waitForSelector('.seg [data-act="trackKind"]');
      await pg.evaluate((n) => go('history', {kind: 'exercises', ex: n}), name);
      await pg.waitForSelector('.card h3');
    };
    const prRows = pg => pg.evaluate(() => [...document.querySelectorAll('.card .lrow')].map(r => ({txt: r.textContent.replace(/\s+/g, ' ').trim(), pr: !!r.querySelector('.wpr'), trophy: !!r.querySelector('.wpr svg'), set: (r.querySelector('.wpr-set') || {}).textContent || ''})));
    // sessions newest first in the list: 3 days ago 185x5 (PR, repeated later), 10 days ago 185x3 (first time at 185), 20 days ago 175x5, 30 days ago 155x5
    const prHist = [prDay('p4', 3, [{w: 185, r: 5}]), prDay('p3', 10, [{w: 175, r: 8}, {w: 185, r: 3}]), prDay('p2', 20, [{w: 175, r: 5}]), prDay('p1', 30, [{w: 155, r: 5}])];
    const pp = await openApp(browser, {hist: prHist, settings: {track: {days: [], exercises: ['Bench Press']}}});
    await openTrack(pp, 'Bench Press');
    let rows = await prRows(pp);
    check(rows.length === 4 && rows.filter(r => r.pr).length === 1, 'weight PR: exactly one PR badge in the exercise history (' + rows.filter(r => r.pr).length + ')');
    check(rows[1] && rows[1].pr && rows[1].trophy && /185 lb × 3/.test(rows[1].txt), 'weight PR badge (gold trophy + PR) is on the session that first reached the heaviest weight, not the later repeat (' + JSON.stringify(rows.map(r => r.txt)) + ')');
    check(rows[1] && /PR: 185 lb × 3/.test(rows[1].set), 'when the row shows a higher-volume lighter set, the PR set is named under it (' + (rows[1] && rows[1].set) + ')');
    check(await pp.evaluate(() => { const b = document.querySelector('.wpr'); if (!b) return false; const c = getComputedStyle(b).color; return c === 'rgb(245, 197, 66)' && b.textContent.trim() === 'PR' && document.documentElement.scrollWidth <= innerWidth; }), 'PR badge is gold and the page does not overflow at 390 px');
    await pp.screenshot({path: path.join(ART, 'weight-pr.png'), fullPage: true});
    check(await pp.evaluate(() => { go('history', {kind: 'exercises'}); return !document.querySelector('.wpr'); }), 'the Tracked exercises list itself has no PR badge');
    // active workout screen never shows the badge
    await pp.evaluate(() => startWorkout(0)); await sleep(200);
    check(await pp.evaluate(() => route.v === 'session' && !document.querySelector('.wpr') && !document.querySelector('.wpr-set')), 'no weight PR badge on the active workout screen');
    await pp.evaluate(() => endSession()); await sleep(150); // closing a page with a workout in progress saves it back over the next page's data
    await pp.close();
    // tie across units: 100 kg (220.46 lb) beats 220 lb; the older kg session holds the PR
    const pu = await openApp(browser, {hist: [prDay('u2', 2, [{w: 220, r: 5}]), prDay('u1', 9, [{w: 100, r: 5}], 'kg')], settings: {track: {days: [], exercises: ['Bench Press']}}});
    await openTrack(pu, 'Bench Press');
    rows = await prRows(pu);
    check(rows.length === 2 && !rows[0].pr && rows[1].pr, 'weight PR compares mixed lb/kg logs in one unit (100 kg beats 220 lb) (' + JSON.stringify(rows.map(r => [r.txt, r.pr])) + ')');
    await pu.close();
    // bodyweight only (0 / empty weight): no badge
    const pbw = await openApp(browser, {hist: [prDay('b2', 2, [{w: 0, r: 12}, {w: '', r: 10}], 'lb', 'Pull Up'), prDay('b1', 9, [{w: 0, r: 8}], 'lb', 'Pull Up')], settings: {track: {days: [], exercises: ['Pull Up']}}});
    await openTrack(pbw, 'Pull Up');
    rows = await prRows(pbw);
    check(rows.length === 2 && !rows.some(r => r.pr) && !(await pbw.evaluate(() => !!document.querySelector('.wpr'))), 'no PR badge when every logged weight is 0 or empty');
    await pbw.close();
    // tracked exercise with no logs: no badge
    const pnl = await openApp(browser, {hist: sampleLog(), settings: {track: {days: [], exercises: ['Barbell Row']}}});
    await openTrack(pnl, 'Barbell Row');
    check(await pnl.evaluate(() => !document.querySelector('.wpr') && document.body.textContent.includes('Barbell Row')), 'no PR badge for a tracked exercise with 0 logs');
    await pnl.close();

    // kg: volume is converted, not just relabelled
    const pk = await openApp(browser, {hist: sampleLog(), settings: {units: 'kg', unitsChosen: true}});
    st = await pk.evaluate(() => { const S = pgStats(); return [S.vol, S.recs.find(r => r.name === 'Squat').w]; });
    check(Math.abs(st[1] - 129.27) < 0.05, 'kg: a 285 lb squat reads 129.27 kg in the records (' + st[1] + ')');
    await pk.close();

    // many records, show more, a big log
    const big = [];
    const names = ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row', 'Curl', 'Lunge'];
    for (let i = 0; i < 4000; i++) big.push({id: 'x' + i, date: NOW - i * 0.4 * DAY, planId: 'p1', planName: 'PPL', dayName: ['Push', 'Pull', 'Legs'][i % 3], units: i % 5 ? 'lb' : 'kg', minutes: 45,
      exercises: names.map((n, j) => ({name: n, sets: [{w: 50 + j * 10 + (4000 - i) / 40, r: 5}, {w: 50 + j * 10, r: 8}]}))});
    const pb = await openApp(browser, {hist: big, settings: {pins: names.slice(0, 3)}});
    await pb.click('#tabs button[data-tab="history"]'); await pb.waitForSelector('#pgSummary');
    await pb.evaluate(s => document.querySelector(s).click(), '[data-act="trackKind"][data-v="workouts"]');
    st = await pb.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 3; i++) { render(); } return {ms: (performance.now() - t0) / 3, rows: document.querySelectorAll('.hrow').length, recs: document.querySelectorAll('#pgRecords .pgrec').length, all: !!document.querySelector('[data-act="recAll"]'), more: !!document.querySelector('[data-act="histMore"]')}; });
    check(st.ms < 600, 'a log of 4000 workouts renders the Progress tab in ' + Math.round(st.ms) + ' ms');
    check(st.rows === 30 && st.more && st.recs === 5 && st.all, 'big log: 30 rows with Show more, 5 records with See all');
    await pb.evaluate(s => document.querySelector(s).click(), '[data-act="histMore"]'); await pb.evaluate(s => document.querySelector(s).click(), '[data-act="recAll"]');
    st = await pb.evaluate(() => ({rows: document.querySelectorAll('.hrow').length, recs: document.querySelectorAll('#pgRecords .pgrec').length}));
    check(st.rows === 60 && st.recs === 7, 'Show more adds 30 workouts and See all lists every record (' + st.rows + '/' + st.recs + ')');
    await pb.close();

    // an empty log, and a log with hostile names
    const pe = await openApp(browser, {hist: []});
    await pe.click('#tabs button[data-tab="history"]'); await pe.waitForSelector('.empty');
    check(await pe.evaluate(() => document.querySelector('.empty h3').textContent === 'No workouts yet'), 'no workouts: the friendly empty state');
    await pe.close();
    const px = await openApp(browser, {hist: [workout('h1', NOW - 5 * DAY, 3, {dayName: '<img src=x onerror=alert(1)>', exercises: [{name: '<b>Bench</b>', sets: [{w: 100, r: 5}]}]}), workout('h2', NOW - 2 * DAY, 2, {exercises: [{name: '<b>Bench</b>', sets: [{w: 110, r: 5}]}]})]});
    await px.click('#tabs button[data-tab="history"]'); await px.waitForSelector('#pgSummary');
    check(await px.evaluate(() => !document.querySelector('#view img') && ![...document.querySelectorAll('#view b')].some(b => b.textContent === 'Bench') && document.querySelector('#pgRecords').textContent.includes('<b>Bench</b>')), 'exercise and day names are escaped');
    await px.close();

    // every language: no overflow at 360 px, no raw keys
    const langs = fs.readdirSync(ROOT).filter(f => /^lang-\w+\.js$/.test(f)).map(f => f.slice(5, -3)).concat('en');
    for (const l of langs) {
      const p = await openApp(browser, {hist: sampleLog(), settings: {pins: ['Bench Press', 'Squat']}, lang: l, width: 360});
      await p.click('#tabs button[data-tab="history"]'); await p.waitForSelector('#pgSummary'); await sleep(120);
      const r = await p.evaluate(() => ({w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, raw: /\bpg\.\w+|set\.keepAwake/.test(document.querySelector('#view').textContent), title: document.querySelector('#title').textContent,
        over: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(-3).map(e => e.tagName + (e.id ? '#' + e.id : '') + '.' + e.className + ' "' + e.textContent.trim().slice(0, 30) + '" ' + Math.round(e.getBoundingClientRect().right)).join(' | ')}));
      check(r.w <= r.cw + 1 && !r.raw, l + ': Progress fits 360 px and has no untranslated keys (title "' + r.title + '")' + (r.over ? ' overflow: ' + r.over : ''));
      if (l === 'ar') await p.screenshot({path: path.join(ART, 'progress-ar.png')});
      await p.close();
    }

    // ---- keep screen awake ----
    const pa = await openApp(browser, {hist: sampleLog(), mock: true});
    const wl = () => pa.evaluate(() => Object.assign({}, window.__wl, {held: KeepAwake.held(), want: KeepAwake.want()}));
    let w = await wl();
    check(w.requests === 0 && !w.held, 'no workout: no wake lock');
    await pa.evaluate(() => startWorkout(0)); await sleep(150);
    w = await wl();
    check(w.requests === 1 && w.live === 1 && w.held, 'starting a workout takes the screen wake lock (' + JSON.stringify(w) + ')');
    await pa.evaluate(() => { render(); render(); }); await sleep(100);
    check((await wl()).requests === 1, 'a re-render does not take a second lock');
    // finish: released
    await pa.evaluate(() => finishWorkout()); await sleep(150);
    w = await wl();
    check(w.live === 0 && !w.held && w.releases === 1, 'finishing the workout releases the lock (' + JSON.stringify(w) + ')');
    // Settings switch
    await pa.click('#tabs button[data-tab="settings"]'); await pa.waitForSelector('#setSec-workout');
    await pa.click('#setSec-workout'); await pa.waitForSelector('#keepAwakeCard');
    st = await pa.evaluate(() => ({txt: document.querySelector('#keepAwakeCard h3').textContent, on: document.querySelector('#keepAwakeCard .chip').getAttribute('aria-pressed'), def: Store.db.settings.keepAwake}));
    check(st.txt === 'Keep screen on during workouts' && st.on === 'true' && st.def === undefined, 'Settings has "Keep screen on during workouts", on by default');
    await pa.screenshot({path: path.join(ART, 'settings-keepawake.png')});
    await pa.evaluate(s => document.querySelector(s).click(), '#keepAwakeCard .chip');
    check(await pa.evaluate(() => Store.db.settings.keepAwake === false && document.querySelector('#keepAwakeCard .chip').getAttribute('aria-pressed') === 'false'), 'the switch turns it off and saves it');
    const before = (await wl()).requests;
    await pa.evaluate(() => startWorkout(0)); await sleep(150);
    check((await wl()).requests === before && !(await wl()).held, 'with the switch off a workout does not take the lock');
    await pa.evaluate(() => { Store.db.settings.keepAwake = true; KeepAwake.sync(true); }); await sleep(100);
    check((await wl()).held, 'turning the switch on during a workout takes the lock');
    await pa.evaluate(() => { Store.db.settings.keepAwake = false; KeepAwake.sync(true); }); await sleep(100);
    check(!(await wl()).held, 'turning it off during a workout releases it');
    await pa.evaluate(() => { Store.db.settings.keepAwake = true; KeepAwake.sync(); }); await sleep(100);
    // the browser can drop the lock (page hidden); coming back takes it again
    await pa.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await sleep(100);
    check((await wl()).held, 'still held after the page returns to the foreground');
    await pa.evaluate(() => { endSession(); render(); }); await sleep(100);
    check(!(await wl()).held && (await wl()).live === 0, 'discarding the workout releases the lock');
    await pa.close();

    // v52: Progress pickers list the active plan's workouts/exercises first with an "Active in plan" note
    {
      const langFiles = ['i18n.js'].concat(fs.readdirSync(ROOT).filter(f => /^lang-\w+\.js$/.test(f)));
      const bad = langFiles.filter(f => {
        const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
        const k = src.indexOf('"h.activeInPlan": "'), x = src.indexOf('"__ex": {');
        const v = (src.match(/^"h\.activeInPlan": "([^"]+)"/m) || [])[1];
        return k < 0 || !v || (x >= 0 && k > x) || (f !== 'i18n.js' && v === 'Active in plan');
      });
      check(langFiles.length === 16 && !bad.length, '"Active in plan" exists in all 16 languages, before __ex' + (bad.length ? ' bad: ' + bad.join(',') : ''));

      const OLD = {id: 'p0', name: 'Old split', created: 0, next: 0, days: [
        {id: 'o1', name: 'Upper', rest: false, exercises: [{id: 'x1', name: 'Overhead Press', sets: 3, repMin: 6, repMax: 8, weight: 95, rest: 120, note: ''}, {id: 'x2', name: 'bench press', sets: 3, repMin: 6, repMax: 8, weight: 135, rest: 120, note: ''}]},
        {id: 'o2', name: 'Lower', rest: false, exercises: [{id: 'x3', name: 'Deadlift', sets: 3, repMin: 5, repMax: 5, weight: 225, rest: 120, note: ''}]},
        {id: 'o3', name: 'Rest', rest: true, exercises: []}]};
      const seedPlans = async (pg, plans, activeId) => {
        await pg.evaluate((plans, activeId, hist) => {
          localStorage.clear();
          localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
          localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
          localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans, activePlanId: activeId, history: hist, active: null, updatedAt: 1}));
        }, plans, activeId, sampleLog());
        await pg.reload({waitUntil: 'domcontentloaded'});
        await pg.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
        await pg.click('#tabs button[data-tab="history"]'); await pg.waitForSelector('.seg [data-act="trackKind"]');
      };
      const readRows = (pg, act) => pg.evaluate(a => [...document.querySelectorAll('.sheet .h-pick-row[data-act="' + a + '"]')].map(r => ({name: r.dataset.name, note: (r.querySelector('.h-pick-active') || {}).textContent || '', on: r.getAttribute('aria-pressed')})), act);
      const closeSheet = async pg => { await pg.evaluate(() => document.querySelector('.sheet [data-sv="0"]').click()); await pg.waitForFunction(() => !document.querySelector('.sheet-bg')); };
      const pk = await openApp(browser, {hist: sampleLog()});
      await seedPlans(pk, [OLD, PLAN], 'p1'); // old plan stored first, so without sorting its items would lead

      await pk.evaluate(() => document.querySelector('.seg [data-act="trackKind"][data-v="workouts"]').click());
      await pk.waitForSelector('[data-act="openDayPicker"]');
      await pk.evaluate(() => document.querySelector('[data-act="openDayPicker"]').click());
      await pk.waitForSelector('.sheet [data-act="trackDay"]');
      let rows = await readRows(pk, 'trackDay');
      check(rows.map(r => r.name).join('|') === 'Push|Pull|Legs|Upper|Lower', 'Choose workouts: active-plan days first in plan order, other-plan days below (' + rows.map(r => r.name).join('|') + ')');
      check(rows.slice(0, 3).every(r => r.note === 'Active in plan') && rows.slice(3).every(r => !r.note), 'Choose workouts: "Active in plan" note only on active-plan days (' + rows.map(r => r.name + ':' + (r.note || '-')).join(', ') + ')');
      check(!rows.some(r => r.name === 'Rest'), 'Choose workouts: rest days are not listed');
      await pk.screenshot({path: path.join(ART, 'picker-workouts-active.png')});
      const before = rows.map(r => r.name).join('|');
      await pk.evaluate(() => document.querySelector('.sheet [data-act="trackDay"][data-name="Upper"]').click()); await sleep(150);
      rows = await readRows(pk, 'trackDay');
      check(rows.map(r => r.name).join('|') === before && rows.find(r => r.name === 'Upper').on === 'true' && !!await pk.$('.sheet [data-act="trackDay"]'), 'Choose workouts: checking a row keeps the sheet open and the order unchanged');
      await pk.evaluate(() => document.querySelector('.sheet [data-act="trackDay"][data-name="Upper"]').click()); await sleep(100);
      await closeSheet(pk);

      await pk.evaluate(() => document.querySelector('.seg [data-act="trackKind"][data-v="exercises"]').click());
      await pk.waitForSelector('[data-act="openExPicker"]');
      await pk.evaluate(() => document.querySelector('[data-act="openExPicker"]').click());
      await pk.waitForSelector('.sheet [data-act="trackEx"]');
      rows = await readRows(pk, 'trackEx');
      const names = rows.map(r => r.name.toLowerCase());
      check(names.slice(0, 3).join('|') === 'bench press|barbell row|squat' && names.slice(3).sort().join('|') === 'deadlift|overhead press', 'Choose exercises: active-plan exercises first in plan order, others below (' + names.join('|') + ')');
      check(rows.slice(0, 3).every(r => r.note === 'Active in plan') && rows.slice(3).every(r => !r.note), 'Choose exercises: "Active in plan" note only on active-plan exercises (' + rows.map(r => r.name + ':' + (r.note || '-')).join(', ') + ')');
      await pk.screenshot({path: path.join(ART, 'picker-exercises-active.png')});
      const beforeEx = names.join('|');
      await pk.evaluate(() => document.querySelectorAll('.sheet [data-act="trackEx"]')[3].click()); await sleep(150);
      rows = await readRows(pk, 'trackEx');
      check(rows.map(r => r.name.toLowerCase()).join('|') === beforeEx && rows[3].on === 'true', 'Choose exercises: checking a row keeps the order unchanged');
      // layout at 390 px: note sits under the name, clear of the checkbox
      const lay = await pk.evaluate(() => { const r = document.querySelector('.sheet .h-pick-row .h-pick-active').closest('.h-pick-row'); const n = r.querySelector('.h-pick-active').getBoundingClientRect(), nm = r.querySelector('.h-pick-name>span').getBoundingClientRect(), c = r.querySelector('.h-pick-chk').getBoundingClientRect(); return {below: n.top >= nm.bottom - 1, clear: n.right <= c.left, vw: innerWidth, over: document.documentElement.scrollWidth > innerWidth}; });
      check(lay.below && lay.clear && !lay.over, 'Choose exercises: note sits under the name and clear of the checkbox at ' + lay.vw + ' px (' + JSON.stringify(lay) + ')');
      await closeSheet(pk);

      // no active plan: nothing is marked and the list keeps its normal order
      await seedPlans(pk, [OLD, PLAN], null);
      await pk.evaluate(() => document.querySelector('.seg [data-act="trackKind"][data-v="workouts"]').click());
      await pk.waitForSelector('[data-act="openDayPicker"]');
      await pk.evaluate(() => document.querySelector('[data-act="openDayPicker"]').click());
      await pk.waitForSelector('.sheet [data-act="trackDay"]');
      rows = await readRows(pk, 'trackDay');
      check(rows.map(r => r.name).join('|') === 'Upper|Lower|Push|Pull|Legs' && rows.every(r => !r.note), 'Choose workouts: with no active plan nothing is marked and the order is unchanged (' + rows.map(r => r.name).join('|') + ')');
      await closeSheet(pk);
      await pk.close();
    }

    // Android wrapper: the KeepAwake plugin is used (FLAG_KEEP_SCREEN_ON) and the Wake Lock API is left alone
    const pn = await browser.newPage();
    await pn.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await pn.evaluateOnNewDocument(() => {
      window.fetch = async () => new Response('{}', {status: 200});
      window.__calls = [];
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {KeepAwake: {enable: async () => { window.__calls.push('enable'); }, disable: async () => { window.__calls.push('disable'); }}}};
      window.__wl = {requests: 0};
      Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { window.__wl.requests++; return {release: async () => {}, addEventListener() {}}; }}});
    });
    await pn.setViewport({width: 390, height: 844});
    await pn.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await pn.evaluate((plan, hist) => { localStorage.clear(); localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()})); localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1})); }, PLAN, sampleLog());
    await pn.reload({waitUntil: 'domcontentloaded'});
    await pn.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    await pn.evaluate(() => startWorkout(0)); await sleep(150);
    await pn.evaluate(() => { render(); render(); });
    let c = await pn.evaluate(() => ({calls: window.__calls.join(','), wl: window.__wl.requests}));
    check(c.calls === 'enable' && c.wl === 0, 'Android: the plugin is enabled once for the workout, no Web lock (' + c.calls + ')');
    await pn.evaluate(() => finishWorkout()); await sleep(150);
    c = await pn.evaluate(() => window.__calls.join(','));
    check(c === 'enable,disable', 'Android: finishing the workout disables the plugin (' + c + ')');
    await pn.close();
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('progress ok');
}
main().catch(e => { console.error(e); process.exit(1); });
