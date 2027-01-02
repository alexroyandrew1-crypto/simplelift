// v49 weight keypad: opens from a set's weight box, 123 by default, Plates mode, bar per exercise, kg, theme, no errors (Puppeteer).
// Run: node test/keypad.mjs   (screenshots: ARTIFACTS_DIR/keypad/live-123.png, live-plates.png)
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath, artifactDir, pipeFile} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8799;

const PLAN = {
  id: 'p1', name: 'Push Pull Legs', created: 1, next: 0,
  days: [{id: 'd1', name: 'Push', rest: false, color: '#3dcf97', exercises: [
    {id: 'e1', name: 'Bench Press', sets: 4, repMin: 6, repMax: 8, weight: 185, rest: 120, note: ''},
    {id: 'e2', name: 'Shoulder Press', sets: 3, repMin: 8, repMax: 10, weight: 75, rest: 90, note: ''}
  ]}]
};

let failed = 0;
const check = (cond, msg) => { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok:', msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const eq = (a, b, msg) => check(JSON.stringify(a) === JSON.stringify(b), msg + ' (got ' + JSON.stringify(a) + ')');

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res);
});

async function seed(page, units = 'lb') {
  await page.evaluate((plan, units) => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    localStorage.removeItem('simplelift_bars');
    Store.reset && Store.reset();
    Object.assign(Store.db, {version: 1, settings: {units, unitsChosen: true, themeVer: 46}, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1});
    Store.save();
  }, PLAN, units);
}

async function startWorkout(page) {
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent) && document.querySelector('[data-act="start"]'));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Workout');
  await page.evaluate(() => { const later = document.querySelector('[data-act="bnLater"]'); if (later) later.click(); });
  await sleep(150);
}

const W = (j, k) => `input[data-bind="set.${j}.${k}.w"]`;
const st = (page, j = 0, k = 0) => page.evaluate((j, k) => {
  const root = document.getElementById('slkp');
  const el = document.querySelector(`input[data-bind="set.${j}.${k}.w"]`);
  const q = s => root && root.querySelector(s);
  return {
    open: !!root && !root.hidden && document.body.classList.contains('kp-open'),
    mode: root ? root.dataset.mode : null,
    val: el.value, w: Store.db.active.exercises[j].sets[k].w,
    read: q('#kpRead') && q('#kpRead').textContent,
    tot: q('#kpTot') && q('#kpTot').textContent,
    plates: root ? [...root.querySelectorAll('#kpSleeve .kp-pl')].map(x => +x.getAttribute('aria-label').split(' ').pop()) : [],
    bar: q('[data-kp="bar"]') && q('[data-kp="bar"]').textContent.replace(/\s+/g, ' ').trim(),
    mult: q('[data-kp="mult"]') && q('[data-kp="mult"]').textContent,
    subs: root ? [...root.querySelectorAll('.kp-plate')].map(x => x.querySelector('b').textContent + '/' + x.querySelector('small').textContent) : [],
    h: root ? root.offsetHeight : 0
  };
}, j, k);
const tapKp = (page, sel) => page.tap('#slkp ' + sel);
const digits = async (page, s) => { for (const c of s) await tapKp(page, `.kp-p123 [data-kp="d"][data-v="${c}"]`); };
const openW = async (page, j = 0, k = 0) => { await page.evaluate(sel => { document.querySelector(sel).scrollIntoView({block: 'start'}); scrollBy(0, -130); }, W(j, k)); await sleep(80); await page.tap(W(j, k)); await sleep(260); };
const toPlates = async page => { await tapKp(page, '[data-kp="mode"][data-m="plates"]'); await sleep(60); };
const to123 = async page => { await tapKp(page, '[data-kp="mode"][data-m="123"]'); await sleep(60); };
const addPl = (page, p) => tapKp(page, `.kp-plate[data-p="${p}"]`);

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: chromePath(), headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-kp-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  // Chrome rejects touch ids past a small range and puppeteer never reuses them; taps here are sequential, so reuse id 0.
  page.touchscreen.idGenerator = () => 0;
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.log('CONSOLE', m.text()); } });
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.reload({waitUntil: 'networkidle2'});
  await startWorkout(page);

  // --- wiring ---
  check(await page.evaluate(sel => document.querySelector(sel).getAttribute('inputmode') === 'none', W(0, 0)), 'weight box has inputmode=none (no phone keyboard)');
  check(await page.evaluate(() => document.querySelector('input[data-bind="set.0.0.r"]').getAttribute('inputmode') === 'numeric'), 'reps box still opens the normal number keyboard');
  check(await page.evaluate(() => /keypad\.js/.test(document.documentElement.innerHTML) && typeof Keypad === 'object'), 'keypad.js is loaded by index.html');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check(sw.includes("'keypad.js'"), 'service worker caches keypad.js');
  check(!await page.evaluate(() => !!document.getElementById('slkp') && !document.getElementById('slkp').hidden), 'keypad is closed before any tap');

  // --- opens in 123 mode, opaque, footprint ---
  await openW(page);
  let s = await st(page);
  check(s.open && s.mode === '123', 'tapping weight opens the keypad in 123 mode');
  check(await page.evaluate(() => document.querySelector('#slkp .kp-seg [data-m="123"]').classList.contains('on') && !document.querySelector('#slkp .kp-seg [data-m="plates"]').classList.contains('on')), '123 tab is the active one');
  const op = await page.evaluate(() => {
    const c = getComputedStyle(document.getElementById('slkp')).backgroundColor;
    const m = c.match(/[\d.]+/g).map(Number);
    return {c, alpha: m.length > 3 ? m[3] : 1};
  });
  check(op.alpha === 1, 'keypad surface is opaque (' + op.c + ')');
  eq([s.val, s.read], ['185', '185'], 'opens showing the current weight');
  const h123 = s.h;
  // v50: the system keyboard must not open (readonly on touch screens + inputmode none) and the keypad is compact
  const fld = await page.evaluate(sel => { const e = document.querySelector(sel); return {ro: e.readOnly, im: e.getAttribute('inputmode'), coarse: matchMedia('(pointer:coarse)').matches}; }, W(0, 0));
  check(fld.im === 'none' && (!fld.coarse || fld.ro), 'weight box: inputmode none, and readonly on a touch screen (' + JSON.stringify(fld) + ')');
  check(s.h <= 0.4 * 844, 'keypad is at most 40% of the screen height (' + s.h + 'px of 844)');
  const tall = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#slkp .kp-p123 .kp-key,#slkp .kp-foot button')].map(b => b.getBoundingClientRect().height)));
  check(tall <= 48 && tall >= 40, 'keys are 40-48px tall, Done is not a double-height key (' + tall + 'px)');

  // --- typing: first digit replaces, then appends ---
  await digits(page, '195');
  s = await st(page);
  eq([s.val, s.w, s.read], ['195', 195, '195'], '1,9,5 replaces 185 with 195 and saves it to the set');
  eq(await page.evaluate(() => Store.db.active.exercises[0].sets[1].w), 195, 'copy-down to later sets still works');
  await tapKp(page, '[data-kp="back"]');
  s = await st(page); eq([s.val, s.w], ['19', 19], '⌫ deletes the last digit');
  await tapKp(page, '.kp-p123 [data-kp="d"][data-v="."]'); await digits(page, '5');
  s = await st(page); eq([s.val, s.read], ['19.5', '19.5'], '. then 5 makes 19.5');
  await tapKp(page, '.kp-p123 [data-kp="d"][data-v="."]');
  s = await st(page); eq(s.read, '19.5', 'a second . is ignored');
  await tapKp(page, '.kp-p123 [data-kp="clear"]');
  s = await st(page); eq([s.val, s.read], ['', '—'], 'Clear empties the weight');
  await tapKp(page, '.kp-p123 [data-kp="d"][data-v="."]'); await digits(page, '5');
  s = await st(page); eq(s.val, '0.5', '. first gives 0.5');
  await tapKp(page, '.kp-p123 [data-kp="clear"]'); await digits(page, '185'); await tapKp(page, '.kp-p123 [data-kp="d"][data-v="."]');
  s = await st(page); eq([s.val, s.read], ['185', '185.'], 'a trailing . shows in the readout and keeps 185 in the box');
  await digits(page, '5'); await tapKp(page, '[data-kp="back"]'); await tapKp(page, '[data-kp="back"]');
  s = await st(page); eq(s.val, '185', '185.5 then two ⌫ is 185');
  // first key replaces; ⌫ first edits the existing number
  await tapKp(page, '.kp-p123 [data-kp="done"]'); await sleep(100);
  s = await st(page);
  check(!s.open, 'Done closes the keypad');
  check(await page.evaluate(() => document.activeElement === document.body || !document.activeElement.matches('input')), 'Done leaves no focused box (so the next tap opens it again)');
  await openW(page);
  await tapKp(page, '[data-kp="back"]'); s = await st(page);
  eq(s.val, '18', 'with an untouched box, ⌫ edits the existing number (185 -> 18)');
  await digits(page, '5'); s = await st(page); eq(s.val, '185', '... and typing continues from there');
  await tapKp(page, '.kp-p123 [data-kp="done"]'); await sleep(100);

  // --- persistence ---
  await digits0(page);
  async function digits0(p) { await openW(p); await digits(p, '205'); await tapKp(p, '.kp-p123 [data-kp="done"]'); await sleep(250); }
  await page.reload({waitUntil: 'networkidle2'});
  await page.waitForSelector(W(0, 0));
  eq(await page.evaluate(sel => document.querySelector(sel).value, W(0, 0)), '205', 'the weight survives closing the app (reload)');

  // --- reps keep working, outside tap closes ---
  await openW(page);
  await page.tap('input[data-bind="set.0.0.r"]'); await sleep(120);
  check(!(await st(page)).open, 'tapping a reps box closes the keypad');
  await page.evaluate(() => { const r = document.querySelector('input[data-bind="set.0.0.r"]'); r.focus(); r.select(); });
  await page.keyboard.type('9'); await sleep(100);
  eq(await page.evaluate(() => Store.db.active.exercises[0].sets[0].r), 9, 'reps typing still works');
  await openW(page);
  await page.tap('main h2'); await sleep(120);
  check(!(await st(page)).open, 'tapping outside (title) closes the keypad');
  await openW(page, 1, 0);
  await page.tap('[data-act="stp"][data-j="1"][data-k="0"][data-d="1"]'); await sleep(120);
  s = await st(page, 1, 0);
  check(s.open, '+/- stepper next to the box keeps the keypad open and in step (' + s.read + ')');
  check(s.read === s.val, 'readout follows the stepper');
  await page.tap('main h2'); await sleep(100);

  // --- retarget between sets, scroll, padding ---
  await page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); scrollBy(0, r.top - (innerHeight - 110)); }, W(1, 2)); // row near the screen bottom
  await sleep(150);
  const before = await page.evaluate(sel => document.querySelector(sel).getBoundingClientRect().bottom, W(1, 2));
  await page.tap(W(1, 2));
  await sleep(900);
  const geo = await page.evaluate(() => {
    const kp = document.getElementById('slkp').getBoundingClientRect();
    const row = document.querySelector('input[data-bind="set.1.2.w"]').closest('.set').getBoundingClientRect();
    return {rowBottom: row.bottom, kpTop: kp.top, rowTop: row.top, pad: parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom), kph: kp.height};
  });
  check(before > geo.kpTop && geo.rowBottom <= geo.kpTop && geo.rowTop > 50, 'a set that was hidden behind the keypad area scrolls fully above it (' + Math.round(before) + ' -> ' + Math.round(geo.rowBottom) + ' <= ' + Math.round(geo.kpTop) + ')');
  check(geo.pad >= geo.kph, 'page bottom padding clears the keypad (' + Math.round(geo.pad) + ' >= ' + Math.round(geo.kph) + ')');
  await openW(page, 1, 1);
  s = await st(page, 1, 1); eq([s.open, s.read, s.val], [true, '80', '80'], 'tapping another set moves the keypad to it');
  await page.tap('main h2'); await sleep(100);
  check(await page.evaluate(() => !document.body.classList.contains('kp-open') && getComputedStyle(document.querySelector('main')).paddingBottom === '128px'), 'padding returns when closed');

  // --- Plates mode ---
  await openW(page, 0, 0);
  await digits(page, '185'); // box holds 185 (typed over 205)
  await toPlates(page);
  s = await st(page);
  eq([s.mode, s.plates, s.tot, s.bar, s.mult], ['plates', [45, 25], '185 lb', 'Bar: 45', '×2'], '185 = Bar 45 + 45 + 25 per side');
  eq(s.subs, ['+45/per side', '+35/per side', '+25/per side', '+10/per side', '+5/per side', '+2.5/per side'], 'six lb plate buttons, labelled per side');
  check(Math.abs(s.h - h123) < 1, 'both modes have the same height (' + s.h + ' vs ' + h123 + ')');
  await addPl(page, 45);
  s = await st(page); eq([s.plates, s.tot, s.val, s.w], [[45, 45, 25], '275 lb', '275', 275], '+45 in ×2 adds 90 lb, written to the set');
  await tapKp(page, '#kpSleeve .kp-pl:first-child'); await sleep(40);
  s = await st(page); eq([s.plates, s.tot, s.w], [[45, 25], '185 lb', 185], 'tapping a plate on the barbell removes it (-90)');
  await tapKp(page, '[data-kp="mult"]');
  s = await st(page); eq([s.mult, s.tot, s.subs[0]], ['×1', '185 lb', '+45/single'], '×1 keeps the weight and relabels buttons "single"');
  await addPl(page, 45);
  s = await st(page); eq([s.tot, s.w], ['230 lb', 230], '+45 in ×1 adds a single plate');
  await tapKp(page, '#kpSleeve .kp-pl:last-child'); await sleep(40);
  s = await st(page); eq(s.w, 225, 'tapping the last plate in ×1 subtracts one plate (-5)');
  await tapKp(page, '[data-kp="mult"]'); await sleep(40);
  // Clear: bar only, then 0
  await tapKp(page, '.kp-ppl [data-kp="clear"]');
  s = await st(page); eq([s.plates, s.tot, s.w], [[], '45 lb', 45], 'Clear in Plates leaves just the bar');
  await tapKp(page, '.kp-ppl [data-kp="clear"]');
  s = await st(page); eq([s.tot, s.w], ['0 lb', 0], 'Clear again sets 0');
  await addPl(page, 25);
  s = await st(page); eq([s.plates, s.w], [[25], 95], 'adding to an empty bar: bar + 2×25 = 95');
  // Bar cycling and memory per exercise
  const seq = [];
  for (let i = 0; i < 5; i++) { await tapKp(page, '[data-kp="bar"]'); seq.push((await st(page)).bar); }
  eq(seq, ['Bar: 35', 'Bar: 25', 'Bar: 15', 'Bar: 0', 'Bar: 45'], 'Bar cycles 45 → 35 → 25 → 15 → 0 → 45');
  await tapKp(page, '[data-kp="bar"]');
  s = await st(page); eq([s.bar, s.tot, s.w], ['Bar: 35', '85 lb', 85], 'changing the bar changes the total (35 + 50)');
  await tapKp(page, '.kp-ppl [data-kp="done"]'); await sleep(100);
  await openW(page, 1, 0); await toPlates(page);
  s = await st(page, 1, 0); eq(s.bar, 'Bar: 45', 'a different exercise starts at Bar: 45');
  eq(s.plates.reduce((a, b) => a + b, 0) * 2 + 45, 80, 'shoulder press (80 after the stepper) decomposes to bar + plates (' + s.plates + ')');
  await page.tap('main h2'); await sleep(100);
  await openW(page, 0, 0); await toPlates(page);
  s = await st(page); eq(s.bar, 'Bar: 35', 'Bench Press remembers Bar: 35 next time');
  check(await page.evaluate(() => /bench press/.test(localStorage.getItem('simplelift_bars'))), 'bar choice is stored per exercise in localStorage');
  // odd weight: plates cannot make it exactly, the rest is kept and shown
  await to123(page); await digits(page, '187'); await toPlates(page);
  s = await st(page); check(s.tot === '187 lb' && /\+/.test(await page.evaluate(() => document.querySelector('#kpSleeve .kp-ex')?.textContent || '')), '187 keeps the 2 lb leftover (' + s.plates + ' + extra) instead of changing it');
  await to123(page);
  s = await st(page); eq([s.mode, s.read], ['123', '187'], 'switching back to 123 keeps the weight');
  await tapKp(page, '.kp-p123 [data-kp="done"]'); await sleep(100);

  // --- screenshots ---
  const dir = artifactDir('plate-keypad');
  await seed(page); await page.reload({waitUntil: 'networkidle2'}); await startWorkout(page);
  await openW(page); await sleep(500);
  await page.screenshot({path: path.join(dir, 'live-123.png')});
  await toPlates(page); await sleep(150);
  await page.screenshot({path: path.join(dir, 'live-plates.png')});
  await page.tap('main h2'); await sleep(100);

  // a heavy bar still fits the sleeve window
  await openW(page); await digits(page, '765'); await toPlates(page);
  s = await st(page);
  check(s.plates.length >= 8 && await page.evaluate(() => { const b = document.querySelector('.kp-bb'), l = document.querySelector('#kpSleeve .kp-pl:last-child').getBoundingClientRect(); return l.right <= b.getBoundingClientRect().right + 1; }), 'a loaded bar of ' + s.plates.length + ' plates (765 lb) stays inside the sleeve window');
  await page.screenshot({path: path.join(dir, 'live-plates-heavy.png')});
  await page.tap('main h2'); await sleep(100);

  // --- kg ---
  await seed(page, 'kg');
  await page.evaluate(() => { Store.db.plans[0].days[0].exercises[0].weight = 100; Store.save(); });
  await page.reload({waitUntil: 'networkidle2'}); await startWorkout(page);
  await openW(page); await toPlates(page);
  s = await st(page);
  eq([s.bar, s.plates, s.tot], ['Bar: 20', [25, 15], '100 kg'], 'kg: 100 = Bar 20 + 25 + 15 per side');
  eq(s.subs, ['+25/per side', '+20/per side', '+15/per side', '+10/per side', '+5/per side', '+2.5/per side'], 'kg plate buttons');
  const kseq = [];
  for (let i = 0; i < 4; i++) { await tapKp(page, '[data-kp="bar"]'); kseq.push((await st(page)).bar); }
  eq(kseq, ['Bar: 15', 'Bar: 10', 'Bar: 0', 'Bar: 20'], 'kg bar cycles 20 → 15 → 10 → 0 → 20');
  await addPl(page, 20);
  s = await st(page); eq([s.tot, s.w], ['140 kg', 140], '+20 kg ×2 adds 40 kg');
  eq(await page.evaluate(() => Keypad.decompose(100, 20, 2, Keypad.PLATES.kg)), {plates: [25, 15], extra: 0}, 'decompose kg');
  eq(await page.evaluate(() => Keypad.decompose(185, 45, 2, Keypad.PLATES.lb)), {plates: [45, 25], extra: 0}, 'decompose lb');
  eq(await page.evaluate(() => Keypad.decompose(30, 45, 2, Keypad.PLATES.lb)), {plates: [], extra: -15}, 'decompose below the bar');

  // --- theme: None (black) keeps it opaque ---
  await page.evaluate(() => document.body.classList.add('theme-black'));
  const blk = await page.evaluate(() => getComputedStyle(document.getElementById('slkp')).backgroundColor);
  check(!/rgba/.test(blk) || /,\s*1\)/.test(blk), 'black theme: keypad stays opaque (' + blk + ')');
  await page.screenshot({path: path.join(dir, 'live-plates-black.png')});

  check(!errors.length, 'no console or page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); server.close();
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('all keypad checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
