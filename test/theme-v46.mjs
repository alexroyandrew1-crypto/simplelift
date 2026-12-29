// v46: darker Blue is the default theme, None is black, legacy kind "none" migrates to Blue,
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
check(/THEME_VER=46/.test(read('app-workout.js')) && /kind:'blue'/.test(read('app-workout.js')), 'legacy kind none is migrated to blue at themeVer 46');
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

  // New install (no bg): default is Blue.
  {
    const page = await open({settings: {}});
    const st = await page.evaluate(() => {
      const b = Store.db.settings.bg, ver = Store.db.settings.themeVer;
      const grad = getComputedStyle(document.body).getPropertyValue('--grad');
      return {kind: b && b.kind, ver, black: document.body.classList.contains('theme-black'), hasbg: document.body.classList.contains('hasbg'), grad};
    });
    check(st.kind === 'blue' && st.ver === 46 && !st.black && !st.hasbg && /#163082/.test(st.grad), 'a new install defaults to Blue (kind blue, themeVer 46, darker blue gradient)');
    await page.close();
  }

  // Legacy kind none, no themeVer: keep seeing Blue.
  {
    const page = await open({settings: {bg: {kind: 'none', dim: .45}}});
    const st = await page.evaluate(() => ({kind: Store.db.settings.bg.kind, ver: Store.db.settings.themeVer, black: document.body.classList.contains('theme-black'), grad: getComputedStyle(document.body).getPropertyValue('--grad')}));
    check(st.kind === 'blue' && st.ver === 46 && !st.black && /#163082/.test(st.grad), 'stored legacy kind none migrates to Blue once');
    await page.close();
  }

  // Already migrated user who picked None: stays black.
  {
    const page = await open({settings: {themeVer: 46, bg: {kind: 'none', dim: .45}}});
    const st = await page.evaluate(() => ({kind: Store.db.settings.bg.kind, ver: Store.db.settings.themeVer, black: document.body.classList.contains('theme-black'), grad: getComputedStyle(document.body).getPropertyValue('--grad')}));
    check(st.kind === 'none' && st.ver === 46 && st.black && /#0b0b0c/.test(st.grad), 'a newly chosen None stays black and is not migrated back to Blue');
    await page.close();
  }

  // Picking None from the default, then reloading, stays black.
  {
    const page = await open({settings: {}});
    await page.click('#tabs button[data-tab="settings"]');
    await page.waitForSelector('#setSec-customize');
    const groups = await page.$$eval('.setsec', els => els.map(e => ({id: e.id, title: e.querySelector('h3').textContent})));
    check(groups.map(g => g.id).join() === 'setSec-customize,setSec-workout,setSec-account,setSec-devices,setSec-data,setRate,setManageSub,setRestore,setShare', 'Settings lists five groups: Customize, Workout, Account, Devices, Data & support, then Rate and Share My Bench Pad');
    check(groups[0].title === 'Customize' && groups[2].title === 'Account' && groups[4].title === 'Data & support', 'group titles are user-facing: ' + groups.map(g => g.title).join(' / '));
    check(!(await page.$('#keepAwakeCard')) && !(await page.$('#langCard')), 'the Settings home does not dump every card on one page');
    await page.click('#setSec-customize');
    await page.waitForSelector('[data-act="bgBlue"]');
    check(await page.$eval('#title', el => el.textContent) === 'Customize', 'the Customize subpage uses that title');
    const on = await page.evaluate(() => ({blue: document.querySelector('[data-act="bgBlue"]').classList.contains('on'), none: document.querySelector('[data-act="bgNone"]').classList.contains('on')}));
    check(on.blue && !on.none, 'the picker selects Blue by default');
    await page.click('[data-act="bgNone"]');
    await sleep(200);
    let st = await page.evaluate(() => ({kind: Store.db.settings.bg.kind, black: document.body.classList.contains('theme-black')}));
    check(st.kind === 'none' && st.black, 'choosing None applies the black theme');
    const data = await page.evaluate(() => localStorage.getItem('simplelift_v1'));
    await page.evaluate(data => { localStorage.setItem('simplelift_v1', data); }, data);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#view') && document.querySelector('#view').children.length > 0);
    st = await page.evaluate(() => ({kind: Store.db.settings.bg.kind, ver: Store.db.settings.themeVer, black: document.body.classList.contains('theme-black')}));
    check(st.kind === 'none' && st.ver === 46 && st.black, 'None is still black after a reload');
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
