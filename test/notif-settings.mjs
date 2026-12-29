// v52: Android app, notifications blocked: Settings > Workout > Rest timer shows "Open phone settings",
// which opens the app's Android notification settings through the AppSettings plugin (older APKs: a hint toast).
// Coming back to the app re-checks the permission. All 16 languages have the new strings (lang files: before __ex).
// Run: node test/notif-settings.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8813;

const PLAN = {id: 'p1', name: 'Test Plan', created: 1, next: 0, days: [{id: 'd1', name: 'Push', rest: false, exercises: [
  {id: 'e1', name: 'Bench Press', sets: 3, repMin: 8, repMax: 10, weight: 135, rest: 120, note: ''}]}]};

let failed = 0;
function check(cond, msg) { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok:', msg); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

// opts: {native, platform, perm, plugin}
function fakeNative(o) {
  window.fetch = async () => new Response('{}', {status: 200});
  window.__perm = o.perm; window.__opened = 0; window.__appListeners = [];
  window.__vis = 'visible';
  Object.defineProperty(Document.prototype, 'visibilityState', {get() { return window.__vis; }, configurable: true});
  Object.defineProperty(Document.prototype, 'hidden', {get() { return window.__vis === 'hidden'; }, configurable: true});
  window.__setVis = v => { window.__vis = v; document.dispatchEvent(new Event('visibilitychange')); };
  if (!o.native) {
    class FakeNotification { static get permission() { return window.__perm; } static async requestPermission() { return window.__perm; } }
    Object.defineProperty(window, 'Notification', {value: FakeNotification, configurable: true, writable: true});
    return;
  }
  const LN = {
    schedule: async () => ({}), cancel: async () => ({}), createChannel: async () => ({}), removeAllDeliveredNotifications: async () => ({}),
    checkPermissions: async () => ({display: window.__perm}), requestPermissions: async () => ({display: window.__perm}),
  };
  window.Capacitor = {Plugins: {LocalNotifications: LN,
    App: {addListener: (n, f) => { window.__appListeners.push({n, f}); return {remove() {}}; }}}};
  if (o.plugin) window.Capacitor.Plugins.AppSettings = {openNotificationSettings: async () => { window.__opened++; return {}; }};
}

async function openSettingsScreen(browser, o) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.evaluateOnNewDocument(() => {
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument(fakeNative, o);
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate(plan => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    Store.reset();
    Object.assign(Store.db, {version: 1, settings: {units: 'lb', unitsChosen: true, themeVer: 46}, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1});
    Store.save();
  }, PLAN);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent), {timeout: 8000});
  await page.click('#tabs button[data-tab="settings"]');
  await page.waitForSelector('#setSec-workout');
  await page.click('#setSec-workout');
  await page.waitForSelector('#rtBg');
  await sleep(300);
  return page;
}
const state = page => page.evaluate(() => ({txt: document.querySelector('#rtBg').textContent,
  open: !!document.querySelector('[data-act="bgSettings"]'), label: (document.querySelector('[data-act="bgSettings"]') || {}).textContent || '',
  toggle: !!document.querySelector('#rtBg [data-act="bgT"]'), opened: window.__opened || 0,
  toast: (document.querySelector('#toast') || {}).textContent || ''}));

function languages() {
  const keys = ['bn.openSettings', 'bn.openSettingsHint'];
  const files = ['i18n.js', ...fs.readdirSync(ROOT).filter(f => /^lang-[a-z]{2}\.js$/.test(f))];
  const bad = [];
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const k of keys) {
      const i = s.indexOf('"' + k + '": "');
      if (i < 0) { bad.push(f + ' missing ' + k); continue; }
      if (f !== 'i18n.js' && i > s.indexOf('"__ex":')) bad.push(f + ' ' + k + ' after __ex');
      const v = s.slice(i + k.length + 5).split('"')[0];
      if (!v.trim() || (f !== 'i18n.js' && v === (k === 'bn.openSettings' ? 'Open phone settings' : ''))) bad.push(f + ' ' + k + ' untranslated');
    }
  }
  check(files.length === 16 && !bad.length, 'all 16 languages have the new strings, lang files before __ex' + (bad.length ? ' bad: ' + bad.join(', ') : ' (' + files.length + ' files)'));
}

async function main() {
  languages();
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-notifs-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']});
  try {
    // 1) Android app, blocked, plugin present
    let page = await openSettingsScreen(browser, {native: true, perm: 'denied', plugin: true});
    let st = await state(page);
    check(/blocked/.test(st.txt) && st.open && st.label === 'Open phone settings' && !st.toggle, 'Android app with notifications blocked shows "Open phone settings" (' + st.label + ')');
    await page.evaluate(() => document.querySelector('[data-act="bgSettings"]').click());
    await sleep(200);
    st = await state(page);
    check(st.opened === 1, 'tapping it calls AppSettings.openNotificationSettings()');
    // user allows notifications in the phone settings and comes back
    await page.evaluate(() => { window.__setVis('hidden'); window.__perm = 'granted'; window.__setVis('visible'); });
    await page.waitForSelector('#rtBg [data-act="bgT"]', {timeout: 3000}).catch(() => {});
    st = await state(page);
    check(st.toggle && !st.open && !/blocked/.test(st.txt), 'coming back after allowing notifications updates the row (toggle shown, button gone)');
    await page.close();

    // 2) Android app, blocked, older APK without the plugin: hint toast. Resume via Capacitor App appStateChange.
    page = await openSettingsScreen(browser, {native: true, perm: 'denied', plugin: false});
    st = await state(page);
    check(st.open, 'older APK without the plugin still shows the button');
    await page.evaluate(() => document.querySelector('[data-act="bgSettings"]').click());
    await sleep(200);
    st = await state(page);
    check(/Phone Settings.*Apps.*My Bench Pad.*Notifications/.test(st.toast), 'without the plugin a hint toast says where to go (' + st.toast + ')');
    await page.evaluate(() => { window.__perm = 'granted'; window.__appListeners.filter(l => l.n === 'appStateChange').forEach(l => l.f({isActive: true})); });
    await page.waitForSelector('#rtBg [data-act="bgT"]', {timeout: 3000}).catch(() => {});
    st = await state(page);
    check(st.toggle && !st.open, 'Capacitor resume (appStateChange) re-checks the permission');
    await page.close();

    // 3) Android app, notifications allowed: no button
    page = await openSettingsScreen(browser, {native: true, perm: 'granted', plugin: true});
    st = await state(page);
    check(st.toggle && !st.open, 'Android app with notifications allowed shows the toggle and no settings button');
    await page.close();

    // 4) Browser, blocked: no button (cannot open phone settings)
    page = await openSettingsScreen(browser, {native: false, perm: 'denied'});
    st = await state(page);
    check(/blocked/.test(st.txt) && !st.open, 'browser with notifications blocked shows no phone settings button');
    await page.close();
  } finally {
    await browser.close(); server.close();
  }
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('notif-settings: all checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
