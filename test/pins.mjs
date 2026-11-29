// v42: Pinned sets on History (Puppeteer). Pin / unpin, sparklines (green weight, blue volume), the exercise page with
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
    await page.setViewport({width: 412, height: 915, deviceScaleFactor: 2});
    page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, sampleHistory());
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Today');
    await page.click('#tabs button[data-tab="history"]');
    await page.waitForSelector('#pinCard');
    check(await page.$eval('#pinCard', c => c.textContent.includes('Pinned sets') && !!c.querySelector('[data-act="pinPick"]')), 'History shows an empty Pinned sets card with a Pin button');

    // pick three exercises
    await page.evaluate(() => document.querySelector('[data-act="pinPick"]').click());
    await page.waitForSelector('.pinpick');
    const names = await page.$$eval('.pinpick label span', s => s.map(x => x.textContent));
    check(names.includes('Bench Press') && names.includes('Overhead Press <script>'), 'the picker lists every exercise in history, escaped');
    await page.evaluate(() => { for (const l of document.querySelectorAll('.pinpick label')) { const n = l.querySelector('span').textContent; if (['Bench Press', 'Squat', 'Barbell Row or Dumbbell Row', 'Overhead Press <script>'].includes(n)) l.querySelector('input').checked = true; }
      document.querySelector('.sheet [data-sv="0"]').click(); });
    await page.waitForFunction(() => document.querySelectorAll('.pinrow').length === 4);
    let st = await page.evaluate(() => ({pins: Store.db.settings.pins, rows: [...document.querySelectorAll('.pinrow')].map(r => ({t: r.querySelector('b').textContent, lines: r.querySelectorAll('svg polyline').length, dots: r.querySelectorAll('svg circle').length, green: !!r.querySelector('polyline[stroke="var(--acc)"]'), blue: !!r.querySelector('polyline[stroke="#60a5fa"]')})), script: !!document.querySelector('#pinCard script')}));
    check(st.pins.length === 4, 'pins are saved in settings (synced with the backup)');
    check(st.rows[0].t === 'Bench Press' && st.rows[0].lines === 2 && st.rows[0].green && st.rows[0].blue, 'each row has a green weight line and a blue volume line');
    check(st.rows[3].dots === 2 && st.rows[3].lines === 0, 'an exercise with one workout shows dots, not lines');
    check(!st.script && st.rows[3].t === 'Overhead Press <script>', 'exercise names are escaped');
    const rowN = await page.evaluate(() => pinSeries('Barbell Row or Dumbbell Row').length);
    check(rowN === 16, 'the variant name "Barbell Row or Dumbbell Row" also counts its "Dumbbell Row" workouts ('+rowN+')');
    check(await page.evaluate(() => exMatch('Dumbbell Row', 'Barbell Row or Dumbbell Row') && !exMatch('Row', 'Barbell Row or Dumbbell Row') && !exMatch('A or B', 'B or C')), 'name matching only links a single name to a variant that offers it');
    await page.evaluate(() => scrollTo(0, 0)); await sleep(150);
    await page.screenshot({path: path.join(ART, 'history-pinned-card.png')});
    await (await page.$('#pinCard')).screenshot({path: path.join(ART, 'history-pinned-card-crop.png')});

    // detail page
    await page.evaluate(() => document.querySelector('.pinrow[data-name="Bench Press"]').click());
    await page.waitForSelector('.pinchart');
    st = await page.evaluate(() => ({title: document.querySelector('#title').textContent, h2: document.querySelector('h2').textContent, lines: document.querySelectorAll('.pinchart polyline').length,
      labels: [...document.querySelectorAll('.pinchart text')].map(t => t.textContent), cards: [...document.querySelectorAll('.pinwo')].map(c => c.textContent), back: getComputedStyle(document.querySelector('#back')).visibility}));
    check(st.h2 === 'Bench Press' && st.lines === 2 && st.back === 'visible', 'tapping a row opens the exercise page with both lines and Back');
    check(st.labels.includes('lb') && st.labels.includes('192.5') && st.labels.includes('155'), 'the chart has unit-aware weight labels ('+st.labels.join('|')+')');
    check(st.cards.length === 16 && st.cards[0].includes('192.5×8') && st.cards[15].includes('155×8'), 'every workout is listed newest first with weight × reps');
    check(st.cards.some(c => c.includes('switched to dumbbell bench')), 'set notes show on the workout list');
    await page.screenshot({path: path.join(ART, 'pinned-detail.png')});
    await page.screenshot({path: path.join(ART, 'pinned-detail-full.png'), fullPage: true});
    // kg
    st = await page.evaluate(() => { Store.db.settings.units = 'kg'; render(); return [...document.querySelectorAll('.pinchart text')].map(t => t.textContent); });
    check(st.includes('kg') && st.includes('87.32'), 'switching to kg converts the chart ('+st.slice(0, 3).join('|')+')');
    await page.evaluate(() => { Store.db.settings.units = 'lb'; render(); });
    // unpin from the page, then back
    await page.evaluate(() => document.querySelector('[data-act="pinToggle"]').click());
    check(await page.evaluate(() => !Store.db.settings.pins.includes('Bench Press')), 'Unpin on the exercise page removes the pin');
    await page.evaluate(() => document.querySelector('#back').click());
    await page.waitForSelector('#pinCard');
    check(await page.$$eval('.pinrow', r => r.length) === 3, 'Back returns to History without the unpinned row');
    // a pin with no data left (history deleted)
    st = await page.evaluate(() => { savePins(pinList().concat('Deadlift')); render(); return [...document.querySelectorAll('.pinrow')].pop().textContent; });
    check(st.includes('No workouts logged yet'), 'a pin with no workouts says so instead of drawing');
    st = await page.evaluate(() => { go('pin', {name: 'Deadlift'}); return document.querySelector('#app, main').textContent; });
    check(st.includes('No workouts logged yet'), 'the page for an exercise with no workouts is empty but safe');
    await page.evaluate(() => { go('pin', {name: 'Overhead Press <script>'}); });
    st = await page.evaluate(() => ({dots: document.querySelectorAll('.pinchart circle').length, one: document.body.textContent.includes('One workout so far')}));
    check(st.dots === 2 && st.one, 'one data point: dots and a short note');
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('pins ok');
}
main().catch(e => { console.error(e); process.exit(1); });
