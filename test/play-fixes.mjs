// v44 Play Store fixes: AI "Report" link (Play AI-generated content policy), no PayPal link inside the Android app
// (Play payments policy), developer name in the privacy policy, and no claim that the error log is uploaded.
// Run: node test/play-fixes.mjs   (Puppeteer; screenshots go to ARTIFACTS_DIR/play-fixes)
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import vm from 'vm';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('play-fixes');
const PORT = 8775;
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- static checks (no browser) ----
const ver = read('config.js').match(/APP_VERSION='(\d+)'/)[1];
const cache = read('sw.js').match(/const C='simplelift-v(\d+)'/)[1];
check(+ver >= 44 && cache === ver, 'APP_VERSION and the service worker cache match (v' + ver + ', at least v44)');

const LANGS = ['es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'tr', 'pl', 'zh', 'ja', 'ko', 'ar', 'hi', 'id'];
const raw = f => read(f);
for (const f of ['i18n.js', ...LANGS.map(l => `lang-${l}.js`)]) {
  const s = raw(f);
  const rep = s.match(/^"ai\.report": "(.+)",$/m), ask = s.match(/^"ai\.reportAsk": "(.+)",$/m), hint = s.match(/^"errlog\.hint": "(.+)",$/m);
  check(rep && rep[1].trim() && ask && ask[1].trim(), `${f} has ai.report and ai.reportAsk`);
  check(hint && hint[1].trim(), `${f} still has errlog.hint`);
}
const enHint = raw('i18n.js').match(/^"errlog\.hint": "(.+)",$/m)[1];
check(!/account|sent to|copy/i.test(enHint), 'the English error-log hint no longer says a copy goes to the account');
// The old hints all said a copy goes to the account. Spot-check the words in a few languages.
const oldWords = {de: 'an dein Konto', es: 'a tu cuenta', fr: 'vers votre compte', ru: 'уходит в аккаунт', zh: '发到你的账户', ja: 'アカウントにも', ar: 'إلى حسابك'};
for (const [l, w] of Object.entries(oldWords)) check(!raw(`lang-${l}.js`).includes(w), `lang-${l}.js no longer claims the log is sent to the account`);

const DEV = 'Simple Lift is made by Alex Andrew (Canada). Contact: <a href=\\"mailto:simpleliftsupport@gmail.com\\">simpleliftsupport@gmail.com</a>.';
check(read('legal.js').includes(DEV), 'in-app privacy policy (legal.js) names the developer');
check(read('worker/src/legal.js').includes(DEV), 'server privacy page (worker/src/legal.js) names the developer');

{ // the error log does not upload by default, even signed in
  const calls = [];
  const sb = {APP_VERSION: '44', API_URL: 'https://api.example.test', Sync: {on: () => true, a: {token: 't'}},
    localStorage: {_m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; }},
    fetch: (u) => { calls.push(u); return Promise.resolve({ok: true}); }};
  sb.globalThis = sb; vm.createContext(sb); vm.runInContext(read('errors.js'), sb);
  sb.Errors.push({msg: 'x'}); await sleep(10);
  check(sb.Errors.upload === false && calls.length === 0, 'errors.js stores locally and posts nothing when signed in');
}

// ---- browser checks ----
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-play-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']});
async function open({android = false, lang = 'en'} = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
  await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2});
  page.on('pageerror', e => { failed++; console.log('PAGEERROR', e.message); });
  await page.evaluateOnNewDocument((android) => {
    window.fetch = async () => new Response('{}', {status: 200});
    if (android) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {PlayBilling: {restore: async () => ({code: 0, purchases: [{purchaseToken: 'test', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1}]}), getProducts: async () => ({code: 0, products: []}), addListener: () => ({remove() {}})}, }};
  }, android);
  await page.goto('http://127.0.0.1:' + PORT + '/', {waitUntil: 'domcontentloaded'});
  await page.evaluate((lang) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', lang); localStorage.setItem('simplelift_lang_toast', lang);
  }, lang);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof openDraft === 'function' && document.querySelector('#title'));
  return {page, ctx};
}
async function aiDraft(page, ai) {
  await page.evaluate((ai) => {
    const pl = rulePlan({goal: 'muscle', experience: 'intermediate', days: 3, minutes: 45, equipment: 'full', focus: [], injuries: ''});
    pl.name = 'Push & Pull <b>'; openDraft(pl); draft._new = 1; draft._ai = ai; go('editor');
  }, ai);
  await sleep(300);
}
try {
  // AI plan (Build with AI) and AI import (photo) both show Report next to "Made with AI (Grok)"
  for (const [label, ai] of [['AI plan', {ai: true, remaining: 3}], ['AI photo import', {ai: true, remaining: 2, photo: true}]]) {
    const {page, ctx} = await open();
    await aiDraft(page, ai);
    const r = await page.evaluate(() => { const n = document.querySelector('.ainote'), a = n && n.querySelector('a.aireport'); return n && {txt: n.textContent, href: a && a.getAttribute('href'), act: a && a.dataset.act}; });
    check(r && r.txt.includes('Made with AI (Grok)') && r.txt.includes('Report'), `${label}: Report sits next to "Made with AI (Grok)"`);
    const u = r && r.href ? new URL(r.href) : null;
    const body = u ? u.searchParams.get('body') : '';
    check(u && u.protocol === 'mailto:' && u.pathname === 'simpleliftsupport@gmail.com', `${label}: Report is a mailto to support`);
    check(u && u.searchParams.get('subject') === 'AI plan report', `${label}: subject is "AI plan report"`);
    check(body.includes('Plan: Push & Pull <b>') && body.includes('App version: ' + ver) && body.includes('Describe what was wrong with this AI plan:'), `${label}: body has plan name, app version and a line to describe the issue`);
    check(!(await page.$('.ainote b')), `${label}: plan name is escaped in the link`);
    if (label === 'AI plan') {
      // renaming the plan, then tapping Report, uses the new name (the click handler refreshes the href)
      await page.evaluate(() => { draft.name = 'Renamed plan'; const a = document.querySelector('a.aireport'); a.addEventListener('click', e => e.preventDefault()); a.click(); });
      const href = await page.$eval('a.aireport', a => a.getAttribute('href'));
      check(new URL(href).searchParams.get('body').includes('Plan: Renamed plan'), 'Report uses the plan name at tap time');
      await page.screenshot({path: path.join(ART, 'ai-report-en.png')});
    }
    await ctx.close();
  }
  { // a fallback note (no AI used) has no Report link
    const {page, ctx} = await open();
    await aiDraft(page, {ai: false, note: 'Offline, so I used the built-in builder.'});
    check(await page.$eval('.ainote', n => !n.querySelector('a.aireport') && n.textContent.includes('Offline')), 'a built-in (non-AI) plan has no Report link');
    await ctx.close();
  }
  { // Arabic (RTL) is translated
    const {page, ctx} = await open({lang: 'ar'});
    await aiDraft(page, {ai: true, remaining: 1});
    const t = await page.$eval('a.aireport', a => a.textContent);
    check(t.includes('إبلاغ'), 'Arabic shows the translated Report label');
    await page.screenshot({path: path.join(ART, 'ai-report-ar.png')});
    await ctx.close();
  }
  // PayPal donate: removed everywhere (the app is paid). Support email stays in both.
  for (const android of [false, true]) {
    const {page, ctx} = await open({android});
    await page.click('#tabs button[data-tab="settings"]');
    await page.waitForSelector('#setSec-data');
    await page.click('#setSec-data');
    await sleep(300);
    const r = await page.evaluate(() => ({donate: !!document.querySelector('a[href*="paypal"]'), mail: !!document.querySelector('a[href^="mailto:simpleliftsupport@gmail.com"]'), hint: document.body.textContent.includes('a copy is also sent to your account')}));
    check(!r.donate, (android ? 'Android app' : 'website') + ': no PayPal donate button');
    check(r.mail, (android ? 'Android' : 'website') + ': Email support still shown');
    check(!r.hint, (android ? 'Android' : 'website') + ': Settings no longer says the error log is sent to the account');
    await page.screenshot({path: path.join(ART, `settings-${android ? 'android' : 'web'}.png`), fullPage: true});
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (failed) { console.error(`play-fixes: ${failed} check(s) failed`); process.exit(1); }
console.log('play-fixes: all checks passed');
