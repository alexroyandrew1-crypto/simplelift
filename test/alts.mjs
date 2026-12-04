// v42: exercise variants ("A or B") and your own alternates on the workout screen (Puppeteer).
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/alts.mjs   (screenshots go to ARTIFACTS_DIR/alts)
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
const ART = artifactDir('alts');
const PORT = 8773;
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
const COMBO = 'Dumbbell Upright Rows or Rear-Delt Flyes';
const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [{id: 'd1', name: 'Shoulders', rest: false, exercises: [
  {id: 'e1', name: COMBO, sets: 3, repMin: 10, repMax: 12, weight: 25, rest: 60, note: ''},
  {id: 'e2', name: 'Lateral Raise', sets: 3, repMin: 12, repMax: 15, weight: 15, rest: 60, note: ''}]}]};
// older history: the combined name at 30 lb, and Rear-Delt Flyes on their own at 17.5 lb
const HIST = [
  {id: 'h1', date: Date.UTC(2026, 10, 10), planId: 'p1', dayName: 'Shoulders', units: 'lb', exercises: [{name: COMBO, sets: [{w: 30, r: 10}, {w: 30, r: 10}, {w: 30, r: 9}]}]},
  {id: 'h2', date: Date.UTC(2026, 10, 17), planId: 'p1', dayName: 'Shoulders', units: 'lb', exercises: [{name: 'Rear-Delt Flyes', base: COMBO, sets: [{w: 17.5, r: 12}, {w: 17.5, r: 12}, {w: 17.5, r: 11}]}]}];

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-alt-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await browser.newPage();
    await page.setViewport({width: 412, height: 915, deviceScaleFactor: 2});
    page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); localStorage.setItem('simplelift_bgalert_asked', '1');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, HIST);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Today');
    await page.click('[data-act="start"]');
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    const card = () => page.evaluate(() => { const c = document.querySelector('.ex-card[data-ex="0"]'), e = Store.db.active.exercises[0];
      return {chips: [...c.querySelectorAll('.alttitle .chip')].map(b => ({t: b.textContent, on: b.getAttribute('aria-pressed') === 'true', bg: getComputedStyle(b).backgroundColor + getComputedStyle(b).backgroundImage})), ref: (b => b && getComputedStyle(b).backgroundColor + getComputedStyle(b).backgroundImage)(document.querySelector('.seg button[aria-pressed="true"]')), h3: !!c.querySelector('h3'), last: e.last, alt: e.alt || '', w: e.sets.map(s => s.w), meta: !!c.querySelector('.exmeta [data-act="restEdit"]')}; });
    let s = await card();
    check(!s.h3 && s.chips.map(c => c.t).join('|') === 'Dumbbell Upright Rows|Rear-Delt Flyes', 'an "A or B" exercise has no combined title: its options are the title row');
    check(s.alt === 'Rear-Delt Flyes' && s.chips[1].on && !s.chips[0].on, 'the option done last time is picked on load');
    // v45: both use the same lime-mint fill (button A). Compare the chip with the selected check-mode button.
    check(s.ref && /7CF5A8|4FE08A|124, 245, 168|79, 224, 138/i.test(s.chips[1].bg) && s.chips[1].bg === s.ref && s.chips[0].bg !== s.chips[1].bg, 'the picked option is green like the selected check-mode button');
    check(s.meta && s.last.startsWith('17.5×12') && s.w[0] === 17.5, 'reps/rest and Edit rest stay, and its own weights load ('+s.last+')');
    const meta = await page.evaluate(() => { const m = document.querySelector('.ex-card[data-ex="0"] .exmeta .mut'); const r = m.getBoundingClientRect(); return {ws: getComputedStyle(m).whiteSpace, h: r.height, text: m.textContent}; });
    check(meta.ws === 'nowrap' && meta.h <= 28 && /reps/.test(meta.text), 'reps/rest stays on one line next to Edit rest ('+meta.ws+', '+meta.h+'px)');
    check(await page.$$eval('.ex-card[data-ex="1"] h3', x => x.length) === 1 && await page.$$eval('.ex-card[data-ex="1"] .alttitle, .ex-card[data-ex="1"] .altchips', x => x.length) === 0, 'a single-name exercise keeps its title and has no chips');
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({path: path.join(ART, 'workout-variant-chips.png')});

    await page.evaluate(() => document.querySelector('.alttitle [data-v="Dumbbell Upright Rows"]').click());
    s = await card();
    check(s.alt === 'Dumbbell Upright Rows' && s.chips[0].on && !s.chips[1].on, 'tapping the other option switches to it');
    check(s.last.startsWith('30×10') && s.w.join() === '30,30,30', 'a variant with no history of its own falls back to the combined history (30 lb)');
    await page.evaluate(() => document.querySelector('.alttitle [data-v="Dumbbell Upright Rows"]').click());
    check((await card()).alt === 'Dumbbell Upright Rows', 'tapping the picked option again keeps it picked');
    await page.evaluate(() => document.querySelector('.alttitle [data-v="Rear-Delt Flyes"]').click());
    s = await card();
    check(s.alt === 'Rear-Delt Flyes' && s.last.startsWith('17.5×12') && s.w[0] === 17.5, 'Rear-Delt Flyes recalls its own last weights (17.5 lb)');
    await page.screenshot({path: path.join(ART, 'workout-variant-picked.png')});

    // Alternate page: add your own, use it, it starts fresh, it is remembered
    await page.evaluate(() => document.querySelector('[data-act="altOpen"][data-j="0"]').click());
    await page.waitForSelector('#altNew');
    check(await page.$eval('#title', x => x.textContent) === 'Alternate exercise', 'Alternate opens its own page');
    await page.type('#altNew', 'Cable Face Pull <img src=x onerror=window.__xss=1>');
    await page.evaluate(() => document.querySelector('[data-act="altAdd"]').click());
    await page.waitForSelector('[data-act="altDel"]');
    await page.type('#altNew', 'Reverse Pec Deck');
    await page.evaluate(() => document.querySelector('[data-act="altAdd"]').click());
    await page.type('#altNew', 'reverse pec deck');
    await page.evaluate(() => document.querySelector('[data-act="altAdd"]').click());
    s = await page.evaluate(() => ({list: Store.db.settings.exAlts['dumbbell upright rows or rear-delt flyes'], img: !!document.querySelector('.altrow img'), xss: window.__xss || 0, toast: document.querySelector('#toast').textContent}));
    check(s.list.length === 2 && s.list[1] === 'Reverse Pec Deck', 'your alternates are saved for this exercise, without duplicates');
    check(!s.img && !s.xss, 'alternate names are escaped');
    check(s.toast === 'That one is already on the list.', 'a duplicate explains itself');
    await page.screenshot({path: path.join(ART, 'alternate-page.png')});
    await page.evaluate(() => document.querySelector('[data-act="altUse"][data-v="Reverse Pec Deck"]').click());
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    s = await card();
    check(s.alt === 'Reverse Pec Deck' && s.chips.length === 4 && s.chips[3].on && !s.chips[1].on && s.last === '', 'Use picks it and returns; your alternate is a green title chip and starts with no Last line');
    // log it with a note
    await page.evaluate(() => { const a = Store.db.active, e = a.exercises[0];
      e.sets.forEach((x, k) => { x.w = 70; x.r = 12; x.done = true; }); e.sets[0].note = 'pec deck was free';
      a.exercises[1].sets.forEach(x => { x.w = 15; x.r = 12; x.done = true; }); Store.save(); render(); });
    s = await page.evaluate(() => JSON.stringify([Live.snap(), watchCode(Store.db.plans[0], 0)]));
    check(!s.includes('Reverse Pec Deck') && s.includes(COMBO), 'the watch snapshot and SL1 code keep the plan name');
    await page.screenshot({path: path.join(ART, 'workout-custom-alternate.png')});
    await page.evaluate(() => finishWorkout());
    await page.waitForFunction(() => Store.db.history.length === 3);
    s = await page.evaluate(() => Store.db.history.find(h => !['h1', 'h2'].includes(h.id)).exercises[0]);
    check(s.name === 'Reverse Pec Deck' && s.base === 'Dumbbell Upright Rows or Rear-Delt Flyes' && s.sets[0].note === 'pec deck was free', 'history records the alternate actually done, its plan exercise and the note');
    s = await page.evaluate(() => ({pin: pinSeries('Reverse Pec Deck').length, names: historyExNames()}));
    check(s.pin === 1 && s.names.includes('Reverse Pec Deck'), 'the alternate can be pinned and charted on its own');

    // next workout: the alternate is still offered, and recalls 70 lb
    await page.evaluate(() => { Store.db.plans[0].next = 0; Store.save(); tab('home'); });
    await page.waitForSelector('[data-act="start"]');
    // click in the page: the "saved" toast from finishing can sit over the button on slow CI runners
    await page.evaluate(() => document.querySelector('[data-act="start"]').click());
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    s = await card();
    check(s.alt === 'Reverse Pec Deck' && s.chips[3].on, 'next workout opens on the alternate used last time');
    check(s.last.startsWith('70×12') && s.w[0] >= 70 && s.w[0] <= 75, 'next time your alternate recalls its own weights and progression ('+s.w[0]+')');
    // remove it while picked: back to the plan exercise
    await page.evaluate(() => document.querySelector('[data-act="altOpen"][data-j="0"]').click());
    await page.waitForSelector('#altNew');
    await page.evaluate(() => document.querySelector('[data-act="altDel"][data-v="Reverse Pec Deck"]').click());
    s = await page.evaluate(() => ({list: Store.db.settings.exAlts['dumbbell upright rows or rear-delt flyes'], alt: Store.db.active.exercises[0].alt || ''}));
    check(s.list.length === 1 && s.alt === 'Dumbbell Upright Rows', 'Remove forgets the alternate and goes back to the first option');
    // Mid-workout: adding an alternate to a single-name exercise uses the same title chips, immediately
    const SINGLE = {id: 'p1', name: 'Push', created: 1, next: 0, days: [{id: 'd1', name: 'Push', rest: false, exercises: [
      {id: 'e1', name: 'Barbell Bench Press', sets: 4, repMin: 5, repMax: 8, weight: 145, rest: 120, note: ''}]}]};
    const SINGLE_HIST = [{id: 'hb', date: Date.UTC(2026, 10, 20), planId: 'p1', dayName: 'Push', units: 'lb', exercises: [{name: 'Barbell Bench Press', sets: [{w: 145, r: 5}, {w: 145, r: 5}, {w: 145, r: 4}]}]}];
    await page.evaluate((plan, hist) => {
      const d = Store.db;
      d.plans = [plan]; d.activePlanId = 'p1'; d.history = hist; d.active = null;
      d.settings.exAlts = {}; d.settings.exAltLast = {};
      Store.save();
      stack = []; route = {v: 'home', p: {}};
      render();
    }, SINGLE, SINGLE_HIST);
    await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Today' && document.querySelector('[data-act="start"]'));
    await page.click('[data-act="start"]');
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    s = await page.evaluate(() => { const c = document.querySelector('.ex-card[data-ex="0"]');
      return {h3: (c.querySelector('h3')||{}).textContent||'', chips: c.querySelectorAll('.alttitle .chip, .altchips .chip').length}; });
    check(s.h3 === 'Barbell Bench Press' && s.chips === 0, 'a lone exercise still uses a plain title until you add an alternate');
    await page.evaluate(() => document.querySelector('[data-act="altOpen"][data-j="0"]').click());
    await page.waitForSelector('#altNew');
    await page.type('#altNew', 'Seated bench press');
    await page.evaluate(() => document.querySelector('[data-act="altAdd"]').click());
    await page.waitForSelector('[data-act="altDel"]');
    await page.evaluate(() => document.querySelector('[data-act="altUse"][data-v="Seated bench press"]').click());
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    s = await page.evaluate(() => { const c = document.querySelector('.ex-card[data-ex="0"]'), e = Store.db.active.exercises[0];
      const chips = [...c.querySelectorAll('.alttitle .chip')].map(b => ({t: b.textContent, on: b.getAttribute('aria-pressed') === 'true'}));
      const mut = c.querySelector('.exmeta .mut');
      return {h3: !!c.querySelector('h3'), altchips: !!c.querySelector('.altchips'), hasalt: c.querySelector('.exhead').classList.contains('hasalt'),
        chips, last: e.last || '', alt: e.alt || '', wrap: getComputedStyle(mut).whiteSpace, metaH: mut.getBoundingClientRect().height}; });
    check(!s.h3 && s.hasalt && !s.altchips && s.chips.map(c => c.t).join('|') === 'Barbell Bench Press|Seated bench press', 'adding an alternate mid-workout drops the heading and uses title chips immediately');
    check(s.alt === 'Seated bench press' && s.chips[1].on && !s.chips[0].on && s.last === '', 'Use selects the new alternate; Last and history follow it (fresh, so no Last line)');
    check(s.wrap === 'nowrap' && s.metaH <= 28, 'reps/rest still stays on one line after the card switches to title chips');
    await page.evaluate(() => document.querySelector('.alttitle [data-v="Barbell Bench Press"]').click());
    s = await page.evaluate(() => { const e = Store.db.active.exercises[0], c = document.querySelector('.ex-card[data-ex="0"]');
      return {now: e.alt || e.name, last: e.last || '', on: [...c.querySelectorAll('.alttitle .chip')].map(b => b.getAttribute('aria-pressed')), h3: !!c.querySelector('h3')}; });
    check(!s.h3 && s.now === 'Barbell Bench Press' && s.on.join() === 'true,false' && s.last.startsWith('145×5'), 'tapping the plan-name chip makes it green and recalls its Last line');
    await page.evaluate(() => document.querySelector('.alttitle [data-v="Barbell Bench Press"]').click());
    check((await page.evaluate(() => (Store.db.active.exercises[0].alt || Store.db.active.exercises[0].name))) === 'Barbell Bench Press', 'tapping the picked title chip again keeps it picked');
    await page.evaluate(() => render());
    check(await page.evaluate(() => !document.querySelector('.ex-card[data-ex="0"] h3') && document.querySelectorAll('.ex-card[data-ex="0"] .alttitle .chip').length === 2 && !document.querySelector('.ex-card[data-ex="0"] .altchips')), 'a re-render (watch sync / live) keeps the title-chip card');

    // RTL layout
    await page.evaluate(() => { return I18N.choose('ar').then(() => render()); });
    await sleep(300);
    await page.screenshot({path: path.join(ART, 'workout-variant-chips-rtl.png')});
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('alternates ok');
}
main().catch(e => { console.error(e); process.exit(1); });
