// Review cleanups (SWE-50): no automatic weights, check-mode picker in Settings > Workout, green Start workout,
// no header online dot, hidden Error log, no Pinned sets, bigger -/+ buttons, one optional Guided screen,
// "Streak ended" text, no iPhone wording, Manage subscription / Restore purchases. Real clicks throughout.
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
const ART = artifactDir('cleanups');
const PORT = 18850;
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

// Bench has no start weight and no history (was a 95 lb guess); Overhead Press has no start weight but hit the top
// of its range last time (was 80 -> 85); Triceps Pushdown has a start weight the user typed (30).
const PLAN = {id: 'p1', name: 'Push Pull Legs', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [
    {id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: '', rest: 120, note: ''},
    {id: 'e2', name: 'Overhead Press', sets: 3, repMin: 8, repMax: 10, weight: '', rest: 90, note: ''},
    {id: 'e3', name: 'Triceps Pushdown', sets: 3, repMin: 10, repMax: 12, weight: 30, rest: 60, note: ''}]},
  {id: 'd2', name: 'Pull', rest: false, exercises: [{id: 'e4', name: 'Barbell Row', sets: 3, repMin: 8, repMax: 10, weight: '', rest: 90, note: ''}]}]};
const HIST = [
  {id: 'h1', date: Date.now() - 3 * DAY, planId: 'p1', planName: 'Push Pull Legs', dayName: 'Push', units: 'lb', minutes: 40,
    exercises: [{name: 'Overhead Press', sets: [{w: 80, r: 10}, {w: 80, r: 10}, {w: 80, r: 10}]}]}];

async function open(browser, {hist = HIST, settings = {}, lang = 'en', width = 390, native = false, purchases = []} = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.__ctx = ctx;
  await page.evaluateOnNewDocument(() => {
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid'})); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed();
  });
  if (native) await page.evaluateOnNewDocument(list => {
    window.__bill = {restores: 0};
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {PlayBilling: {
      restore: async () => { window.__bill.restores++; return {purchases: list, code: 0}; },
      getProducts: async () => ({products: [], code: 0}),
      acknowledge: async () => ({code: 0})}}};
    window.open = (u) => { window.__opened = u; return null; };
  }, purchases);
  else await page.evaluateOnNewDocument(() => { window.open = (u) => { window.__opened = u; return null; }; });
  await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
  await page.setViewport({width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
  await page.evaluate((plan, hist, settings, lang) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', lang); localStorage.setItem('simplelift_lang_toast', lang); localStorage.setItem('simplelift_bgalert_asked', '1');
    localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: Object.assign({units: 'lb', unitsChosen: true}, settings), plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
  }, PLAN, hist, settings, lang);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => document.querySelector('#title') && document.body.innerText.length > 20);
  await sleep(500);
  return page;
}
const tap = async (page, sel) => { await page.waitForSelector(sel, {visible: true}); try { await page.click(sel); } catch (e) { await sleep(300); await page.$eval(sel, b => b.click()); } await sleep(250); };
const shot = async (page, name, full = false) => { await sleep(300); await page.screenshot({path: path.join(ART, name + '.png'), fullPage: full}); };

async function main() {
  fs.mkdirSync(ART, {recursive: true});
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-clean-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    // ---- Today: green Start workout, no check-mode picker, no online dot ----
    let page = await open(browser);
    let st = await page.evaluate(() => { const b = document.querySelector('[data-act="start"]'), cs = getComputedStyle(b);
      const dot = document.querySelector('#netdot');
      return {cls: b.className, bg: cs.backgroundImage + cs.backgroundColor, picker: !!document.querySelector('#modePicker'), dot: dot ? getComputedStyle(dot).display : 'none', fin: null}; });
    check(/\bacc\b/.test(st.cls) && !/dc-btn/.test(st.cls) && /gradient/.test(st.bg), 'Start workout is the primary green button (' + st.cls + ')');
    check(!st.picker, 'Today has no check-mode picker');
    check(st.dot === 'none', 'the header online dot is hidden (' + st.dot + ')');
    await shot(page, 'after-today');
    await page.setOfflineMode(true); await page.evaluate(() => window.dispatchEvent(new Event('offline'))); await sleep(300);
    check(await page.evaluate(() => { const b = document.querySelector('#netbar'); return !!b && (b.hidden || getComputedStyle(b).display === 'none') && !/no connection/i.test(document.querySelector('#top').innerText); }), 'the offline banner stays hidden when offline (sync runs in the background)');
    await shot(page, 'after-offline-today');
    await page.setOfflineMode(false); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(200);

    // ---- Workout: blank weights stay blank, no auto-increment, plan start weight kept, Last line kept ----
    await tap(page, '[data-act="start"]');
    await page.waitForFunction(() => document.querySelector('#title').textContent === 'Workout');
    st = await page.evaluate(() => ({w: Store.db.active.exercises.map(e => e.sets.map(s => s.w)), shown: [...document.querySelectorAll('[data-bind$=".w"]')].map(i => i.value),
      last: [...document.querySelectorAll('.ex-card')].map(c => (c.textContent.match(/Last:[^\n]*/) || [''])[0]), picker: !!document.querySelector('#modePicker'),
      btns: [...document.querySelectorAll('.step button')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })}));
    check(st.w[0].every(w => w === ''), 'Bench Press with no start weight and no history starts blank (' + JSON.stringify(st.w[0]) + ')');
    check(st.w[1].every(w => w === ''), 'Overhead Press after hitting the top of the range is not auto-incremented; blank stays blank (' + JSON.stringify(st.w[1]) + ')');
    check(st.w[2].every(w => w === 30), 'a start weight typed in the plan is still filled in (' + JSON.stringify(st.w[2]) + ')');
    check(st.shown.slice(0, 6).every(v => v === '') && st.shown.slice(6).every(v => v === '30'), 'weight boxes show blank / blank / 30 (' + st.shown.join(',') + ')');
    check(/Last: 80×10/.test(st.last[1]), 'Last line still shows history (' + st.last[1] + ')');
    check(!st.picker, 'the workout screen has no check-mode picker');
    check(st.btns.length === 36 && st.btns.every(([w, h]) => w >= 20 && h >= 44), 'every -/+ button matches Play Store side-by-side layout (' + JSON.stringify(st.btns[0]) + ', ' + st.btns.length + ' buttons)');
    await shot(page, 'after-workout');
    // + on a blank weight starts from 0 and adds the step; real click
    await tap(page, '.step button[data-j="0"][data-k="0"][data-f="w"][data-d="1"]');
    check(await page.evaluate(() => Store.db.active.exercises[0].sets[0].w === 5), '+ on a blank weight gives 5 lb');
    // finish dialog text
    await tap(page, '[data-act="setDone"][data-j="0"][data-k="0"]');
    const skip = await page.$('[data-act="tskip"]'); if (skip) { await skip.click(); await sleep(150); }
    await page.evaluate(() => document.querySelector('[data-act="finish"]').scrollIntoView({block: 'center'}));
    await tap(page, '[data-act="finish"]');
    await sleep(300);
    const fin = await page.evaluate(() => document.querySelector('.sheet, [role="dialog"]') ? (document.querySelector('.sheet, [role="dialog"]').textContent) : document.body.textContent);
    check(/blank weights stay blank/.test(fin) && !/recommended weights/.test(fin), 'Finish dialog says blank weights stay blank');
    await shot(page, 'after-finish-dialog');
    await page.__ctx.close();

    // 360 px: buttons still 44 px and nothing overflows
    page = await open(browser, {width: 360});
    await tap(page, '[data-act="start"]');
    st = await page.evaluate(() => ({min: Math.min(...[...document.querySelectorAll('.step button')].map(b => b.getBoundingClientRect().width)), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      inp: Math.min(...[...document.querySelectorAll('.step input')].map(i => i.getBoundingClientRect().width))}));
    check(st.min >= 20 && st.sw <= st.cw + 1, '360 px: -/+ buttons fit side-by-side (' + Math.round(st.min) + ' px) with no horizontal overflow; input width ' + Math.round(st.inp));
    await shot(page, 'after-workout-360');
    await page.__ctx.close();

    // ---- Settings ----
    page = await open(browser);
    await tap(page, '#tabs button[data-tab="settings"]');
    st = await page.evaluate(() => ({acct: document.querySelector('#setSec-account .mut').textContent, work: document.querySelector('#setSec-workout .mut').textContent,
      rows: [...document.querySelectorAll('.setsec')].map(e => e.id)}));
    check(st.acct === 'Your email, subscription and sync', 'Account row text is clearer (' + st.acct + ')');
    check(/Check-off/.test(st.work), 'Workout row mentions check-off (' + st.work + ')');
    check(st.rows.includes('setManageSub') && st.rows.includes('setRestore'), 'Settings lists Manage subscription and Restore purchases');
    await shot(page, 'after-settings', true);
    await tap(page, '#setSec-workout');
    st = await page.evaluate(() => ({picker: !!document.querySelector('#checkModeCard #modePicker'), txt: document.querySelector('#view').textContent}));
    check(st.picker, 'Settings > Workout has the check-mode picker');
    check(!/iPhone/i.test(st.txt), 'Settings > Workout has no iPhone wording');
    await tap(page, '#modePicker button[data-v="none"]');
    check(await page.evaluate(() => Store.db.settings.checkMode === 'none' && document.querySelector('#modePicker button[data-v="none"]').getAttribute('aria-pressed') === 'true'), 'picking No checks in Settings saves it');
    await shot(page, 'after-settings-workout', true);
    await tap(page, '#back');
    await tap(page, '#setSec-data');
    st = await page.evaluate(() => ({txt: document.querySelector('#view').textContent, exp: !!document.querySelector('[data-act="errExport"]'), clear: !!document.querySelector('[data-act="errClear"]')}));
    check(!/Error log/.test(st.txt.replace('Export error log', '')) && st.exp && !st.clear, 'the Error log section is hidden; Export error log stays for support');
    await shot(page, 'after-settings-data', true);
    await tap(page, '#back');
    await tap(page, '#setManageSub');
    check(await page.evaluate(() => /^https:\/\/play\.google\.com\/store\/account\/subscriptions\?sku=simplelift_pro&package=app\.simplelift$/.test(window.__opened || '')), 'Manage subscription opens the Google Play subscriptions page for app.simplelift (' + await page.evaluate(() => window.__opened) + ')');
    await tap(page, '#setRestore');
    check(await page.evaluate(() => /Restore purchases works in the My Bench Pad Android app/.test(document.querySelector('#toast').textContent)), 'Restore purchases on the website explains it works in the Android app');
    await page.__ctx.close();

    // Restore purchases in the Android app (fake Play Billing plugin)
    page = await open(browser, {native: true, purchases: [{purchaseToken: 'tok', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1}]});
    await tap(page, '#tabs button[data-tab="settings"]');
    await tap(page, '#setRestore');
    await sleep(500);
    st = await page.evaluate(() => ({n: window.__bill.restores, toast: document.querySelector('#toast').textContent}));
    check(st.n >= 1 && /restored/i.test(st.toast), 'Restore purchases asks Google Play and reports the restored subscription (' + st.toast + ')');
    await page.__ctx.close();
    // ---- Progress: no Pinned sets; streak ended ----
    const old = [
      {id: 'o1', date: Date.now() - 20 * DAY, planId: 'p1', planName: 'Push Pull Legs', dayName: 'Push', units: 'lb', minutes: 40, exercises: [{name: 'Bench Press', sets: [{w: 135, r: 8}]}]},
      {id: 'o2', date: Date.now() - 19 * DAY, planId: 'p1', planName: 'Push Pull Legs', dayName: 'Pull', units: 'lb', minutes: 40, exercises: [{name: 'Barbell Row', sets: [{w: 115, r: 8}]}]},
      {id: 'o3', date: Date.now() - 18 * DAY, planId: 'p1', planName: 'Push Pull Legs', dayName: 'Push', units: 'lb', minutes: 40, exercises: [{name: 'Bench Press', sets: [{w: 135, r: 8}]}]}];
    page = await open(browser, {hist: old, settings: {pins: ['Bench Press']}});
    await tap(page, '#tabs button[data-tab="history"]');
    st = await page.evaluate(() => ({kick: document.querySelector('.pgkick').textContent.trim(), streak: pgStats().streak, best: pgStats().best, pin: !!document.querySelector('#pinCard')}));
    check(st.streak === 0 && st.best > 0 && /^🔥?\s*Streak ended\. Best: \d+ days\. Log a workout to start a new one\.$/.test(st.kick), 'streak 0 with a best shows "Streak ended" (' + st.kick + ', best ' + st.best + ')');
    check(!st.pin, 'Progress has no Pinned sets card even with saved pins');
    await shot(page, 'after-progress', true);
    await page.__ctx.close();
    page = await open(browser, {hist: []});
    await tap(page, '#tabs button[data-tab="history"]');
    await page.__ctx.close();

    // ---- Guided plan: optional questions on one screen ----
    page = await open(browser, {hist: []});
    st = await page.evaluate(() => { ACT.ai(); return {n: AI_STEPS.length, head: document.querySelector('.wiz-step').textContent}; });
    check(st.n === 7 && st.head === 'Step 1 of 8', 'Guided plan is 6 questions + 1 optional screen + review (' + st.head + ')');
    await page.__ctx.close();

    // ---- languages: new strings exist everywhere, no iPhone ----
    const langs = fs.readdirSync(ROOT).filter(f => /^lang-\w+\.js$/.test(f));
    for (const f of ['i18n.js', ...langs]) {
      const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const missing = ['pg.streakEnded', 'cm.hint', 'wiz.extras', 'wiz.extrasHint', 'set.manageSub', 'set.manageSubHint', 'set.restoreBuy', 'set.restoreBuyHint', 'set.restoreBuyApp'].filter(k => !s.includes('"' + k + '"'));
      check(!missing.length && !/iPhone/.test(s) && !/recommended weights fill|recomendad|recommand|empfohlen/.test((s.match(/^\s*"(one|other|few|many|zero)": ".*blanks?.*$/gm) || []).join()), f + ': new strings present, no iPhone wording' + (missing.length ? ' missing ' + missing : ''));
    }
    // Arabic settings + workout at 360 px
    page = await open(browser, {lang: 'ar', width: 360});
    await tap(page, '[data-act="start"]');
    st = await page.evaluate(() => ({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, min: Math.min(...[...document.querySelectorAll('.step button')].map(b => b.getBoundingClientRect().width))}));
    check(st.sw <= st.cw + 1 && st.min >= 20, 'Arabic 360 px workout: no overflow, side-by-side -/+ (' + Math.round(st.min) + ' px)');
    await shot(page, 'after-workout-ar-360');
    await page.__ctx.close();
  } finally { await browser.close(); server.close(); }
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('cleanups: all checks passed');
}
main().catch(e => { console.error(e); process.exit(1); });
