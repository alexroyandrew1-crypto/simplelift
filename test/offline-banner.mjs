// v52: the top offline / sync-failure banner (#netbar) never shows and the header connection dot (#netdot) is gone. Offline and failed background syncs stay silent,
// Settings > Account still shows the inline sync status, and sync recovers when the phone is back online.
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
const ART = artifactDir('offline-banner');
const PORT = 18931;
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5;
const PLAN = {id: 'p1', name: 'Push Pull Legs', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 100, rest: 120, note: ''}]}]};
const HIST = [{id: 'h1', date: Date.now() - 3 * DAY, planId: 'p1', planName: 'Push Pull Legs', dayName: 'Push', units: 'lb', minutes: 40,
  exercises: [{name: 'Bench Press', sets: [{w: 100, r: 8}]}]}];

const barState = page => page.evaluate(() => {
  const b = document.querySelector('#netbar'), top = document.querySelector('#top');
  const vis = !!b && !b.hidden && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0;
  const dot = document.querySelector('#netdot');
  const dotVis = !!dot && getComputedStyle(dot).display !== 'none' && dot.getBoundingClientRect().width > 0;
  return {vis, dotVis, text: b ? b.textContent.trim() : '', topText: top ? top.innerText : '', title: document.querySelector('#title').textContent};
});
const BANNER_WORDS = /no connection|couldn.t sync|waiting for wi-fi|workouts stay on this phone/i;

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-offb-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid'})); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
      const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
      seed();
      // Fake account server: records PUT /data calls; window.__srvFail makes them fail like a server/network error.
      window.__puts = [];
      window.fetch = async (url, opt = {}) => {
        const u = String(url), m = (opt.method || 'GET').toUpperCase();
        if (window.__srvFail) throw new TypeError('Failed to fetch');
        if (m === 'PUT' && /\/data$/.test(u)) { const body = JSON.parse(opt.body || '{}'); window.__puts.push({at: Date.now(), updatedAt: body.updatedAt, history: (body.data && body.data.history || []).length}); return new Response(JSON.stringify({ok: true}), {status: 200}); }
        return new Response('{}', {status: 200});
      };
    });
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); localStorage.setItem('simplelift_bgalert_asked', '1');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, HIST);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && document.body.innerText.length > 20);
    await sleep(800);
    let st = await barState(page);
    check(!st.vis, 'online at start: no top banner (' + st.title + ')');
    check(!st.dotVis, 'online at start: no connection/sync dot in the top bar');

    // ---- Go offline ----
    await page.setOfflineMode(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await sleep(400);
    await page.evaluate(() => Sync.now()); await sleep(300);
    st = await barState(page);
    check(!st.dotVis, 'offline: no connection/sync dot in the top bar');
    check(!st.vis && !BANNER_WORDS.test(st.topText), 'offline: top offline banner is not shown (bar="' + st.text + '", header="' + st.topText.replace(/\s+/g, ' ') + '")');
    check(await page.evaluate(() => navigator.onLine === false), 'offline: the app sees the phone as offline');
    const offlineErr = await page.evaluate(() => Sync.a.err || '');
    check(/no connection/i.test(offlineErr), 'offline: sync state still records the offline status in the background (' + offlineErr + ')');
    await page.screenshot({path: path.join(ART, 'offline-today.png')});

    // Log something while offline: saved locally, queued for later sync.
    const before = await page.evaluate(() => db().updatedAt || 0);
    const putsBefore = await page.evaluate(() => window.__puts.length);
    await page.evaluate(() => { const d = db(); d.history.push({id: 'h2', date: Date.now(), planId: 'p1', planName: 'Push Pull Legs', dayName: 'Push', units: 'lb', minutes: 30, exercises: [{name: 'Bench Press', sets: [{w: 105, r: 8}]}]}); Store.save(); });
    await sleep(3500);
    check(await page.evaluate(b => (db().updatedAt || 0) > b && db().history.length === 2, before), 'offline: a workout logged offline is saved on the phone');
    check(await page.evaluate(n => window.__puts.length === n, putsBefore), 'offline: nothing was sent while offline');
    st = await barState(page);
    check(!st.vis, 'offline: still no top banner after saving a workout');

    // Settings > Account still shows the inline sync status.
    await page.evaluate(() => { go('settings', {sec: 'account'}); }); await sleep(400);
    const acct = await page.evaluate(() => { const s = document.querySelector('#syncStatus'), w = document.querySelector('#acctCard [data-act="wifiOnly"]'), ph = document.querySelector('#netThisPhone');
      if (!s) return null; const sr = s.getBoundingClientRect(), wr = w && w.getBoundingClientRect();
      return {text: s.textContent.trim(), vis: sr.height > 0, phone: ph ? ph.textContent.trim() : '', belowWifi: !!wr && sr.top >= wr.bottom - 1 && sr.top - wr.bottom < 60}; });
    check(!!acct && acct.vis && /no connection/i.test(acct.text), 'Settings > Account still shows the inline offline sync status (' + (acct && acct.text) + ')');
    check(!!acct && acct.belowWifi, 'Settings > Account: sync status sits right under the Sync on Wi-Fi only toggle');
    check(!!acct && /no connection/i.test(acct.phone), 'Settings > Account: connection line shows the phone is offline (' + (acct && acct.phone) + ')');
    st = await barState(page);
    check(!st.vis, 'Settings: no top offline banner');
    await page.screenshot({path: path.join(ART, 'offline-settings.png')});
    await page.evaluate(() => { go('home', {}, false); }); await sleep(300);

    // ---- Back online, but the server is failing: background sync fails silently ----
    await page.evaluate(() => { window.__srvFail = true; });
    await page.setOfflineMode(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(1500);
    await page.evaluate(() => Sync.now()); await sleep(400);
    const failErr = await page.evaluate(() => Sync.a.err || '');
    check(!!failErr, 'online with failing server: sync error recorded in the background (' + failErr + ')');
    st = await barState(page);
    check(!st.dotVis, 'failed background sync: no dot in the top bar');
    check(!st.vis && !BANNER_WORDS.test(st.topText), 'failed background sync: top "Couldn\'t sync" banner is not shown (bar="' + st.text + '")');
    await page.screenshot({path: path.join(ART, 'sync-failed-today.png')});

    // ---- Server back: sync recovers ----
    await page.evaluate(() => { window.__srvFail = false; window.dispatchEvent(new Event('online')); });
    await page.waitForFunction(() => window.__puts.length > 0 && !Sync.a.err, {timeout: 8000}).catch(() => {});
    const rec = await page.evaluate(() => ({puts: window.__puts.length, err: Sync.a.err || '', last: Sync.a.lastSync || 0, hist: window.__puts.length ? window.__puts[window.__puts.length - 1].history : 0}));
    check(rec.puts > 0 && !rec.err && rec.last > 0, 'back online: background sync ran and cleared the error (' + JSON.stringify(rec) + ')');
    check(rec.hist === 2, 'back online: the workout logged offline was sent (' + rec.hist + ' history entries)');
    st = await barState(page);
    check(!st.vis && !st.dotVis, 'back online: no top banner and no dot');
    await page.evaluate(() => { go('settings', {sec: 'account'}); }); await sleep(400);
    const acct2 = await page.evaluate(() => { const s = document.querySelector('#syncStatus'); return s ? s.textContent.trim() : ''; });
    check(acct2 && !/no connection|⚠/i.test(acct2), 'Settings > Account shows synced status after recovery (' + acct2 + ')');
  } finally {
    await browser.close(); server.close();
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
