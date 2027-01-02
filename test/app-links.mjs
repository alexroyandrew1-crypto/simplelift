// v50: Rate / Share My Bench Pad in Settings, and the Android Back exit confirmation (fake Capacitor plugins, Puppeteer).
// Run: node test/app-links.mjs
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
const PORT = 8796;

const PLAN = {
  id: 'p1', name: 'Push Pull Legs', created: 1, next: 0,
  days: [{id: 'd1', name: 'Push', rest: false, color: '#3dcf97', exercises: [
    {id: 'e1', name: 'Barbell Bench Press', sets: 4, repMin: 5, repMax: 8, weight: 185, rest: 150, note: ''},
    {id: 'e2', name: 'Shoulder Press', sets: 3, repMin: 8, repMax: 10, weight: 75, rest: 90, note: ''},
    {id: 'e3', name: 'Incline Dumbbell Press', sets: 3, repMin: 10, repMax: 12, weight: 50, rest: 90, note: ''}
  ]}]
};

let failed = 0;
function check(cond, msg) {
  if (!cond) { failed++; console.error('FAIL:', msg); }
  else console.log('ok:', msg);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

async function seed(page) {
  await page.evaluate(plan => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    Store.reset();
    Object.assign(Store.db, {version: 1, settings: {units: 'lb', unitsChosen: true, themeVer: 46}, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1});
    Store.save();
  }, PLAN);
}

async function startWorkout(page) {
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent) && document.querySelector('[data-act="start"]'));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Workout');
  await page.evaluate(() => { const later = document.querySelector('[data-act="bnLater"]'); if (later) later.click(); });
  await sleep(150);}

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: chromePath(), headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-links-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']
  });
  const PLAY = 'https://play.google.com/store/apps/details?id=app.simplelift';
  async function open(native) {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport({width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
    page.on('pageerror', e => console.log('PAGEERROR', e.message));
    await page.evaluateOnNewDocument(native => {
      window.fetch = async () => new Response('{}', {status: 200});
      window.__calls = []; window.__opened = [];
      window.open = (u) => { window.__opened.push(u); return {}; };
      if (native) {
        window.__back = null;
        window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {PlayBilling: {restore: async () => ({code: 0, purchases: [{purchaseToken: 'test', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1}]}), getProducts: async () => ({code: 0, products: []}), addListener: () => ({remove() {}})}, 
          InAppReview: {requestReview: async () => { window.__calls.push(['review']); if (window.__reviewFail) throw new Error('no review'); }},
          Share: {share: async o => { window.__calls.push(['share', o]); if (window.__shareCancel) throw new Error('Share canceled'); }},
          App: {addListener: (n, f) => { if (n === 'backButton') window.__back = f; return {remove() {}}; }, exitApp: async () => { window.__calls.push(['exit']); }}
        }};
      }
    }, native);
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await seed(page);
    await page.reload({waitUntil: 'networkidle2'});
    return page;
  }
  const click = (page, sel) => page.evaluate(s => document.querySelector(s).click(), sel);
  const calls = page => page.evaluate(() => window.__calls);
  const pressBack = async page => { await page.evaluate(() => { window.__back({canGoBack: false}); }); await sleep(250); };
  const exitShown = page => page.evaluate(() => !!document.querySelector('#exitAsk'));

  // ---------- web / PWA ----------
  let page = await open(false);
  await page.evaluate(() => tab('settings')); await sleep(200);
  check(await page.evaluate(() => !!document.querySelector('#setRate') && !!document.querySelector('#setShare')), 'Settings shows Rate and Share My Bench Pad rows');
  check(await page.evaluate(() => document.querySelector('#setRate h3').textContent.includes('Rate My Bench Pad') && document.querySelector('#setShare h3').textContent.includes('Share My Bench Pad')), 'rows are labelled');
  await click(page, '#setRate'); await sleep(200);
  check((await page.evaluate(() => window.__opened)).includes(PLAY), 'web: Rate opens the https Play Store page');
  await page.evaluate(() => { Object.defineProperty(navigator, 'share', {configurable: true, value: async o => { window.__shared = o; }}); });
  await click(page, '#setShare'); await sleep(200);
  const sh = await page.evaluate(() => window.__shared);
  check(sh && sh.url === PLAY && /My Bench Pad/.test(sh.text), 'web: Share uses navigator.share with the message and Play link');
  await page.evaluate(() => { Object.defineProperty(navigator, 'share', {configurable: true, value: undefined});
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: async s => { window.__copied = s; }}}); });
  await click(page, '#setShare'); await sleep(200);
  check(await page.evaluate(() => window.__copied) === PLAY, 'web: without a share sheet the link is copied');
  check(await page.evaluate(() => /copied/i.test(document.querySelector('#toast').textContent)), 'web: copy shows a toast');
  check(!(await page.evaluate(() => !!window.__back)), 'web: no Back listener installed');
  check(await page.evaluate(() => !document.querySelector('[data-act="rateApp"][data-auto]')), 'no automatic rating prompt element');
  await page.close();

  // ---------- Android wrapper (fake plugins) ----------
  page = await open(true);
  await page.evaluate(() => tab('settings')); await sleep(200);
  await click(page, '#setRate'); await sleep(200);
  check((await calls(page)).some(c => c[0] === 'review'), 'native: Rate asks for the Play in-app review');
  check((await page.evaluate(() => window.__opened)).length === 0, 'native: Rate does not also open a browser page');
  await click(page, '#setShare'); await sleep(200);
  const ns = (await calls(page)).find(c => c[0] === 'share');
  check(ns && ns[1].url === PLAY && /My Bench Pad/.test(ns[1].text), 'native: Share opens the native share sheet with the message and Play link');
  await page.evaluate(() => { window.__shareCancel = true; });
  await click(page, '#setShare'); await sleep(200);
  check(!(await page.evaluate(() => /copied/i.test(document.querySelector('#toast').textContent))), 'native: cancelling the share sheet does not copy or toast');

  // Back on the main Settings tab
  await page.evaluate(() => tab('settings')); await sleep(200);
  check(await page.evaluate(() => typeof window.__back === 'function'), 'native: backButton listener registered');
  await pressBack(page);
  check(await exitShown(page), 'Back on a root tab shows the exit question');
  check(await page.evaluate(() => /Exit My Bench Pad\?/.test(document.querySelector('#exitAsk').textContent) && /Cancel/.test(document.querySelector('#exitAsk').textContent) && /Exit/.test(document.querySelector('#exitAsk').textContent)), 'question reads "Exit My Bench Pad?" with Cancel / Exit');
  check(await page.evaluate(() => !document.querySelector('#exitAsk .sheet-msg') || !document.querySelector('#exitAsk .sheet-msg').textContent.trim()), 'no workout note when no workout is running');
  await pressBack(page);
  check(!(await exitShown(page)) && !(await calls(page)).some(c => c[0] === 'exit'), 'Back again on the question cancels it, app stays open');
  await pressBack(page);
  await click(page, '#exitAsk [data-sv="1"]'); await sleep(200);
  check(!(await exitShown(page)) && !(await calls(page)).some(c => c[0] === 'exit'), 'Cancel closes the question without exiting');
  await pressBack(page);
  await click(page, '#exitAsk [data-sv="0"]'); await sleep(300);
  check((await calls(page)).some(c => c[0] === 'exit'), 'Exit calls App.exitApp()');

  // Back inside a subpage keeps the old behaviour (goes back, no question)
  await page.evaluate(() => { window.__calls = []; });
  await page.evaluate(() => tab('settings')); await sleep(150);
  await click(page, '#setSec-workout'); await sleep(250);
  await pressBack(page);
  check(!(await exitShown(page)) && await page.evaluate(() => !!document.querySelector('#setSec-workout')), 'Back on a Settings subpage returns to the Settings list, no exit question');
  await pressBack(page);
  check(await exitShown(page), 'then Back on the Settings list asks to exit');
  await pressBack(page);

  // Today
  await page.evaluate(() => tab('home')); await sleep(200);
  await pressBack(page);
  check(await exitShown(page), 'Back on Today shows the exit question');
  await pressBack(page);

  // workout in progress: note says it is saved, and Exit keeps it
  await page.evaluate(() => tab('home')); await sleep(200);
  await click(page, '[data-act="start"]'); await sleep(300);
  check(await page.evaluate(() => document.querySelector('#title').textContent === 'Workout' && !!db().active), 'workout started');
  await page.evaluate(() => { const b = document.querySelector('[data-act="setDone"][data-j="0"][data-k="0"]'); if (b) b.click(); }); await sleep(300);
  await page.evaluate(() => tab('plans')); await sleep(200);
  await pressBack(page);
  check(!(await exitShown(page)) && await page.evaluate(() => route.v === 'session'), 'with a workout running, Back on Plans returns to the workout, no exit question');
  await pressBack(page);
  check(await exitShown(page), 'Back on the workout screen asks to exit');
  check(await page.evaluate(() => /saved/i.test(document.querySelector('#exitAsk .sheet-msg').textContent)), 'the question says the workout in progress is saved');
  const before = await page.evaluate(() => JSON.stringify(db().active));
  await click(page, '#exitAsk [data-sv="0"]'); await sleep(300);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('simplelift_v1') || localStorage.getItem(Object.keys(localStorage).find(k => /simplelift/.test(k) && /"active"/.test(localStorage.getItem(k) || '')))).active);
  check(stored && stored.exercises[0].sets[0].done === true && JSON.stringify(stored) === before, 'after Exit the in-progress workout (with the ticked set) is still saved');
  await page.close();

  await browser.close(); server.close();
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('app-links: all checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
