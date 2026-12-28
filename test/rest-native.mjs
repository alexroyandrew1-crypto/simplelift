// v50: rest-over alert is a real scheduled system notification in the Android wrapper (fake LocalNotifications plugin, Puppeteer).
// Run: node test/rest-native.mjs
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
const PORT = 8795;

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
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-restn-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']
  });
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true});
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.evaluateOnNewDocument(() => {
    window.fetch = async () => new Response('{}', {status: 200});
    window.__ln = [];
    const rec = n => async a => { window.__ln.push({n, a: JSON.parse(JSON.stringify(a || {}))}); return n === 'checkPermissions' || n === 'requestPermissions' ? {display: 'granted'} : {}; };
    window.Capacitor = {Plugins: {LocalNotifications: {}}};
    for (const n of ['schedule', 'cancel', 'createChannel', 'checkPermissions', 'requestPermissions', 'removeAllDeliveredNotifications']) window.Capacitor.Plugins.LocalNotifications[n] = rec(n);
  });
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await seed(page);
  await page.evaluate(() => localStorage.setItem('simplelift_bgalert', '1'));
  await page.reload({waitUntil: 'networkidle2'});
  await startWorkout(page);
  const calls = n => page.evaluate(n => window.__ln.filter(c => c.n === n), n);
  await sleep(300);

  // rest starts while the app is on screen: scheduled right away
  await page.click('[data-act="setDone"][data-j="0"][data-k="0"]');
  await sleep(400);
  let sch = await calls('schedule');
  check(sch.length >= 1, 'schedule called when a rest starts, app visible');
  const n0 = sch[sch.length - 1] && sch[sch.length - 1].a.notifications[0];
  const at0 = n0 && new Date(n0.schedule.at).getTime();
  check(n0 && Math.abs(at0 - Date.now() - 150000) < 4000, 'scheduled for the rest end (about 150s out)');
  check(n0 && n0.schedule.allowWhileIdle === true, 'allowWhileIdle set');
  check(n0 && n0.channelId === 'rest-timer', 'uses the rest-timer channel');
  const ch = await calls('createChannel');
  check(ch.length === 1 && ch[0].a.id === 'rest-timer' && ch[0].a.vibration === true && ch[0].a.importance >= 4, 'channel with sound + vibration is created once');

  // adjust: rescheduled for the new end
  await page.evaluate(() => { const r = timer.rows && timer.rows[0]; });
  const before = (await calls('schedule')).length;
  await page.evaluate(() => { startTimer(90, 0); });
  await sleep(300);
  sch = await calls('schedule');
  const n1 = sch[sch.length - 1].a.notifications[0];
  check(sch.length > before && Math.abs(new Date(n1.schedule.at).getTime() - Date.now() - 90000) < 4000, 'a new rest reschedules for the new end');

  // skip: cancelled
  const c0 = (await calls('cancel')).length;
  await page.evaluate(() => { stopTimer(); });
  await sleep(300);
  const cs = await calls('cancel');
  check(cs.length > c0 && cs[cs.length - 1].a.notifications[0].id === 4201, 'skip cancels the scheduled notification');
  const s2 = (await calls('schedule')).length;

  // finishing in the app: the page beeps itself, the notification is cancelled just before the end
  await page.evaluate(() => { startTimer(3, 0); });
  await sleep(300);
  const s3 = await calls('schedule');
  check(s3.length === s2 + 1, 'a 3s rest is scheduled');
  const c1 = (await calls('cancel')).length;
  await sleep(2200);
  const c2 = await calls('cancel');
  check(c2.length > c1, 'on-screen rest cancels the system notification just before it ends (no double alert)');
  await sleep(1500);
  const sAfter = (await calls('schedule')).length;
  check(sAfter === s2 + 1, 'nothing is rescheduled after the rest ends');

  // hidden/closed: a schedule that is not cancelled stays
  await page.evaluate(() => { startTimer(120, 0); });
  await sleep(300);
  const c3 = (await calls('cancel')).length;
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'}); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(300);
  const c4 = (await calls('cancel')).length;
  const s4 = await calls('schedule');
  check(c4 === c3 && Math.abs(new Date(s4[s4.length - 1].a.notifications[0].schedule.at).getTime() - Date.now() - 120000) < 4000, 'going to the background keeps the schedule in place');
  // back in the app clears a shown notification but keeps the pending one
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'}); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(300);
  check((await calls('removeAllDeliveredNotifications')).length >= 1, 'coming back clears a shown rest notification');
  check((await calls('cancel')).length === c4, 'coming back keeps the pending notification');

  await browser.close(); server.close();
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('rest-native: all checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
