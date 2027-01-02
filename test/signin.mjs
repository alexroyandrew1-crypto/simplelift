// Required sign-in: real clicks through legal -> sign-in -> email sign-up -> 6-digit code -> plan questions -> preview -> paywall,
// Google sign-in (fake Android plugin), log in, forgot password, guest data attached at first sign-in, existing signed-in users,
// sign out, Data & support changes, and the "Data & support" title fix.
// The real Worker code runs behind a fake D1 (sql.js); mail is captured instead of sent.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
import { artifactDir, chromePath } from './browser-env.mjs';
import { stageWorker } from '../worker/test/load-worker.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const initSqlJs = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'worker', 'node_modules', 'sql.js'));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8893;
const SHOTS = process.env.SHOT_DIR || artifactDir('sign-in');
fs.mkdirSync(SHOTS, { recursive: true });
let failed = 0; const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(file).pipe(res);
});

// ---- fake D1 + Worker ----
const SQL = await initSqlJs();
const sdb = new SQL.Database();
const WROOT = path.join(ROOT, 'worker');
sdb.exec(fs.readFileSync(path.join(WROOT, 'schema.sql'), 'utf8'));
for (const m of ['0003_ai.sql', '0004_plans_admin.sql', '0005_watches.sql']) { try { sdb.exec(fs.readFileSync(path.join(WROOT, 'migrations', m), 'utf8')); } catch (e) {} }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return { success: true }; } }
const DB = { prepare: s => new Stmt(s), batch: async list => { for (const s of list) await s.run(); } };
const mails = [];
const FETCH = async (url, opt) => {
  if (String(url).includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'at' }), { status: 200 });
  if (String(url).includes('gmail')) { const raw = JSON.parse(opt.body).raw.replace(/-/g, '+').replace(/_/g, '/'); const mime = Buffer.from(raw, 'base64').toString();
    mails.push({ text: Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString(), to: (mime.match(/^To: (.*)$/m) || [])[1] }); return new Response('{}', { status: 200 }); }
  return new Response('{}', { status: 404 });
};
const bdir = stageWorker(path.join(os.tmpdir(), 'sl-signin-worker-build'));
const W = (await import(pathToFileURL(path.join(bdir, 'index.mjs')).href)).default;
const WENV = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'http://127.0.0.1:' + PORT, FETCH, MAIL_FROM: 'no-reply@example.com', GMAIL_CLIENT_ID: 'id', GMAIL_CLIENT_SECRET: 's', GMAIL_REFRESH_TOKEN: 'r', GOOGLE_CLIENT_IDS: '' };
const lastCode = to => { const m = [...mails].reverse().find(x => !to || x.to === to); return m ? (m.text.match(/\b(\d{6})\b/) || [])[1] : null; };
const clearRl = () => sdb.run('DELETE FROM rl');
const rows = sql => { const st = sdb.prepare(sql); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; };

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-si-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const errs = [];

  async function open({ native = true, subscribed = false, data = null, auth = null, owner = null, google = null } = {}) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.setRequestInterception(true);
    page.on('request', async req => {
      const u = req.url();
      if (/workers\.dev/.test(u)) {
        if (/\/geo$/.test(u)) return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"country":null}' });
        if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' });
        const h = req.headers();
        const r = await W.fetch(new Request(u, { method: req.method(), headers: { 'Content-Type': 'application/json', Authorization: h.authorization || '', 'CF-Connecting-IP': '10.2.3.4' }, body: ['POST', 'PUT'].includes(req.method()) ? req.postData() : undefined }), WENV);
        const hd = {}; r.headers.forEach((v, k) => { hd[k] = v; }); hd['access-control-allow-origin'] = '*';
        return req.respond({ status: r.status, headers: hd, body: await r.text() });
      }
      if (/accounts\.google\.com/.test(u)) return req.abort();
      req.continue();
    });
    await page.evaluateOnNewDocument((native, subscribed, google) => {
      window.__googleCalls = [];
      if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
        PlayBilling: { restore: async () => ({ purchases: subscribed ? [{ purchaseToken: 't', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }] : [], code: 0 }),
          getProducts: async () => ({ products: [{ productId: 'simplelift_pro', offers: [
            { basePlanId: 'monthly', offerId: 'trial7', offerToken: 'm7', phases: [{ formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'CAD', billingPeriod: 'P1W', billingCycleCount: 1 }, { formattedPrice: 'CA$2.00', priceAmountMicros: 2000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1M' }] },
            { basePlanId: 'yearly', offerId: 'trial7', offerToken: 'y7', phases: [{ formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'CAD', billingPeriod: 'P7D', billingCycleCount: 1 }, { formattedPrice: 'CA$10.00', priceAmountMicros: 10000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1Y' }] }
          ] }], code: 0 }), purchase: async () => ({}), acknowledge: async () => ({ ok: true }), addListener: () => ({ remove() {} }) },
        ...(google ? { GoogleSignIn: { signIn: async o => { window.__googleCalls.push(o); return google; } } } : {}) } };
    }, native, subscribed, google);
    await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((data, auth, owner) => {
      localStorage.clear();
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      if (data) localStorage.setItem('simplelift_v1', JSON.stringify(data));
      if (auth) localStorage.setItem('simplelift_auth', JSON.stringify(auth));
      if (owner) localStorage.setItem('simplelift_owner', owner);
    }, data, auth, owner);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(900);
    return page;
  }
  // Real mouse click at the element's centre; fails if something is on top of it.
  const realTap = async (p, sel, label) => {
    await p.waitForSelector(sel, { timeout: 4000 }).catch(() => {});
    const el = await p.$(sel);
    if (!el) { check(false, 'real tap: missing ' + label + ' (' + sel + ')'); return false; }
    await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(150);
    const box = await el.boundingBox();
    if (!box) { check(false, 'real tap: not visible ' + label + ' (' + sel + ')'); return false; }
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const blocked = await p.evaluate((x, y, sel) => { const e = document.elementFromPoint(x, y); const t = document.querySelector(sel); return !e || !(t === e || t.contains(e)); }, x, y, sel);
    if (blocked) check(false, 'real tap on ' + label + ' is blocked by another element on top');
    await p.mouse.click(x, y);
    await sleep(450);
    return !blocked;
  };
  const type = async (p, sel, text) => { await realTap(p, sel, sel); await p.type(sel, text); };
  const state = p => p.evaluate(() => ({ view: route.v, gate: !!document.querySelector('#signInGate'), legal: !!document.querySelector('#legalGate'), wall: !!document.querySelector('#paywall'),
    plans: (db().plans || []).length, hist: (db().history || []).length, auth: JSON.parse(localStorage.getItem('simplelift_auth') || '{}'), owner: localStorage.getItem('simplelift_owner'), title: document.querySelector('#title').textContent,
    tabs: getComputedStyle(document.querySelector('#tabs')).display }));
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name) });
  const acceptTerms = async p => { await realTap(p, '#gateAge', '18+ checkbox'); await realTap(p, '#gateChk', 'terms checkbox'); await realTap(p, '[data-act="gateYes"]', 'Accept'); await sleep(600); };

  // ===== 1. Brand-new Android user: legal -> sign-in -> email sign-up -> code -> questions -> preview -> paywall =====
  let p = await open({ native: true });
  let s = await state(p);
  check(s.legal && !s.gate, 'fresh install: legal acceptance comes first, before sign-in');
  await acceptTerms(p);
  s = await state(p);
  check(s.gate && s.view === 'signin' && !s.wall, 'after accepting the terms: the sign-in screen shows, no paywall');
  check(s.tabs === 'none', 'sign-in screen hides the tab bar');
  const home = await p.$eval('#signInGate', e => e.innerText);
  check(/Continue with Google/.test(home) && /Sign up with email/.test(home) && /Log in/.test(home), 'sign-in screen offers Continue with Google, Sign up with email, and Log in');
  await shot(p, '1-sign-in.png');
  s = await state(p);
  check(s.gate, 'signed out: the app cannot be used before signing in');

  await realTap(p, '#siGoogle', 'Continue with Google');
  check(/not set up yet/.test(await p.$eval('#siMsg', e => e.textContent)), 'Google not configured on the server: tapping explains and email still works');

  await realTap(p, '#siEmailUp', 'Sign up with email');
  check(await p.$('#siPw') !== null && /Sign up with email/.test(await p.$eval('#signInGate h3', e => e.textContent)), 'Sign up with email opens the email + password form');
  await shot(p, '2-email-signup.png');
  await type(p, '#siEmail', 'newbie@example.com');
  await type(p, '#siPw', 'password 123');
  clearRl();
  await realTap(p, '#siUpBtn', 'Create account');
  await sleep(800);
  check(await p.$('#siCode') !== null, 'after sign-up: the 6-digit code screen shows');
  check(mails.some(m => m.to === 'newbie@example.com'), 'sign-up emailed a code');
  await shot(p, '3-code-entry.png');
  s = await state(p);
  check(s.gate, 'still gated before the code is entered');
  await type(p, '#siCode', '000000' === lastCode('newbie@example.com') ? '111111' : '000000');
  await realTap(p, '#siVerifyBtn', 'Verify (wrong code)');
  await sleep(500);
  check(/wrong|expired/i.test(await p.$eval('#siMsg', e => e.textContent)) && (await state(p)).gate, 'wrong code is rejected and the user stays on the code screen');
  await p.$eval('#siCode', e => { e.value = ''; });
  await type(p, '#siCode', lastCode('newbie@example.com'));
  await realTap(p, '#siVerifyBtn', 'Verify');
  await sleep(900);
  s = await state(p);
  check(!s.gate && s.view === 'home' && s.auth.verified === true, 'correct code signs in and opens the app');
  check(s.owner === 'newbie@example.com', 'local data is tagged as belonging to the new account');

  // onboarding before paywall still works after sign-in
  await realTap(p, '#tabs button[data-tab="plans"]', 'Plans tab');
  await realTap(p, '[data-act="chooser"]', 'New plan');
  await p.evaluate(() => ACT.pbOpenFlow()); await sleep(300); // Pre-built plans card removed from the chooser (df937cb); open the flow directly
  s = await state(p);
  check(s.view === 'pbQ' && !s.wall, 'signed-in new user: plan questions open before the paywall');
  for (const v of ['lose', 'full', '3', 'beginner', 'any']) { await realTap(p, '.pb-opt[data-v="' + v + '"]', 'option ' + v); await realTap(p, '[data-act="pbNext"]', 'Next'); }
  await realTap(p, '.pb-plan', 'a matching plan');
  s = await state(p);
  check(s.view === 'pbPlan' && !s.wall, 'signed-in new user: plan preview before the paywall');
  await realTap(p, '[data-act="pbStart"]', 'Start this plan');
  await sleep(400);
  s = await state(p);
  check(s.wall && /Start your 7-day free trial to unlock this plan/.test(await p.$eval('#paywall', e => e.innerText).catch(() => '')), 'Start this plan shows the trial paywall');
  await p.close();

  // ===== 2. Log in + forgot password with a code =====
  p = await open({ native: true });
  await acceptTerms(p);
  await realTap(p, '#siLogin', 'Log in');
  check(/Log in/.test(await p.$eval('#signInGate h3', e => e.textContent)), 'Log in opens the email login form');
  await type(p, '#siEmail', 'newbie@example.com');
  await type(p, '#siPw', 'wrong password');
  await realTap(p, '#siInBtn', 'Log in (wrong password)');
  await sleep(500);
  check((await state(p)).gate && /wrong/i.test(await p.$eval('#siMsg', e => e.textContent)), 'wrong password is rejected');
  await realTap(p, '#siForgot', 'Forgot password?');
  check(await p.$('#siForgotBtn') !== null, 'Forgot password opens');
  await shot(p, '4-forgot-password.png');
  clearRl();
  await realTap(p, '#siForgotBtn', 'Send code');
  await sleep(600);
  check(await p.$('#siCode') !== null && await p.$('#siPw') !== null, 'forgot password: code + new password screen');
  await shot(p, '4b-reset-code.png');
  await type(p, '#siCode', lastCode('newbie@example.com'));
  await type(p, '#siPw', 'brand new pass 9');
  await realTap(p, '#siResetBtn', 'Save new password');
  await sleep(900);
  s = await state(p);
  check(!s.gate && s.auth.email === 'newbie@example.com', 'reset with the emailed code signs in');
  await p.close();

  p = await open({ native: true });
  await acceptTerms(p);
  await realTap(p, '#siLogin', 'Log in');
  await type(p, '#siEmail', 'newbie@example.com');
  await type(p, '#siPw', 'brand new pass 9');
  await realTap(p, '#siInBtn', 'Log in');
  await sleep(900);
  s = await state(p);
  check(!s.gate && s.auth.email === 'newbie@example.com', 'existing email user logs in with the new password');
  await p.close();

  // ===== 3. Guest data on the phone is attached at first sign-in (existing account) =====
  const guest = { version: 1, settings: { units: 'lb', unitsChosen: true }, plans: [{ id: 'gp1', name: 'Guest Plan', created: 1, next: 0, days: [{ id: 'gd1', name: 'Day A', rest: false, exercises: [{ id: 'ge1', name: 'Squat', sets: 3, repMin: 5, repMax: 5, weight: '', rest: 90 }] }] }],
    activePlanId: 'gp1', history: [{ id: 'gh1', date: Date.now() - 864e5, planId: 'gp1', planName: 'Guest Plan', dayName: 'Day A', units: 'lb', exercises: [{ name: 'Squat', sets: [{ w: 100, r: 5, done: true }] }] }], active: null, updatedAt: Date.now() - 1000 };
  p = await open({ native: true, subscribed: true, data: guest });
  await acceptTerms(p);
  s = await state(p);
  check(s.gate && s.plans === 1 && s.hist === 1, 'existing not-signed-in user with data on the phone sees sign-in; data still on the phone');
  await realTap(p, '#siLogin', 'Log in');
  await type(p, '#siEmail', 'newbie@example.com');
  await type(p, '#siPw', 'brand new pass 9');
  await realTap(p, '#siInBtn', 'Log in');
  await sleep(1500);
  s = await state(p);
  const names = await p.evaluate(() => db().plans.map(x => x.name));
  check(!s.gate && names.includes('Guest Plan') && s.hist >= 1, 'signing in to an existing account keeps the plans and history made before sign-in (' + names.join(',') + ')');
  check(s.owner === 'newbie@example.com', 'guest data is now owned by the signed-in account');
  await sleep(3500);
  const uid = rows("SELECT id FROM users WHERE email='newbie@example.com'")[0];
  const blob = uid ? (rows("SELECT blob FROM data WHERE user_id='" + uid.id + "'")[0] || {}).blob || '' : '';
  check(/Guest Plan/.test(blob), 'the guest plan was uploaded to the account on the server');

  // ===== 4. Settings > Data & support =====
  await p.evaluate(() => go('settings', { sec: 'data' })); await sleep(400);
  s = await state(p);
  check(s.title === 'Data & support', 'Data & support title shows "&", not "&amp;" (got "' + s.title + '")');
  const d = await p.evaluate(() => ({ export: !!document.querySelector('[data-act="export"]'), restore: !!document.querySelector('[data-act="import"]'), reset: !!document.querySelector('[data-act="reset"]'),
    mail: !!document.querySelector('a[href^="mailto:"]'), out: !!document.querySelector('#view [data-act="acOut"]'), del: !!document.querySelector('#view [data-act="delAcct"]'), donate: !!document.querySelector('a[href*="paypal"]'),
    txt: document.querySelector('#view').innerText }));
  check(!d.export && !d.restore, 'Export backup and Restore from backup are removed');
  check(d.reset && d.mail, 'Reset all data and Email support stay');
  check(!d.out && !d.del, 'Data & support has no duplicate Sign out or Delete account');
  check(!d.donate && !/completely free|Donate/i.test(d.txt), 'no donation button or "free" message');
  await shot(p, '5-data-support.png');
  // other titles with "&"
  for (const l of ['en', 'de', 'id']) {
    const titles = await p.evaluate(async l => { await I18N.choose(l); const out = []; for (const sec of ['data']) { go('settings', { sec }); out.push(document.querySelector('#title').textContent); } return out; }, l);
    check(titles.every(x => !/&amp;/.test(x)), l + ': settings titles have no "&amp;" (' + titles.join(', ') + ')');
  }
  await p.evaluate(() => I18N.choose('en')); await sleep(200);

  // sign out from Account returns to the sign-in screen
  await p.evaluate(() => go('settings', { sec: 'account' })); await sleep(300);
  check(await p.evaluate(() => !!document.querySelector('#acctCard [data-act="acOut"]') && !!document.querySelector('#acctCard [data-act="delAcct"]')), 'Account has Sign out and Delete account');
  await realTap(p, '#view [data-act="acOut"]', 'Sign out');
  await sleep(300);
  const sb = await p.$$('.sheet button');
  for (const b of sb) { if ((await b.evaluate(x => x.textContent.trim())) === 'Sign out') { const bb = await b.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); } }
  await sleep(500);
  await sleep(900);
  s = await state(p);
  check(s.gate && !s.auth.token, 'after Sign out the sign-in screen shows again');
  await p.close();

  // ===== 5. Existing signed-in user stays signed in =====
  // a real session from the server (an unknown token would be signed out by the next sync, as before)
  const lg = await W.fetch(new Request('http://x/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'newbie@example.com', password: 'brand new pass 9' }) }), WENV);
  const realTok = (await lg.json()).token;
  p = await open({ native: true, subscribed: true, data: guest, auth: { token: realTok, email: 'newbie@example.com', verified: true }, owner: 'newbie@example.com' });
  await p.evaluate(() => localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() })));
  await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(900);
  s = await state(p);
  check(!s.gate && s.view === 'home', 'existing signed-in user stays signed in (no sign-in screen)');
  await p.close();

  // ===== 6. Continue with Google on Android (fake plugin) =====
  WENV.GOOGLE_CLIENT_IDS = '322886867106-hrhiqhtase72g6n9tu45tq9eku45mcul.apps.googleusercontent.com';
  p = await open({ native: true, subscribed: true, google: { idToken: 'fake-token' } });
  await acceptTerms(p);
  await realTap(p, '#siGoogle', 'Continue with Google');
  await sleep(500);
  const calls = await p.evaluate(() => window.__googleCalls);
  check(calls.length === 1, 'Continue with Google calls the Android GoogleSignIn plugin');
  check(calls[0] && calls[0].serverClientId === WENV.GOOGLE_CLIENT_IDS, 'Android GoogleSignIn plugin receives the configured web client id');
  check((await state(p)).gate && /could not be verified|not set up/i.test(await p.$eval('#siMsg', e => e.textContent).catch(() => '')), 'a Google token the server cannot verify does not sign in');
  await p.close();

  check(errs.length === 0, 'no page errors (' + errs.join(' | ') + ')');
  await browser.close();
  server.close();
  console.log(failed ? failed + ' failed' : 'all sign-in checks passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
