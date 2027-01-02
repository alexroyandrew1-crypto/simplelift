// v42: rest-over alert in the background and per-set notes (Puppeteer).
// Background alert: the page hands the rest end to the service worker only while it is hidden, takes it back when it
// is visible, re-arms on +15 s, cancels on Skip, and never alerts twice for one rest.
// Set notes: add/edit/remove from the set number, capped at 140 characters, escaped, kept in history and export,
// and never sent in the live snapshot.
//
// Run: npm install --no-save puppeteer-core@23.11.1 && node test/timer-notes.mjs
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
const ART = artifactDir('timer-notes');
const PORT = 8771;
const CHROME = chromePath();

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
function check(cond, msg) { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok:', msg); }

const PLAN = {
  id:'p1', name:'Test Plan', created:1, next:0,
  days:[{id:'d1', name:'Push', rest:false, exercises:[
    {id:'e1', name:'Bench Press', sets:3, repMin:8, repMax:10, weight:135, rest:2, note:''},
    {id:'e2', name:'Row', sets:3, repMin:10, repMax:12, weight:95, rest:90, note:''}
  ]}]
};

// Runs before the app: no network, a controllable Notification permission, a fake visibility state,
// and a record of every message the page posts to the service worker.
function bootScript(perm) {
  return `(() => {
    window.fetch = async () => new Response('{}', {status: 200, headers: {'Content-Type': 'application/json'}});
    window.__perm = ${JSON.stringify(perm)}; window.__permAsks = 0;
    class FakeNotification { constructor() {} static get permission() { return window.__perm; }
      static async requestPermission() { window.__permAsks++; window.__perm = window.__grant || 'granted'; return window.__perm; } }
    Object.defineProperty(window, 'Notification', {value: FakeNotification, configurable: true, writable: true});
    window.__vis = 'visible';
    Object.defineProperty(Document.prototype, 'visibilityState', {get() { return window.__vis; }, configurable: true});
    Object.defineProperty(Document.prototype, 'hidden', {get() { return window.__vis === 'hidden'; }, configurable: true});
    window.__setVis = v => { window.__vis = v; document.dispatchEvent(new Event('visibilitychange')); };
    window.__swMsgs = [];
    if (window.ServiceWorker) { const o = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (m, ...r) { window.__swMsgs.push(JSON.parse(JSON.stringify(m))); try { return o.call(this, m, ...r); } catch (e) {} }; }
  })();`;
}

async function openApp(browser, perm, extra) {
  const ctx = await browser.createBrowserContext(); // each scenario gets its own storage
  const page = await ctx.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width:390, height:844, deviceScaleFactor:1});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument(bootScript(perm));
  await page.goto('http://127.0.0.1:'+PORT+ '/?dev=1', {waitUntil:'domcontentloaded'});
  await page.evaluate((plan, extra) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    for (const [k, v] of Object.entries(extra || {})) localStorage.setItem(k, v);
    const db = {version:1, settings:{units:'lb', unitsChosen:true}, plans:[plan], activePlanId:plan.id, history:[], active:null, updatedAt:1};
    if (window.Store) { Store.reset(); Object.assign(Store.db, db); Store.db.active = null; Store.save(); }
    else localStorage.setItem('simplelift_v1', JSON.stringify(db));
  }, PLAN, extra);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent), {timeout: 8000})
    .catch(async e => { console.log('TITLE', await page.evaluate(() => document.querySelector('#title') && document.querySelector('#title').textContent + ' ' + document.body.innerText.slice(0, 300))); throw e; });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, {timeout: 10000}).catch(() => {});
  return page;
}

const start = async page => { await page.click('[data-act="start"]'); await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout'); };
const tick = (page, j, k) => page.evaluate((j, k) => document.querySelector(`[data-act="setDone"][data-j="${j}"][data-k="${k}"]`).click(), j, k);
const msgs = page => page.evaluate(() => window.__swMsgs.slice());
const clearMsgs = page => page.evaluate(() => { window.__swMsgs.length = 0; });
const act = (page, sel) => page.evaluate(sel => document.querySelector(sel).click(), sel);

async function restAlerts(browser) {
  // 1) First rest: a one-time offer, Allow asks the browser and turns the alert on.
  let page = await openApp(browser, 'default');
  await start(page);
  await tick(page, 1, 0); // Row: 90 s rest
  await page.waitForSelector('#bnOffer', {timeout: 3000}).catch(() => {});
  const offer = await page.evaluate(() => { const h = document.querySelector('#bnOffer b'); return h && h.textContent; });
  check(offer === '🔔 Alert you when rest ends?', 'first rest shows a small banner offering the background alert ('+offer+')');
  check(!(await page.$('.sheet-bg')), 'the offer is not a modal sheet');
  await page.screenshot({path: path.join(ART, 'offer.png')});
  await act(page, '[data-act="bnAllow"]');
  await page.waitForFunction(() => localStorage.getItem('simplelift_bgalert') === '1', {timeout: 3000}).catch(() => {});
  let st = await page.evaluate(() => ({asks: window.__permAsks, on: RestAlert.on(), asked: localStorage.getItem('simplelift_bgalert_asked'), banner: !!document.querySelector('#bnOffer')}));
  check(st.asks === 1 && st.on && st.asked === '1' && !st.banner, 'Allow requests permission, turns the alert on and hides the banner');
  await tick(page, 1, 1);
  await sleep(300);
  check(!(await page.$('#bnOffer')), 'the offer is not shown again on the next rest');

  // 2) Visible: nothing handed over. Hidden: armed with the exact end. Back: taken back and any notification cleared.
  await clearMsgs(page);
  let end = await page.evaluate(() => Store.db.active.restEnd);
  check((await msgs(page)).length === 0, 'no background alert while the app is on screen');
  await page.evaluate(() => window.__setVis('hidden'));
  let m = await msgs(page);
  check(m.length === 1 && m[0].type === 'rest-arm' && m[0].end === end && m[0].tag === 'simplelift-rest' && m[0].body === 'Rest over. Next set!', 'hiding the app arms the worker with the rest end');
  await page.evaluate(() => document.querySelector('[data-act="t15"]').click());
  m = await msgs(page);
  check(m.length === 2 && m[1].type === 'rest-arm' && m[1].end === end + 15000, '+15 s while hidden re-arms with the new end');
  await page.evaluate(() => window.__setVis('visible'));
  m = await msgs(page);
  check(m[m.length - 1].type === 'rest-cancel' && m[m.length - 1].close === true, 'coming back cancels it and clears a shown notification');
  await page.evaluate(() => window.__setVis('hidden'));
  await clearMsgs(page);
  await page.evaluate(() => document.querySelector('[data-act="tskip"]').click());
  m = await msgs(page);
  check(m.length === 1 && m[0].type === 'rest-cancel', 'Skip while hidden cancels the pending alert');
  await page.evaluate(() => window.__setVis('visible'));

  // 3) Rest ends while hidden: the worker owns it, the page does not buzz too (only the toast).
  await page.evaluate(() => { window.__buzz = 0; window.__beeps = 0; });
  await tick(page, 0, 0); // Bench: 2 s rest
  await page.evaluate(() => window.__setVis('hidden'));
  await clearMsgs(page);
  await sleep(2600);
  st = await page.evaluate(() => ({buzz: window.__buzz || 0, beeps: window.__beeps || 0, timer: !!timer}));
  m = await msgs(page);
  check(!st.timer && st.buzz === 0, 'rest ending while hidden does not buzz from the page (worker alerts instead)');
  check(!m.some(x => x.type === 'rest-cancel'), 'the page does not cancel the worker alert it handed over');
  await page.evaluate(() => window.__setVis('visible'));

  // 3b) Hidden, page frozen past the end, then back: one alert only.
  await page.evaluate(() => { window.__buzz = 0; });
  await tick(page, 0, 1);
  await page.evaluate(() => { clearInterval(timer.h); window.__setVis('hidden'); }); // a frozen background tab runs no timers
  await sleep(2400);
  await page.evaluate(() => window.__setVis('visible'));
  await sleep(300);
  st = await page.evaluate(() => ({buzz: window.__buzz || 0, timer: !!timer, toast: document.querySelector('#toast').textContent}));
  check(!st.timer && st.buzz === 0 && st.toast === 'Rest over. Next set!', 'returning after a background alert shows the toast without a second buzz');

  // 4) On screen: the usual foreground buzz still fires.
  await page.evaluate(() => { window.__buzz = 0; });
  await tick(page, 0, 2);
  await sleep(2600);
  st = await page.evaluate(() => window.__buzz || 0);
  check(st === 1, 'rest ending on screen still buzzes once in the app');

  // 5) Settings: the toggle turns it off; then hiding hands nothing over.
  await page.click('#tabs button[data-tab="settings"]');
  await page.waitForSelector('#setSec-workout');
  await page.click('#setSec-workout');
  await page.waitForSelector('#rtBg');
  await page.evaluate(() => document.querySelector('#restCard').scrollIntoView());
  await (await page.$('#restCard')).screenshot({path: path.join(ART, 'settings-rest-card.png')});
  check(await page.$eval('#rtBg [data-act="bgT"]', b => b.getAttribute('aria-pressed')) === 'true', 'Settings shows the background alert as on');
  await act(page, '#rtBg [data-act="bgT"]');
  await page.waitForFunction(() => document.querySelector('#rtBg [data-act="bgT"]').getAttribute('aria-pressed') === 'false');
  check(await page.evaluate(() => !RestAlert.on() && localStorage.getItem('simplelift_bgalert') === null), 'toggle off is saved');
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout').catch(() => {});
  await page.evaluate(() => { startTimer(90); window.__swMsgs.length = 0; window.__setVis('hidden'); });
  m = await msgs(page);
  check(!m.some(x => x.type === 'rest-arm'), 'with the alert off nothing is handed to the worker');
  await page.evaluate(() => window.__setVis('visible'));
  await page.close();

  // 6) Blocked permission: Settings says so and offers no switch; unsupported browser: explained.
  page = await openApp(browser, 'denied', {simplelift_bgalert_asked: '1'});
  await page.click('#tabs button[data-tab="settings"]');
  await page.waitForSelector('#setSec-workout');
  await page.click('#setSec-workout');
  await page.waitForSelector('#rtBg');
  st = await page.evaluate(() => ({txt: document.querySelector('#rtBg').textContent, btn: !!document.querySelector('#rtBg [data-act="bgT"]')}));
  check(/blocked/.test(st.txt) && !st.btn, 'blocked notifications are explained in Settings');
  await page.close();
}

async function setNotes(browser) {
  const page = await openApp(browser, 'denied', {simplelift_bgalert_asked: '1'});
  await start(page);
  check(!(await page.$('.setnote')), 'old sets without notes show no note line');
  const n0 = await page.$$eval('.setno', b => b.length);
  check(n0 === 6, 'every set has a note button on its number');
  await page.screenshot({path: path.join(ART, 'notes-empty.png')});
  await act(page, '[data-act="setNote"][data-j="0"][data-k="1"]');
  await page.waitForSelector('#setNoteIn');
  const evil = 'Switched to DB bench <img src=x onerror="window.__xss=1"> ' + 'x'.repeat(200);
  check(await page.$eval('#setNoteIn', i => i.maxLength) === 140, 'note input is capped at 140 characters');
  await page.evaluate(v => { const i = document.querySelector('#setNoteIn'); i.removeAttribute('maxlength'); i.value = v; }, evil);
  await page.evaluate(() => document.querySelector('.sheet [data-sv="0"]').click());
  await page.waitForSelector('.setnote');
  let st = await page.evaluate(() => ({note: Store.db.active.exercises[0].sets[1].note, line: document.querySelector('.setnote').textContent,
    img: !!document.querySelector('.setnote img, .ex-card img'), xss: window.__xss || 0, has: document.querySelector('[data-act="setNote"][data-j="0"][data-k="1"].setno').classList.contains('has')}));
  check(st.note.length === 140 && st.note.startsWith('Switched to DB bench <img'), 'note is saved, trimmed to 140 characters ('+st.note.length+')');
  check(!st.img && !st.xss && st.line.includes('<img src=x'), 'note markup is shown as text, never run');
  check(st.has, 'the set number marks a set that has a note');
  await page.screenshot({path: path.join(ART, 'notes-saved.png')});
  await page.evaluate(() => I18N.choose('ar').then(() => render()));
  await page.waitForFunction(() => document.documentElement.dir === 'rtl', {timeout: 5000}).catch(() => {});
  await sleep(300);
  await page.screenshot({path: path.join(ART, 'notes-saved-rtl.png')});
  await page.evaluate(() => I18N.choose('en').then(() => render()));
  await page.waitForFunction(() => document.documentElement.dir !== 'rtl', {timeout: 5000}).catch(() => {});

  // edit to a short note, weight and reps still log normally on that set
  await act(page, '.setnote');
  await page.waitForSelector('#setNoteIn');
  check(await page.$eval('#setNoteIn', i => i.value.length) === 140, 'editing opens with the saved note');
  await page.evaluate(() => { document.querySelector('#setNoteIn').value = '  switched to  dumbbell bench\n'; document.querySelector('.sheet [data-sv="0"]').click(); });
  await page.waitForFunction(() => Store.db.active.exercises[0].sets[1].note === 'switched to dumbbell bench');
  await page.evaluate(() => { const w = document.querySelector('[data-bind="set.0.1.w"]'); w.value = '60'; w.dispatchEvent(new Event('input', {bubbles: true})); });
  await tick(page, 0, 1);
  st = await page.evaluate(() => Store.db.active.exercises[0].sets[1]);
  check(st.w === 60 && st.done && st.note === 'switched to dumbbell bench', 'the noted set still logs its own weight');

  // live snapshot never carries the note, and a watch update keeps it
  st = await page.evaluate(() => { const snap = JSON.stringify([LiveSnap.fromActive(Store.db.active, 'lb'), Live.snap()]); return snap; });
  check(!/dumbbell bench/.test(st), 'live snapshot does not include set notes');
  st = await page.evaluate(() => { const a = Store.db.active; const snap = {rev: 99, at: 1, ex: a.exercises.map(e => ({n: e.name, s: e.sets.map(s => ({w: 135, r: 9, d: 1}))}))}; Live.merge(a, snap, 'lb'); return a.exercises[0].sets[1]; });
  check(st.note === 'switched to dumbbell bench' && st.r === 9, 'a watch update keeps the phone-side note');

  // remove a note
  await act(page, '[data-act="setNote"][data-j="0"][data-k="0"]');
  await page.waitForSelector('#setNoteIn');
  await page.evaluate(() => { document.querySelector('#setNoteIn').value = 'temp'; document.querySelector('.sheet [data-sv="0"]').click(); });
  await page.waitForFunction(() => Store.db.active.exercises[0].sets[0].note === 'temp');
  await act(page, '[data-act="setNote"][data-j="0"][data-k="0"]');
  await page.waitForSelector('#setNoteIn');
  await page.evaluate(() => [...document.querySelectorAll('.sheet [data-sv]')].find(b => b.textContent === 'Remove note').click());
  await page.waitForFunction(() => !('note' in Store.db.active.exercises[0].sets[0]));
  check(true, 'Remove note deletes it');

  // finish: history keeps the note, the history view shows it, and the JSON export carries it
  await page.evaluate(() => { const a = Store.db.active; a.exercises.forEach(e => e.sets.forEach(s => { s.done = true; if (s.w === '' || s.w == null) s.w = 100; })); finishWorkout(); });
  await page.waitForFunction(() => Store.db.history.length === 1);
  st = await page.evaluate(() => { const h = Store.db.history[0]; return {note: h.exercises[0].sets[1].note, other: 'note' in h.exercises[0].sets[0], exp: JSON.parse(Store.exportJSON()).history[0].exercises[0].sets[1].note}; });
  check(st.note === 'switched to dumbbell bench' && !st.other, 'history saves the note only on the set that has one');
  check(st.exp === 'switched to dumbbell bench', 'JSON export carries the note');
  await page.evaluate(() => go('hist', {id: Store.db.history[0].id}));
  await page.waitForSelector('.hnote');
  st = await page.$$eval('.hnote', els => els.map(e => e.textContent));
  check(st.length === 1 && st[0].includes('switched to dumbbell bench'), 'history detail shows the note under its set');
  await page.screenshot({path: path.join(ART, 'history-note.png'), fullPage: true});
  // an older history entry (no notes) and a hostile one both render safely
  st = await page.evaluate(() => { Store.db.history.push({id: 'old', date: 1, dayName: 'Old', units: 'lb', exercises: [{name: 'Bench Press', sets: [{w: 100, r: 5}, {w: 100, r: 5, note: '<b onclick=x>hi</b>'}]}]}); go('hist', {id: 'old'});
    return {b: !!document.querySelector('#app b, main b[onclick]'), txt: document.querySelector('.hnote') && document.querySelector('.hnote').textContent}; });
  check(!st.b && st.txt && st.txt.includes('<b onclick=x>hi</b>'), 'imported notes are escaped in history');
  st = await page.evaluate(() => exerciseTrack('Bench Press'));
  check(st.includes('switched to dumbbell bench') && st.includes('&lt;b onclick=x&gt;') && !st.includes('<b onclick'), 'exercise tracking lists notes, escaped');
  await page.close();
}

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: CHROME, headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-tn-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try { await restAlerts(browser); await setNotes(browser); }
  finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('timer + notes ok');
}
main().catch(e => { console.error(e); process.exit(1); });
