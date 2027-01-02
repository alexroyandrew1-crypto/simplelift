// v42: Pinned sets (Puppeteer). Review cleanup: the Pinned sets card is gone from Progress; this checks that,
// that saved pins stay harmless, and the exercise page opened from Personal records: Pin / unpin, sparklines (green weight, blue volume), the exercise page with
// its chart and every workout newest first, "X or Y" name variants, 0 and 1 data points, kg/lb, and escaped names.
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/pins.mjs   (screenshots go to ARTIFACTS_DIR/pins)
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
const ART = artifactDir('pins');
const PORT = 8772;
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

// Eight weeks of a push/pull/legs plan: bench and squat climb, the row is logged under two variant names.
function sampleHistory() {
  const day = 864e5, start = Date.UTC(2026, 9, 5, 17), h = [];
  for (let i = 0; i < 16; i++) {
    const d = start + i * 3.5 * day, bench = 155 + i * 2.5, squat = 205 + i * 5, row = 115 + Math.floor(i / 2) * 5;
    const ex = [
      {name: 'Bench Press', sets: [{w: bench, r: 8}, {w: bench, r: 8}, {w: bench, r: i % 3 ? 7 : 6}]},
      {name: 'Squat', sets: [{w: squat, r: 5}, {w: squat, r: 5}, {w: squat, r: 5}]},
      {name: i % 4 === 1 ? 'Dumbbell Row' : 'Barbell Row or Dumbbell Row', sets: [{w: row, r: 10}, {w: row, r: i % 3 ? 10 : 9}]}
    ];
    if (i === 9) ex[0].sets[2].note = 'switched to dumbbell bench, shoulder felt tight';
    if (i === 14) ex[1].sets[0].note = 'belt on';
    h.push({id: 'w' + i, date: d, planId: 'p1', planName: 'PPL', dayName: i % 2 ? 'Pull + Legs' : 'Push + Legs', units: 'lb', minutes: 55, exercises: ex});
  }
  h.push({id: 'one', date: start + 20 * day, planId: 'p1', planName: 'PPL', dayName: 'Extra', units: 'lb', exercises: [{name: 'Overhead Press <script>', sets: [{w: 95, r: 8}]}]});
  return h;
}
const PLAN = {id:'p1', name:'PPL', created:1, next:0, days:[{id:'d1', name:'Push + Legs', rest:false, exercises:[{id:'e1', name:'Bench Press', sets:3, repMin:6, repMax:8, weight:155, rest:120, note:''}]}]};

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-pin-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport({width: 412, height: 915, deviceScaleFactor: 2});
    page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, sampleHistory());
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent));
    await page.click('#tabs button[data-tab="history"]');
    await page.waitForSelector('#pgSummary');
    check(await page.evaluate(() => !document.querySelector('#pinCard') && !document.querySelector('[data-act="pinPick"]') && !/Pinned sets/.test(document.querySelector('#view').textContent)), 'Progress no longer shows the Pinned sets card');
    check(await page.evaluate(() => !Store.db.settings.pins || !Store.db.settings.pins.length), 'no pins saved yet in this fresh log');
    await page.evaluate(() => { savePins(['Bench Press', 'Squat']); render(); });
    check(await page.evaluate(() => !document.querySelector('#pinCard') && Store.db.settings.pins.join() === 'Bench Press,Squat'), 'saved pins stay in settings, harmless, and still show no card');
    const rowN = await page.evaluate(() => pinSeries('Barbell Row or Dumbbell Row').length);
    check(rowN === 16, 'the variant name "Barbell Row or Dumbbell Row" also counts its "Dumbbell Row" workouts ('+rowN+')');
    check(await page.evaluate(() => exMatch('Dumbbell Row', 'Barbell Row or Dumbbell Row') && !exMatch('Row', 'Barbell Row or Dumbbell Row') && !exMatch('A or B', 'B or C')), 'name matching only links a single name to a variant');
    await page.evaluate(() => scrollTo(0, 0)); await sleep(150);
    await page.screenshot({path: path.join(ART, 'progress-no-pinned.png')});

    // detail page, opened from Personal records
    await page.evaluate(() => document.querySelector('#pgRecords .pgrec[data-name="Bench Press"]').click());
    await page.waitForSelector('.pinchart');
    let st = await page.evaluate(() => ({title: document.querySelector('#title').textContent, h2: document.querySelector('h2').textContent, lines: document.querySelectorAll('.pinchart polyline').length,
      labels: [...document.querySelectorAll('.pinchart text')].map(t => t.textContent), cards: [...document.querySelectorAll('.pinwo')].map(c => c.textContent), back: getComputedStyle(document.querySelector('#back')).visibility}));
    check(st.h2 === 'Bench Press' && st.lines === 2 && st.back === 'visible', 'tapping a row opens the exercise page with both lines and Back');
    check(st.labels.includes('lb') && st.labels.includes('192.5') && st.labels.includes('155'), 'the chart has unit-aware weight labels ('+st.labels.join('|')+')');
    check(st.cards.length === 16 && st.cards[0].includes('192.5×8') && st.cards[15].includes('155×8'), 'every workout is listed newest first with weight × reps');
    check(st.cards.some(c => c.includes('switched to dumbbell bench')), 'set notes show on the workout list');
    st = await page.evaluate(() => { const c = [...document.querySelectorAll('.pinwo')];
      return {w: c.map((x, i) => x.classList.contains('best-w') ? i : -1).filter(i => i >= 0), v: c.map((x, i) => x.classList.contains('best-v') ? i : -1).filter(i => i >= 0),
        hlw: [...c[0].querySelectorAll('.hl-w')].map(x => x.textContent), hlv: c[1].querySelector('.hl-v') && c[1].querySelector('.hl-v').textContent,
        badges: c.slice(0, 2).map(x => [...x.querySelectorAll('.pinbadge')].map(b => b.textContent).join('+')),
        rw: !!document.querySelector('.pinchart .pinmax-w circle[stroke="var(--acc)"]'), rv: !!document.querySelector('.pinchart .pinmax-v circle[stroke="#60a5fa"]')}; });
    check(st.w.join() === '0' && st.hlw.join() === '192.5×8,192.5×8,192.5×6', 'the heaviest top set (192.5) gets the green ring, on its row and weights');
    check(st.v.join() === '1' && /4,370/.test(st.hlv || ''), 'the most volume (4,370) gets the blue glow on its row and value');
    check(st.badges[0] === 'Top weight' && st.badges[1] === 'Top volume', 'Top weight / Top volume badges label them');
    check(st.rw && st.rv, 'both best points are ringed on the chart');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({path: path.join(ART, 'pinned-detail.png')});
    await page.screenshot({path: path.join(ART, 'pinned-detail-full.png'), fullPage: true});
    st = await page.evaluate(() => { go('pin', {name: 'Squat'}); const c = document.querySelector('.pinwo'); const out = {both: c.classList.contains('best-w') && c.classList.contains('best-v'), badges: [...c.querySelectorAll('.pinbadge')].map(b => b.textContent).join('+'), n: document.querySelectorAll('.pinwo.best-w, .pinwo.best-v').length}; pop(); return out; });
    check(st.both && st.badges === 'Top weight+Top volume' && st.n === 1, 'one workout holding both bests shows the ring, the glow and both badges');
    await page.waitForSelector('.pinchart');
    // kg
    st = await page.evaluate(() => { Store.db.settings.units = 'kg'; render(); return [...document.querySelectorAll('.pinchart text')].map(t => t.textContent); });
    check(st.includes('kg') && st.includes('87.32'), 'switching to kg converts the chart ('+st.slice(0, 3).join('|')+')');
    await page.evaluate(() => { Store.db.settings.units = 'lb'; render(); });
    check(await page.evaluate(() => !document.querySelector('[data-act="pinToggle"]')), 'the exercise page has no Pin / Unpin button any more');
    await page.evaluate(() => document.querySelector('#back').click());
    await page.waitForSelector('#pgSummary');
    check(await page.evaluate(() => route.v === 'history' && !document.querySelector('#pinCard')), 'Back returns to Progress, still without Pinned sets');
    // a pin with no data left (history deleted)
    st = await page.evaluate(() => { savePins(pinList().concat('Deadlift')); render(); return Store.db.settings.pins.includes('Deadlift'); });
    check(st, 'a saved pin for an exercise with no workouts is kept, harmless');
    st = await page.evaluate(() => { go('pin', {name: 'Deadlift'}); return document.querySelector('#app, main').textContent; });
    check(st.includes('No workouts logged yet'), 'the page for an exercise with no workouts is empty but safe');
    await page.evaluate(() => { go('pin', {name: 'Overhead Press <script>'}); });
    st = await page.evaluate(() => ({dots: document.querySelectorAll('.pinchart circle').length, one: document.body.textContent.includes('One workout so far')}));
    check(st.dots === 2 && st.one, 'one data point: dots and a short note');
    check(await page.$$eval('.pinwo.best-w, .pinwo.best-v, .pinbadge', x => x.length) === 0, 'a single workout is not marked as a best');
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('pins ok');
}
main().catch(e => { console.error(e); process.exit(1); });
