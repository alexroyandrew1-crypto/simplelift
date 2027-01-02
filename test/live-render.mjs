// Regression test (v46): live sync with the watch must not redraw the workout screen while you lift.
// The Android plugin sends a "status" after every watch message, the watch repeats its snapshot every 3 s, and the phone's own
// snapshot comes back through the Data Layer. Each of those used to call render(): the view was rebuilt and its fade-in restarted,
// so the screen looked like it was reloading and the inputs lost focus.
//
// Run: node test/live-render.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath, pipeFile} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8781;
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
function check(cond, msg) { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok:', msg); }

const PLAN = {id:'p1', name:'Test Plan', created:1, next:0, days:[{id:'d1', name:'Push', rest:false, color:'#4ade80',
  exercises: Array.from({length: 8}, (_, i) => ({id:'e'+i, name:'Lift '+i, sets:3, repMin:8, repMax:10, weight:100+i*5, rest:90, note:''}))}]};

const BOOT = `(() => {
  // A stand-in for the Android GarminLink plugin: keeps the listeners so the test can fire plugin events.
  window.__h = {}; window.__sent = [];
  window.Capacitor = {Plugins: {GarminLink: {
    addListener(ev, fn) { window.__h[ev] = fn; return Promise.resolve({remove() {}}); },
    start() { return Promise.resolve({}); },
    send(o) { window.__sent.push(o.json); return Promise.resolve(); }
  }}};
  window.fetch = async () => new Response('{}', {status: 404, headers: {'Content-Type': 'application/json'}});
})();`;

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-live-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 1});
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.evaluateOnNewDocument(BOOT);
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate(plan => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); localStorage.setItem('simplelift_bgalert_asked', '1');
    Store.reset(); Object.assign(Store.db, {version:1, settings:{units:'lb', unitsChosen:true}, plans:[plan], activePlanId:plan.id, history:[], active:null, updatedAt:1}); Store.save();
  }, PLAN);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
  check(await page.evaluate(() => typeof window.__h.message === 'function' && typeof window.__h.status === 'function'), 'plugin listeners are registered');

  // Count redraws, mark one card, and scroll down the way a lifter would.
  await page.evaluate(() => {
    window.__renders = 0; const r = window.render; window.render = function () { window.__renders++; return r.apply(this, arguments); };
    window.__card = document.querySelector('.ex-card[data-ex="4"]');
    scrollTo(0, 700);
  });
  await sleep(100);
  const state = () => page.evaluate(() => ({renders: window.__renders, y: Math.round(scrollY), same: document.querySelector('.ex-card[data-ex="4"]') === window.__card,
    w: document.querySelector('[data-bind="set.4.0.w"]').value, r: document.querySelector('[data-bind="set.4.0.r"]').value,
    link: (document.querySelector('#linkLine') || {}).textContent, rev: Store.db.active.rev | 0}));
  const base = await state();
  check(base.y > 300, 'page is scrolled down (' + base.y + ')');
  // A watch snapshot of the current workout, as the watch repeats it
  const watchSnap = mut => page.evaluate(m => {
    const s = LiveSnap.fromActive(Store.db.active, U()); s.src = 'w'; s.at = Math.floor(Date.now() / 1000);
    if (m) m(s);
    return s;
  }, null);
  const fire = (snap) => page.evaluate(s => { window.__h.message({json: JSON.stringify(s), connected: true}); window.__h.status({connected: true, wearConnected: true}); }, snap);

  // 1. Watch heartbeat: same rev every 3 s, plus a status event with each one
  for (let i = 0; i < 4; i++) { await fire(await watchSnap()); await sleep(50); }
  let s = await state();
  check(s.renders === base.renders, 'watch heartbeats (same rev) do not redraw the workout (' + (s.renders - base.renders) + ' redraws)');
  check(s.same && s.y === base.y, 'scroll position and exercise card are untouched by heartbeats (y ' + s.y + ')');
  check(!/not/i.test(s.link || ''), 'the link line still switches to connected without a redraw (' + s.link + ')');

  // 2. Edit a weight on the phone: it publishes a snapshot; the Data Layer hands the phone its own snapshot back
  await page.evaluate(() => { const w = document.querySelector('[data-bind="set.4.0.w"]'); w.focus(); w.value = '215'; w.dispatchEvent(new Event('input', {bubbles: true})); });
  await sleep(500);
  base.y = (await state()).y; // focusing the box let the browser scroll it into view; measure from here
  const sent = await page.evaluate(() => window.__sent.map(j => JSON.parse(j)).filter(j => j.t === 'snap'));
  check(sent.length >= 1 && sent[sent.length - 1].ex[4].s[0].v === 215, 'editing a weight publishes a snapshot with the new weight');
  const mine = sent[sent.length - 1];
  await page.evaluate(s => { window.__h.message({json: JSON.stringify(s), connected: true}); window.__h.status({connected: true, wearConnected: true}); }, mine);
  await sleep(50);
  s = await state();
  check(s.renders === base.renders, 'the echo of your own snapshot does not redraw (' + (s.renders - base.renders) + ' redraws)');
  check(s.same && s.y === base.y && s.w === '215', 'typed weight and scroll position survive the echo (' + s.w + ', y ' + s.y + ')');
  check(await page.evaluate(() => document.activeElement === document.querySelector('[data-bind="set.4.0.w"]')), 'the weight box keeps focus through the echo');

  // 3. The watch changes a weight and reps (higher rev): numbers are patched in place, no redraw, no scroll jump
  await fire(await page.evaluate(() => { const s = LiveSnap.fromActive(Store.db.active, U()); s.src = 'w'; s.rev = (s.rev | 0) + 1;
    s.ex[4].s[0].v = 220; s.ex[4].s[0].w = 220; s.ex[4].s[0].r = 7; return s; }));
  await sleep(50);
  s = await state();
  check(s.w === '220' && s.r === '7', 'a weight and reps changed on the watch show on the phone (' + s.w + ' x ' + s.r + ')');
  check(s.renders === base.renders && s.same && s.y === base.y, 'that change is patched in place: no redraw, same scroll (y ' + s.y + ')');

  // 4. The watch ticks a set done: that needs a redraw, but the scroll must stay put
  await fire(await page.evaluate(() => { const s = LiveSnap.fromActive(Store.db.active, U()); s.src = 'w'; s.rev = (s.rev | 0) + 1; s.ex[4].s[1].d = 1; return s; }));
  await sleep(100);
  s = await state();
  check(await page.evaluate(() => Store.db.active.exercises[4].sets[1].done === true), 'a set ticked on the watch is done on the phone');
  check(s.renders === base.renders + 1 && Math.abs(s.y - base.y) < 3, 'a done set redraws once and keeps the scroll (y ' + s.y + ')');

  await browser.close(); server.close();
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('live render checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
