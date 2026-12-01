// v43: no doubled navigation or settings rows on any main screen (Puppeteer, phone viewport).
// Guards against: the Today tile row that repeated the bottom tabs, two "rest starts" rows, and duplicate element IDs.
// Run: npm install && node test/no-dupes.mjs   (screenshots go to ARTIFACTS_DIR/no-dupes)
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
const ART = artifactDir('no-dupes');
const PORT = 8774;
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
const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [
    {id: 'e0', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 185, rest: 120, note: ''},
    {id: 'e1', name: COMBO, sets: 3, repMin: 10, repMax: 12, weight: 25, rest: 60, note: ''}]},
  {id: 'd2', name: 'Pull', rest: false, exercises: [{id: 'e3', name: 'Barbell Row', sets: 3, repMin: 8, repMax: 10, weight: 135, rest: 90, note: ''}]}]};
const HIST = [0, 1, 2].map(i => ({id: 'h' + i, date: Date.UTC(2026, 10, 1 + i * 7), planId: 'p1', dayName: 'Push', units: 'lb',
  exercises: [{name: 'Bench Press', sets: [{w: 175 + i * 5, r: 8}, {w: 175 + i * 5, r: 7}]}]}));

// Everything a person can see and tap, so a doubled control shows up however it got there.
const audit = () => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const ids = {}; document.querySelectorAll('[id]').forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; });
  const tabNames = [...document.querySelectorAll('#tabs [data-tab]')].map(b => b.textContent.trim());
  // a button in the page that only repeats a bottom tab (same name) is a duplicate menu
  const view = [...document.querySelectorAll('#view button, #view a')].filter(vis).map(b => b.textContent.replace(/\s+/g, ' ').trim());
  const rows = [...document.querySelectorAll('#view .rtrow')].filter(vis).map(r => r.firstElementChild.textContent.trim());
  return {dupIds: Object.keys(ids).filter(k => ids[k] > 1), tabs: tabNames, navs: document.querySelectorAll('nav').length, headers: document.querySelectorAll('header').length,
    tabRepeats: view.filter(x => tabNames.includes(x)), rows, hubs: document.querySelectorAll('.hubs,.hub').length};
};

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-dup-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await browser.newPage();
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); localStorage.setItem('simplelift_bgalert_asked', '1');
      // older saved choices: start vibration on (settings) and start chime on (this phone)
      localStorage.setItem('simplelift_chime_start', '1'); localStorage.setItem('simplelift_chime_set', '1');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true, startBuzz: true, pins: ['Bench Press']}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, HIST);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Today');
    const screens = [
      ['today', () => tab('home')],
      ['plans', () => tab('plans')],
      ['plan-editor', () => document.querySelector('[data-act="edit"]').click()],
      ['day-editor', () => { document.querySelector('[data-act="openDay"]').click(); }],
      ['history', () => tab('history')],
      ['settings', () => tab('settings')],
      ['workout', () => { tab('home'); return new Promise(r => setTimeout(() => { document.querySelector('[data-act="start"]').click(); r(); }, 200)); }],
      ['today-active', () => tab('home')],
      ['alternate', () => document.querySelector('[data-act="altOpen"]').click()],
      ['pair', () => go('pair')]
    ];
    for (const [name, fn] of screens) {
      await page.evaluate(fn); await sleep(400);
      const a = await page.evaluate(audit);
      check(a.dupIds.length === 0, `${name}: no duplicate element IDs (${a.dupIds.join(', ')})`);
      check(a.navs === 1 && a.headers === 1 && a.tabs.join('|') === 'Today|Plans|History|Settings', `${name}: one header and one tab bar with four tabs`);
      check(a.hubs === 0 && a.tabRepeats.length === 0, `${name}: nothing on the page repeats a bottom tab (${a.tabRepeats.join(', ')})`);
      if (name === 'settings') {
        const n = a.rows.filter(x => /rest starts/i.test(x)).length;
        check(n === 1 && a.rows.join('|').startsWith('When rest starts|When rest ends|Alert when the app is closed'), 'settings: one "When rest starts" row, then rest ends, then the closed-app alert (' + a.rows.join(' / ') + ')');
        check(!a.rows.some(x => /set is logged/i.test(x)) && !(await page.$('#rtSetChime')), 'settings: the "Chime when a set is logged" row is gone');
        const chips = await page.$$eval('#rtStart .chip', b => b.map(x => x.textContent + ':' + x.getAttribute('aria-pressed')));
        check(chips.join() === 'Chime:true,Vibration:true', 'settings: rest starts has Chime and Vibration, both kept from the old saved choices (' + chips + ')');
        check(await page.$('#watchCard [data-act="pair"]') !== null, 'settings: Pair a watch is still in Settings > Watch');
        await page.evaluate(() => document.querySelector('#rtStart [data-act="startT"]').click()); await sleep(200);
        const s = await page.evaluate(() => ({buzz: !!Store.db.settings.startBuzz, chime: localStorage.getItem('simplelift_chime_start')}));
        check(!s.buzz && s.chime === '1', 'settings: Vibration toggles only the start vibration');
        await page.evaluate(() => document.querySelector('#restCard').scrollIntoView());
      }
      if (name === 'today') {
        const r = await page.evaluate(() => [...document.querySelectorAll('.exlist .lrow')].map(l => ({right: l.querySelector('.right').textContent.trim(), hint: l.querySelector('small.mut') ? l.querySelector('small.mut').textContent : '', green: !!l.querySelector('.dc-txt')})));
        check(r.length === 2 && r.every(x => !/lb|kg|per hand/.test(x.right) && !x.green), 'today: the plan list shows sets×reps with no green recommended weight (' + r.map(x => x.right).join(', ') + ')');
        check(r[0].hint === 'Repeat weight, aim for more reps', 'today: the grey progression hint stays (' + r[0].hint + ')');
      }
      if (name === 'workout') {
        const w = await page.evaluate(() => { const c = document.querySelector('.ex-card[data-ex="0"]'), h = c.querySelector('.sugg');
          return {txt: h ? h.textContent : '', color: h ? getComputedStyle(h).color : '', acc: getComputedStyle(document.body).getPropertyValue('--acc'), w: Store.db.active.exercises[0].sets.map(s => s.w), inp: c.querySelector('[data-bind$=".w"]').value}; });
        check(w.txt === 'Repeat weight, aim for more reps' && !/Recommended|lb/.test(w.txt), 'workout: only the progression hint shows, no recommended weight (' + w.txt + ')');
        check(!/61, 207, 151/.test(w.color), 'workout: the hint is not green (' + w.color + ')');
        check(w.w[0] === 185 && w.inp === '185', 'workout: the weight boxes still prefill with the suggested weight (' + w.w + ')');
        await page.evaluate(() => { window.__chimes = []; document.querySelector('[data-act="setDone"]').click(); });
        await sleep(300);
        const c = await page.evaluate(() => ({chimes: window.__chimes || [], key: localStorage.getItem('simplelift_chime_set')}));
        check(!c.chimes.includes('set') && c.key === null, 'workout: logging a set plays no set chime, and the old switch is cleared (' + c.chimes + ')');
        await page.evaluate(() => document.querySelector('[data-act="setDone"]').click()); await sleep(200);
      }
      await page.screenshot({path: path.join(ART, name + '.png')});
    }
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('no duplicates ok');
}
main().catch(e => { console.error(e); process.exit(1); });
