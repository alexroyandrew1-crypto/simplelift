// Appearance: Dark (default dark blue gradient) | Light | Match phone, six accent colours,
// migration of stored backgrounds, and the native status bar bridge. 390x844 @ 2x.
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath, legalVersion} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = process.env.SHOTS_DIR || artifactDir('appearance');
const PORT = 8797;
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

const PLAN = {id:'p1', name:'Push Pull Legs', created:1, next:0, days:[
  {id:'d1', name:'Push', rest:false, exercises:[{id:'e1', name:'Bench Press', sets:3, repMin:6, repMax:8, weight:185, rest:120, note:''}]},
  {id:'d2', name:'Pull', rest:false, exercises:[{id:'e2', name:'Barbell Row', sets:3, repMin:8, repMax:10, weight:155, rest:90, note:''}]}]};

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-appearance-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  const errs = [];
  const LV = legalVersion(ROOT);
  async function open({scheme = 'dark', native = false, ls = {}} = {}) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: scheme}]);
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument((native, ls, LV, PLAN) => {
      if (!localStorage.getItem('simplelift_v1')) {
        localStorage.setItem('simplelift_auth', JSON.stringify({token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid'}));
        localStorage.setItem('simplelift_owner', 'tester@example.test');
        localStorage.setItem('simplelift_lang', 'en');
        localStorage.setItem('simplelift_lang_toast', 'en');
        localStorage.setItem('simplelift_terms', JSON.stringify({v: LV, at: new Date().toISOString()}));
        localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [PLAN], activePlanId: 'p1', history: [], active: null, updatedAt: 1}));
        for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
      }
      window.fetch = async () => new Response('{}', {status: 200});
      if (native) {
        window.__native = [];
        window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {Appearance: {setTheme: async o => { window.__native.push(o.theme); return {}; }}}};
      }
    }, native, ls, LV, PLAN);
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    await sleep(300);
    return page;
  }
  const state = page => page.evaluate(() => ({theme: document.documentElement.dataset.theme, accent: document.documentElement.dataset.accent,
    scheme: document.documentElement.style.colorScheme, meta: document.querySelector('meta[name="theme-color"]').content,
    acc: getComputedStyle(document.documentElement).getPropertyValue('--acc').trim(), native: window.__native || null}));
  async function customize(page) { await page.evaluate(() => { stack = []; route = {v: 'settings', p: {sec: 'customize'}}; afterNav(); }); await page.waitForSelector('#appearanceCard'); await sleep(150); }
  const sel = (act, v) => '[data-act="' + act + '"][data-v="' + v + '"]';

  try {
    let page = await open({native: true});
    let st = await state(page);
    check(st.theme === 'dark' && st.accent === 'mint' && st.meta === '#0a0828', 'default is Dark with the mint accent');
    check(st.native && st.native.at(-1) === 'dark', 'native bars are told the resolved dark theme on launch');

    await customize(page);
    await page.evaluate(s => document.querySelector(s).click(), sel('setAppearance', 'light'));

    await sleep(200);
    st = await state(page);
    check(st.theme === 'light' && st.scheme === 'light' && st.meta === '#f6f7f9', 'Light sets data-theme, color-scheme and theme-color');
    check(st.native.at(-1) === 'light', 'native bars follow Light');
    check(await page.evaluate(() => localStorage.getItem('simplelift_appearance')) === 'light', 'Light is saved on this device');

    const lightAcc = {};
    for (const a of ['mint', 'blue', 'purple', 'orange', 'red', 'pink']) {
      await page.evaluate(s => document.querySelector(s).click(), sel('setAccent', a));
      await sleep(120);
      st = await state(page);
      lightAcc[a] = st.acc.toLowerCase();
      const on = await page.$eval(sel('setAccent', a), b => b.getAttribute('aria-checked'));
      check(st.accent === a && on === 'true', 'light: accent ' + a + ' is selected (' + st.acc + ')');
    }
    check(new Set(Object.values(lightAcc)).size === 6, 'light: the six accents resolve to six different colours ' + JSON.stringify(lightAcc));
    check(lightAcc.mint === '#077653', 'light: mint uses the darker #077653');
    await page.screenshot({path: path.join(ART, 'customize-light.png')});

    await page.evaluate(s => document.querySelector(s).click(), sel('setAppearance', 'dark'));
    await sleep(150);
    const darkAcc = {};
    for (const a of ['mint', 'blue', 'purple', 'orange', 'red', 'pink']) {
      await page.evaluate(s => document.querySelector(s).click(), sel('setAccent', a));
      await sleep(120);
      darkAcc[a] = (await state(page)).acc.toLowerCase();
    }
    check(new Set(Object.values(darkAcc)).size === 6, 'dark: the six accents resolve to six different colours ' + JSON.stringify(darkAcc));
    check(darkAcc.mint === '#5ee8b2', 'dark: mint stays #5ee8b2');
    await page.screenshot({path: path.join(ART, 'customize-dark.png')});
    await page.close();

    page = await open({scheme: 'light', native: true, ls: {simplelift_appearance: 'system'}});
    st = await state(page);
       check(st.theme === 'light' && st.native.at(-1) === 'light', 'Match phone uses Light when the phone is light');
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
    await sleep(200);
    st = await state(page);
    check(st.theme === 'dark' && st.native.at(-1) === 'dark', 'Match phone follows the phone switching to dark');
    await page.close();

    page = await open({scheme: 'light', ls: {simplelift_appearance: 'dark'}});
    st = await state(page);
    check(st.theme === 'dark', 'an explicit Dark choice ignores a light phone');
    await page.close();

    page = await open({ls: {simplelift_bg_img: 'data:image/jpeg;base64,/9j/AAAA'}});
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('simplelift_v1')); d.settings.bg = {kind: 'custom', dim: .45}; localStorage.setItem('simplelift_v1', JSON.stringify(d)); });
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    await sleep(300);
    st = await page.evaluate(() => ({bg: 'bg' in JSON.parse(localStorage.getItem('simplelift_v1')).settings, img: localStorage.getItem('simplelift_bg_img'), hasbg: document.body.classList.contains('hasbg'), theme: document.documentElement.dataset.theme}));
    check(!st.bg && st.img === null && !st.hasbg && st.theme === 'dark', 'a stored photo background is removed and the app falls back to the dark blue gradient');
    await page.close();

    check(/'appearance\.js'/.test(read('sw.js')), 'the service worker caches appearance.js');
    check(errs.length === 0, 'no page errors (' + errs.join(' | ') + ')');
  } finally { await browser.close(); server.close(); }
}
main().then(() => { if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); } console.log('appearance: all checks passed'); }).catch(e => { console.error(e); process.exit(1); });
