// v46: darker Blue is the default dark theme; the appearance update removes stored backgrounds,
// and Settings is five user-facing groups. Run: node test/theme-v46.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath, pipeFile} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('theme-v46');
const PORT = 8782;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LANGS = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'tr', 'pl', 'zh', 'ja', 'ko', 'ar', 'hi', 'id'];
const KEYS = ['bg.blue', 'sec.customize', 'sec.customizeHint', 'sec.workHint', 'sec.accountHint', 'sec.devices', 'sec.devicesHint', 'sec.dataSupport', 'sec.dataSupportHint'];

const ver = read('config.js').match(/APP_VERSION='(\d+)'/)[1];
const cache = read('sw.js').match(/const C='simplelift-v(\d+)'/)[1];
check(+ver >= 46 && cache === ver, 'APP_VERSION and the service worker cache match (v' + ver + ', at least v46)');
for (const l of LANGS) {
  const s = read(l === 'en' ? 'i18n.js' : `lang-${l}.js`);
  const missing = KEYS.filter(k => !new RegExp('"' + k.replace('.', '\\.') + '": "').test(s));
  check(!missing.length, `${l}: Blue and Settings group strings present` + (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''));
}
const css = read('style.css');
check(/--grad-blue:/.test(css) && /#163082/.test(css) && /--grad-black:/.test(css) && /body\.theme-black/.test(css), 'stylesheet has the darker Blue default and the black None theme');
check(!/#1d3fb0|#1a4bdb|#16115c|#0b0620/.test(css + read('index.html') + read('manifest.json') + read('delete.html')), 'old Theme B blue stops are gone from the default theme, theme-color, manifest and delete page');
check(/#0a0828/.test(read('index.html')) && /#0a0828/.test(read('manifest.json')), 'theme-color and manifest use the darker blue');
check(/data-act="setSec"/.test(read('app-views.js')) && /setSec-\$\{k\}/.test(read('app-views.js')), 'Settings is a list of groups that open subpages');
check(/function dropBg/.test(read('store.js')) && !/bgSettings|setBg\(/.test(read('app-workout.js')), 'stored backgrounds are dropped on load and the background picker code is gone');
check(!/\.seg\.modes\.stick\s*\{/.test(css) && !/\.sessfoot\{[^}]*position:\s*sticky/.test(css) && !/stick'\s*\?/.test(read('app-workout.js')), 'the workout check-mode row and Finish bar are not sticky');


const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res);
});

const PLAN = {id:'p1', name:'PPL', created:1, next:0, days:[{id:'d1', name:'Push', rest:false, color:'#3dcf97', exercises:[
  {id:'e1', name:'Bench Press', sets:3, repMin:6, repMax:8, weight:155, rest:120, note:''},
  {id:'e2', name:'Overhead Press', sets:3, repMin:8, repMax:10, weight:95, rest:90, note:''}
]}]};

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-v46-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  const errs = [];
  async function open(seed) {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, seed) => {
      localStorage.clear();
      localStorage.setItem('simplelift_lang', 'en');
      localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      const settings = Object.assign({units: 'lb', unitsChosen: true}, seed.settings || {});
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings, plans: [plan], activePlanId: 'p1', history: [], active: null, updatedAt: 1}));
    }, PLAN, seed);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    await sleep(250);
    return page;
  }

  // New install: Dark (the dark blue gradient) and the mint accent.
  {
    const page = await open({settings: {}});
    const st = await page.evaluate(() => ({bg: 'bg' in Store.db.settings, theme: document.documentElement.dataset.theme, accent: document.documentElement.dataset.accent,
      black: document.body.classList.contains('theme-black'), hasbg: document.body.classList.contains('hasbg'), grad: getComputedStyle(document.body).getPropertyValue('--grad')}));
    check(!st.bg && st.theme === 'dark' && st.accent === 'mint' && !st.black && !st.hasbg && /#163082/.test(st.grad), 'a new install is Dark with the darker blue gradient and the mint accent');
    await page.close();
  }

  // Users who had a background preset, the black None option or a photo are moved to the plain dark blue gradient.
  for (const [label, settings] of [['legacy kind none', {bg: {kind: 'none', dim: .45}}], ['chosen None', {themeVer: 46, bg: {kind: 'none', dim: .45}}], ['preset', {themeVer: 46, bg: {kind: 'preset', id: 'ocean', dim: .45}}], ['photo', {themeVer: 46, bg: {kind: 'custom', dim: .45}}]]) {
    const page = await open({settings});
    const st = await page.evaluate(() => ({bg: 'bg' in Store.db.settings, stored: JSON.parse(localStorage.getItem('simplelift_v1')).settings.bg, theme: document.documentElement.dataset.theme,
      black: document.body.classList.contains('theme-black'), hasbg: document.body.classList.contains('hasbg'), grad: getComputedStyle(document.body).getPropertyValue('--grad')}));
    check(!st.bg && st.stored === undefined && st.theme === 'dark' && !st.black && !st.hasbg && /#163082/.test(st.grad), 'a stored ' + label + ' background is removed and falls back to the dark blue gradient');
    await page.close();
  }

  // Customize: no background picker; Appearance and Accent colour instead.
  {
    const page = await open({settings: {}});
    await page.click('#tabs button[data-tab="settings"]');
    await page.waitForSelector('#setSec-customize');
    const groups = await page.$$eval('.setsec', els => els.map(e => ({id: e.id, title: e.querySelector('h3').textContent})));
    check(groups.map(g => g.id).join() === 'setSec-customize,setSec-workout,setSec-account,setSec-devices,setSec-data,setRate,setManageSub,setRestore,setShare', 'Settings lists five groups: Customize, Workout, Account, Devices, Data & support, then Rate and Share');
    check(groups[0].title === 'Customize' && groups[2].title === 'Account' && groups[4].title === 'Data & support', 'group titles are user-facing: ' + groups.map(g => g.title).join(' / '));
    check(!(await page.$('#keepAwakeCard')) && !(await page.$('#langCard')), 'the Settings home does not dump every card on one page');
    await page.click('#setSec-customize');
    await page.waitForSelector('#appearanceCard');
    check(await page.$eval('#title', el => el.textContent) === 'Customize', 'the Customize subpage uses that title');
    const ui = await page.evaluate(() => ({bg: document.querySelectorAll('.bggrid,.bgopt,#dim,#bgFile').length,
      modes: [...document.querySelectorAll('.ap-seg [data-act="setAppearance"]')].map(b => b.textContent + ':' + b.getAttribute('aria-checked')).join(),
      accents: [...document.querySelectorAll('.ap-swatch')].map(b => b.dataset.v + ':' + b.getAttribute('aria-checked')).join(),
      units: !!document.querySelector('[data-act="units"]'), lang: !!document.querySelector('#langCard')}));
    check(ui.bg === 0, 'the background presets, photo and dim slider are gone');
    check(ui.modes === 'Dark:true,Light:false,Match phone:false', 'Appearance offers Dark (default), Light and Match phone: ' + ui.modes);
    check(ui.accents === 'mint:true,blue:false,purple:false,orange:false,red:false,pink:false', 'Accent colour offers six swatches, mint selected: ' + ui.accents);
    check(ui.units && ui.lang, 'Customize still has Language and Units');
    await page.click('[data-act="setAppearance"][data-v="light"]');
    await sleep(200);
    let st = await page.evaluate(() => ({theme: document.documentElement.dataset.theme, saved: localStorage.getItem('simplelift_appearance'), bg: getComputedStyle(document.body, '::before').backgroundColor}));
    check(st.theme === 'light' && st.saved === 'light', 'choosing Light switches the theme and saves it');
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    st = await page.evaluate(() => ({theme: document.documentElement.dataset.theme}));
    check(st.theme === 'light', 'Light is still on after a reload');
    await page.evaluate(() => { go('settings', {sec: 'customize'}); });
    await page.waitForSelector('[data-act="setAppearance"][data-v="dark"]');
    await page.click('[data-act="setAppearance"][data-v="dark"]');
    await sleep(200);
    st = await page.evaluate(() => ({theme: document.documentElement.dataset.theme, grad: getComputedStyle(document.body).getPropertyValue('--grad')}));
    check(st.theme === 'dark' && /#163082/.test(st.grad), 'choosing Dark brings back the dark blue gradient');
    await page.close();
  }

  // Other groups still contain the existing cards, nothing new invented.
  {
    const page = await open({settings: {}});
    await page.click('#tabs button[data-tab="settings"]');
    await page.waitForSelector('#setSec-workout');
    await page.click('#setSec-workout');
    await page.waitForSelector('#keepAwakeCard');
    check(!!(await page.$('#restCard')) && !!(await page.$('#keepAwakeCard')) && !(await page.$('#langCard')), 'Workout has copy-weight, keep-awake and rest alerts, not appearance');
    await page.click('#back');
    await page.waitForSelector('#setSec-account');
    await page.click('#setSec-account');
    await page.waitForFunction(() => /Account/i.test(document.querySelector('#title').textContent));
    check(!!(await page.$('[data-act="account"]')) || /Sign in|Sign up|Account/i.test(await page.$eval('#view', el => el.textContent)), 'Account still has sign-in');
    await page.click('#back');
    await page.waitForSelector('#setSec-devices');
    await page.click('#setSec-devices');
    await page.waitForSelector('#watchCard [data-act="pair"]');
    check(true, 'Devices still has Pair a watch');
    await page.click('#back');
    await page.waitForSelector('#setSec-data');
    await page.click('#setSec-data');
    await page.waitForSelector('#legalCard');
    const dataTxt = await page.evaluate(() => ({export: !document.querySelector('[data-act="export"]') && !document.querySelector('[data-act="import"]') && !!document.querySelector('[data-act="reset"]'), mail: !!document.querySelector('a[href^="mailto:"]'), err: !!document.querySelector('#errlog')}));
    check(dataTxt.export && dataTxt.mail && dataTxt.err, 'Data & support has reset (no backup export/restore), support/legal, and the error log');
    await page.close();
  }

  check(errs.length === 0, 'no page errors (' + errs.join(' | ') + ')');
  await browser.close();
  server.close();
}

main().then(() => { if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); } console.log('theme-v46: all checks passed'); }).catch(e => { console.error(e); process.exit(1); });
