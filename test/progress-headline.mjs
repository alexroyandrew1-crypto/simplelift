// Progress weekly summary card consistency + Personal Records card layout (390x844 @ 2x).
// Covers: Monday empty, Monday evening with 1 lifting session (UTC-boundary: 7:29 PM MST = next day UTC),
// Monday evening with cardio only (distinct cardio dot + honest headline), mid-week (Thu) with zero,
// weekly goal met (2/2), overnight Sun->Mon workout consistency, and PR card with no right-edge clipping.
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
const ART = process.env.SHOTS_DIR || artifactDir('progress-headline');
const PORT = 8796;

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('no'); return;
  }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PLAN_2DAY = {
  id: 'p1', name: 'Full Body', created: 1, next: 0, schedule: 'week',
  days: [
    {id: 'd1', name: 'Full Body A', rest: false, exercises: [{id: 'e1', name: 'Dumbbell Romanian Deadlift', sets: 3, repMin: 8, repMax: 10, weight: 5, rest: 90, note: ''}]},
    {id: 'd2', name: 'Full Body B', rest: false, exercises: [{id: 'e2', name: 'Barbell Bench Press', sets: 3, repMin: 5, repMax: 8, weight: 225, rest: 120, note: ''}]},
    {id: 'd3', name: 'Rest', rest: true, exercises: []},
    {id: 'd4', name: 'Rest', rest: true, exercises: []},
    {id: 'd5', name: 'Rest', rest: true, exercises: []},
    {id: 'd6', name: 'Rest', rest: true, exercises: []},
    {id: 'd7', name: 'Rest', rest: true, exercises: []},
  ]
};

function makeWorkout(id, ts, dayName, exercises, started) {
  return Object.assign(
    {id, date: ts, planId: 'p1', planName: 'Full Body', dayName, units: 'lb', minutes: 40, exercises},
    started ? {started} : {}
  );
}
function makeCardio(id, ts, sec = 1200, type = 'walk') {
  return {id, date: ts, kind: 'cardio', dayName: 'Cardio', cardio: {sec, type, notes: ''}, exercises: []};
}

async function openAt(browser, {nowIso, tz = 'America/Edmonton', hist = [], shotName}) {
  const page = await browser.newPage();
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2});
  await page.emulateTimezone(tz);
  const fixedMs = Date.parse(nowIso);
  await page.evaluateOnNewDocument((ms) => {
    const seed = () => {
      try {
        if (!localStorage.getItem('simplelift_auth')) {
          localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' }));
          localStorage.setItem('simplelift_owner', 'tester@example.test');
        }
      } catch (e) {}
    };
    const clear = Storage.prototype.clear;
    Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed();
    window.fetch = async () => new Response('{}', {status: 200});
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...args) { super(...(args.length ? args : [ms])); }
      static now() { return ms; }
    }
    FakeDate.UTC = RealDate.UTC;
    FakeDate.parse = RealDate.parse;
    window.Date = FakeDate;
  }, fixedMs);
  await page.goto(`http://127.0.0.1:${PORT}/?dev=1`, {waitUntil: 'load'});
  const legalV = await page.evaluate(() => (typeof LEGAL !== 'undefined' ? LEGAL.v : ''));
  await page.evaluate((plan, history, lv) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: lv, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_v1', JSON.stringify({
      version: 1,
      settings: {units: 'lb', unitsChosen: true},
      plans: [plan],
      activePlanId: plan.id,
      history,
      active: null,
      updatedAt: Date.now()
    }));
  }, PLAN_2DAY, hist, legalV);
  await page.reload({waitUntil: 'load'});
  await page.click('#tabs button[data-tab="history"]');
  await page.waitForSelector('#pgSummary');
  await sleep(120);
  if (shotName) {
    await page.screenshot({path: path.join(ART, shotName)});
  }
  const state = await page.evaluate(() => {
    const S = pgStats();
    const head = document.querySelector('#pgSummary .pghead')?.textContent.trim() || '';
    const kick = document.querySelector('#pgSummary .pgkick')?.textContent.trim() || '';
    const vals = [...document.querySelectorAll('#pgSummary .pgst .pgv')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
    const dots = [...document.querySelectorAll('#pgSummary .pgd')].map(e => ({
      on: e.classList.contains('on'),
      cardio: e.classList.contains('cardio'),
      gold: e.classList.contains('gold'),
      rest: e.classList.contains('rest'),
      today: e.classList.contains('today'),
      txt: e.querySelector('b')?.textContent.trim() || ''
    }));
    const recCard = document.querySelector('#pgRecords');
    const recMetrics = recCard ? [...recCard.querySelectorAll('.pgrec')].map(row => {
      const cr = recCard.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      const wr = row.querySelector('.pgrw')?.getBoundingClientRect();
      return {
        text: row.textContent.replace(/\s+/g, ' ').trim(),
        rowOverflow: rr.right > cr.right + 0.5 || row.scrollWidth > row.clientWidth + 1,
        metricOverflow: wr ? (wr.right > cr.right + 0.5) : false
      };
    }) : [];
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    return {S: {n: S.n, cardioN: S.cardioN, goal: S.goal, today: S.today, streak: S.streak, dots: S.dots}, head, kick, vals, dots, recMetrics, docOverflow};
  });
  await page.close();
  return state;
}

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: chromePath(),
    headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-pghead-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
  try {
    const satDec26 = Date.parse('2026-12-26T18:00:00-06:00');
    const monDec28Eve = Date.parse('2026-12-28T19:29:00-06:00'); // 2026-12-29T02:29:00Z (next UTC day!)
    const wedDec30 = Date.parse('2026-12-30T17:00:00-06:00');

    // 1. Monday morning, nothing logged yet
    let r = await openAt(browser, {
      nowIso: '2026-12-28T09:00:00-06:00',
      hist: [makeWorkout('w0', satDec26, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}])],
      shotName: '01-monday-empty.png'
    });
    check(r.S.today === 0 && r.S.n === 0 && r.S.cardioN === 0, 'Monday empty: today=0, n=0, cardioN=0');
    check(r.head === "Let's get this week started.", 'Monday empty: shows "Let\'s get this week started." (' + r.head + ')');
    check(!r.dots[0].on && !r.dots[0].cardio, 'Monday empty: Mo dot is not checked');

    // 2. Monday evening (UTC Tuesday!) with 1 lifting workout logged today (UTC boundary test)
    r = await openAt(browser, {
      nowIso: '2026-12-28T19:29:00-06:00',
      hist: [
        makeWorkout('w0', satDec26, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}]),
        makeWorkout('w1', monDec28Eve - 600e3, 'Full Body B', [{name: 'Barbell Bench Press', sets: [{w: 225, r: 5}]}])
      ],
      shotName: '02-monday-one-workout-utc-boundary.png'
    });
    check(r.S.today === 0 && r.S.n === 1 && r.vals[0] === '1 / 2', 'Monday evening UTC-boundary: local day is still Monday (today=0), 1 / 2 workouts (' + JSON.stringify(r.S) + ')');
    check(r.head === '1 of 2 workouts done this week. Keep going.', 'Monday with 1 workout: honest headline (' + r.head + ')');
    check(r.dots[0].on && r.dots[0].today && !r.dots[1].on, 'Monday with 1 workout: Mo checked green, Tu empty');

    // 3. Monday evening with cardio only (Alex's exact screenshot scenario)
    r = await openAt(browser, {
      nowIso: '2026-12-28T19:29:00-06:00',
      hist: [
        makeWorkout('w0', satDec26, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}]),
        makeCardio('c1', monDec28Eve - 300e3, 1200, 'walk')
      ],
      shotName: '03-monday-cardio-only.png'
    });
    check(r.S.today === 0 && r.S.n === 0 && r.S.cardioN === 1 && r.S.streak === 3, 'Monday cardio-only: n=0, cardioN=1, streak=3');
    check(r.head === 'Cardio logged — 0 of 2 lifting workouts yet.', 'Monday cardio-only: never says get this week started (' + r.head + ')');
    check(r.dots[0].cardio && !r.dots[0].on, 'Monday cardio-only: Mo dot uses distinct .cardio style, not lifting .on');

    // 4. Mid-week (Thursday) with zero logged this week
    r = await openAt(browser, {
      nowIso: '2026-12-31T14:00:00-06:00',
      hist: [makeWorkout('w0', satDec26, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}])],
      shotName: '04-midweek-zero.png'
    });
    check(r.S.today === 3 && r.S.n === 0 && r.S.cardioN === 0, 'Mid-week zero: today=3 (Thu), n=0');
    check(r.head === 'No workouts logged yet this week.', 'Mid-week zero: shows "No workouts logged yet this week." (' + r.head + ')');

    // 5. Goal met (2 of 2 lifting workouts) + PR card clipping check
    r = await openAt(browser, {
      nowIso: '2026-12-30T19:00:00-06:00',
      hist: [
        makeWorkout('w0', satDec26, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}]),
        makeWorkout('w1', monDec28Eve - 600e3, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}]),
        makeWorkout('w2', wedDec30, 'Full Body B', [{name: 'Barbell Bench Press', sets: [{w: 225, r: 5}]}])
      ],
      shotName: '05-goal-met-and-pr-card.png'
    });
    check(r.S.n === 2 && r.vals[0] === '2 / 2', 'Goal met: 2 / 2 workouts');
    check(r.head === 'Goal hit — 2 of 2 workouts this week.', 'Goal met: headline (' + r.head + ')');
    check(r.dots[0].on && r.dots[2].on, 'Goal met: Mo and We checked green');
    check(r.recMetrics.length === 2 && r.recMetrics.every(m => !m.rowOverflow && !m.metricOverflow) && !r.docOverflow,
      'PR card: zero right-edge clipping at 390px (' + JSON.stringify(r.recMetrics) + ')');

    // 6. Overnight workout started Sunday 11:30 PM, finished Monday 00:15 AM -> counted in last week, dots & counter agree
    const sunLate = Date.parse('2026-12-27T23:30:00-06:00');
    const monEarly = Date.parse('2026-12-28T00:15:00-06:00');
    r = await openAt(browser, {
      nowIso: '2026-12-28T09:00:00-06:00',
      hist: [makeWorkout('w-night', monEarly, 'Full Body A', [{name: 'Dumbbell Romanian Deadlift', sets: [{w: 5, r: 10}]}], sunLate)]
    });
    check(r.S.n === 0 && !r.dots[0].on && r.head === "Let's get this week started.",
      'Overnight Sun->Mon workout: counted in last week so Monday dot and counter agree (n=' + r.S.n + ')');

    console.log(failed ? `FAILED: ${failed}` : 'ALL PASSED');
    process.exitCode = failed ? 1 : 0;
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch(e => { console.error(e); process.exit(1); });
