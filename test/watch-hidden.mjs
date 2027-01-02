// v49: with WATCH_ENABLED=false (config.js, as shipped) the phone app shows nothing about a watch and starts no watch link or watch sync.
// Puppeteer, phone viewport. Serves config.js untouched. Screenshots go to ARTIFACTS_DIR/watch-hidden (Settings and Today are kept).
// Run: npm install && node test/watch-hidden.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath, pipeFile} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = process.env.SL_ROOT ? path.resolve(process.env.SL_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); // SL_ROOT: test a built www folder instead
const ART = artifactDir('watch-hidden');
const PORT = 8793;
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  pipeFile(file, res, {watch: false});
});
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const WORDS = /watch|wear os|garmin|galaxy|apple watch|⌚|pair a|pairing|smartwatch/i;
const WORDS_L10N = {es: /reloj/i, de: /\bUhr\b|Uhr-/i, fr: /montre/i};
const PLAN = {id: 'p1', name: 'PPL', created: 1, next: 0, days: [
  {id: 'd1', name: 'Push', rest: false, exercises: [{id: 'e0', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 185, rest: 120, note: ''}]},
  {id: 'd2', name: 'Pull', rest: false, exercises: [{id: 'e3', name: 'Barbell Row', sets: 3, repMin: 8, repMax: 10, weight: 135, rest: 90, note: ''}]}]};
const HIST = [0, 1, 2].map(i => ({id: 'h' + i, date: Date.UTC(2026, 10, 1 + i * 7), planId: 'p1', dayName: 'Push', units: 'lb',
  exercises: [{name: 'Bench Press', sets: [{w: 175 + i * 5, r: 8}, {w: 175 + i * 5, r: 7}]}]}));

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-wh-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    const consoleErrors = [];
    page.on('pageerror', e => { consoleErrors.push('pageerror: ' + e.message); });
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push('console: ' + m.text()); });
    // Record every server call and every call into a stubbed GarminLink / Wear plugin.
    await page.evaluateOnNewDocument(() => {
      window.__calls = []; window.__plug = [];
      window.fetch = async (u, o) => { window.__calls.push({u: String(u), m: (o && o.method) || 'GET', b: o && o.body || ''});
        return new Response(JSON.stringify(/\/data$/.test(String(u)) ? {data: null} : {}), {status: 200, headers: {'Content-Type': 'application/json'}}); };
      const rec = n => (...a) => { window.__plug.push(n); return Promise.resolve({}); };
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android',
        Plugins: {GarminLink: {addListener: rec('addListener'), start: rec('start'), send: rec('send'), stop: rec('stop')}}};
    });
    const text = () => page.evaluate(() => document.body.innerText);
    const scan = async (name, re = WORDS) => { const s = await text(); const m = s.match(re); check(!m, `${name}: no watch wording${m ? ' (found "' + m[0] + '")' : ''}`); };

    // 1. First run welcome (before accepting terms) lists two features, not three.
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'domcontentloaded'});
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); });
    await page.reload({waitUntil: 'domcontentloaded'}); await sleep(600);
    check(await page.$$eval('.features li', l => l.length) === 3, 'welcome: three feature rows, with the watch row replaced');
    check(await page.$$eval('.features li b', l => l.map(x => x.textContent).join('|')) === 'Log every set in seconds|Plans that fit your gym|AI plans, when you want them', 'welcome: third row is AI, not a watch');
    await scan('welcome');
    await page.screenshot({path: path.join(ART, 'welcome.png')});

    // 2. Seeded, signed-in user.
    await page.evaluate((plan, hist) => {
      localStorage.clear();
      localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en'); localStorage.setItem('simplelift_bgalert_asked', '1');
      localStorage.setItem('simplelift_auth', JSON.stringify({token: 'tok', email: 'tester@example.test', verified: true, plan: 'paid', lastSync: Date.now()}));
      localStorage.setItem('simplelift_sub_v1', JSON.stringify({state: 'active', checkedAt: Date.now()}));
      localStorage.setItem('simplelift_owner', 'tester@example.test');
      localStorage.setItem('simplelift_v1', JSON.stringify({version: 1, settings: {units: 'lb', unitsChosen: true}, plans: [plan], activePlanId: 'p1', history: hist, active: null, updatedAt: 1}));
    }, PLAN, HIST);
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent));
    await sleep(800);
    check(await page.evaluate(() => WATCH_ENABLED === false), 'config: WATCH_ENABLED is false as shipped');

    await scan('today'); await page.screenshot({path: path.join(ART, 'today.png')});

    // Plans, plan wizard, paste
    await page.evaluate(() => tab('plans')); await sleep(300); await scan('plans');
    await page.evaluate(() => go('chooser')); await sleep(300); await scan('new plan chooser');
    // The chooser now offers Chat with AI (planChat); the legacy Guided wizard (data-act="ai") is no longer linked from the UI.
    check(await page.$('[data-act="planChat"]') !== null, 'new plan chooser: Chat with AI is offered');
    await page.evaluate(() => { const c = document.querySelector('[data-act="planChat"]'); if (c) c.click(); }); await sleep(500);
    check(await page.evaluate(() => route.v === 'planChat'), 'chat with AI: the Chat with AI screen opens (' + await page.evaluate(() => route.v) + ')');
    await scan('chat with AI'); await page.screenshot({path: path.join(ART, 'plan-chat.png')});
    await page.evaluate(() => { tab('plans'); }); await sleep(300);

    // Settings root and every subpage
    await page.evaluate(() => tab('settings')); await sleep(400);
    const rows = await page.$$eval('.setsec h3', h => h.map(x => x.textContent.trim()));
    check(rows.join('|') === 'Customize|Workout|Account & sync|Data & support' || (rows.length === 8 && rows.slice(-4).join() === '★ Rate My Bench Pad,Manage subscription,Restore purchases,↗ Share My Bench Pad' && !rows.some(r => /device|watch/i.test(r))), 'settings: four groups, no Devices row (' + rows.join(', ') + ')');
    await scan('settings'); await page.screenshot({path: path.join(ART, 'settings.png')});
    for (const sec of ['customize', 'workout', 'account', 'data']) {
      await page.evaluate(s => go('settings', {sec: s}), sec); await sleep(300); await scan('settings > ' + sec);
      if (sec === 'account') check(await page.$('#acctCard') !== null, 'settings > account: the signed-in account card still shows');
    }
    // Signed-out and unverified account cards, and the sign-in screens
    for (const auth of [null, {token: 't', email: 'x@example.test', verified: false}]) {
      await page.evaluate(a => { if (a) localStorage.setItem('simplelift_auth', JSON.stringify(a)); else localStorage.removeItem('simplelift_auth'); go('settings', {sec: 'account'}); }, auth);
      await sleep(300); await scan('account card ' + (auth ? 'unverified' : 'signed out'));
    }
    for (const mode of ['up', 'in', 'verify', 'forgot']) { await page.evaluate(m => go('account', {mode: m}), mode); await sleep(250); await scan('account screen ' + mode); }
    await page.evaluate(() => localStorage.setItem('simplelift_auth', JSON.stringify({token: 'tok', email: 'tester@example.test', verified: true, plan: 'paid', lastSync: Date.now()})));

    // Old watch routes are redirected to Settings
    for (const r of [['pair', {}], ['pair', {type: 'garmin'}], ['watch', {i: 0}], ['watchSettings', {}], ['settings', {sec: 'devices'}]]) {
      await page.evaluate(x => go(x[0], x[1]), r); await sleep(250);
      const title = await page.$eval('#title', e => e.textContent);
      check(title === 'Settings', `route ${r[0]}${r[1].sec ? '/' + r[1].sec : ''} goes to Settings (${title})`);
    }

    // Log a workout: start, tick sets, workout menu, finish, history
    await page.evaluate(() => tab('home')); await sleep(300);
    await page.evaluate(() => document.querySelector('[data-act="start"]').click()); await sleep(500);
    await scan('workout');
    check(await page.$('#linkLine') === null, 'workout: no watch link status line');
    await page.evaluate(() => document.querySelector('[data-act="setDone"]').click()); await sleep(300);
    await page.evaluate(() => document.querySelector('[data-act="sessMenu"]').click()); await sleep(300);
    const menu = await page.$$eval('.sheet button', b => b.map(x => x.textContent.trim()));
    check(menu.length > 0 && !menu.some(x => WORDS.test(x)) && menu.some(x => /discard/i.test(x)), 'workout menu: Discard and Close only, no Pair a watch (' + menu.join(', ') + ')');
    await page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(x => !/discard/i.test(x.textContent)); if (b) b.click(); }); await sleep(300);
    await page.evaluate(() => { const a = db().active; fillRemaining(a); finishWorkout(); }); await sleep(500);
    const hn = await page.evaluate(() => db().history.length);
    check(hn === 4, 'logging: the finished workout is saved to history (' + hn + ' entries)');
    check(await page.evaluate(() => db().active === null), 'logging: no workout left open');
    await page.evaluate(() => tab('history')); await sleep(400); await scan('progress / history');

    // Cardio
    await page.evaluate(() => tab('home')); await sleep(300);
    const hasChip = await page.$('[data-act="cardioOpen"]') !== null;
    check(hasChip, 'cardio: the + Cardio chip is on Today');
    if (hasChip) {
      await page.evaluate(() => document.querySelector('[data-act="cardioOpen"]').click()); await sleep(400);
      await page.evaluate(() => { document.querySelector('#cdMin').value = '20'; });
      await scan('cardio sheet');
      await page.evaluate(() => { const b = [...document.querySelectorAll('.sheet button')].find(x => /save/i.test(x.textContent)); b.click(); }); await sleep(500);
      const c = await page.evaluate(() => db().history.filter(h => h.kind === 'cardio').map(h => h.minutes));
      check(c.length === 1 && c[0] === 20, 'cardio: a 20 min session is logged (' + c + ')');
    }
    await sleep(3500);   // past the 2.5 s live poll interval

    // Nothing started a watch link or watch sync
    const calls = await page.evaluate(() => window.__calls), plug = await page.evaluate(() => window.__plug);
    const bad = calls.filter(c => /\/(live|watches|watch\/settings|pair)(\/|$|\?)/.test(c.u));
    check(plug.length === 0, 'no Wear/Garmin plugin listener, start or send (' + plug.join(',') + ')');
    check(bad.length === 0, 'no watch server calls: ' + (bad.map(c => c.m + ' ' + c.u).join(', ') || 'none'));
    const puts = calls.filter(c => c.m === 'PUT' && /\/data$/.test(c.u));
    check(calls.some(c => /\/data$/.test(c.u)), 'account backup sync still runs (' + calls.length + ' calls)');
    check(puts.length > 0 && puts.every(c => !/watchCode/.test(c.b)), 'account backup sends no watch code (' + puts.length + ' saves)');

    // A few other languages
    for (const [lang, re] of Object.entries(WORDS_L10N)) {
      await page.evaluate(l => { localStorage.setItem('simplelift_lang', l); }, lang);
      await page.reload({waitUntil: 'domcontentloaded'}); await sleep(900);
      for (const sec of [null, 'account', 'data']) {
        await page.evaluate(s => { tab('settings'); if (s) go('settings', {sec: s}); }, sec); await sleep(300);
        await scan(`${lang} settings${sec ? ' > ' + sec : ''}`, re);
      }
    }
    check(consoleErrors.length === 0, 'no console errors (' + consoleErrors.join(' | ') + ')');
  } finally { await browser.close(); server.close(); }
  console.log('screenshots in', ART);
  if (failed) { console.error(failed + ' failed'); process.exit(1); }
  console.log('watch hidden ok');
}
main().catch(e => { console.error(e); process.exit(1); });
