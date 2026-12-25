// Friends tab: real clicks through first-time display name, empty state, add by code, incoming request accept, feed,
// fist bump, privacy toggles, friend profile + copy plan, block, report, invite link prefill, offline, and 360 px tab labels.
// The real Worker code runs behind a fake D1 (sql.js). Screenshots go to SHOT_DIR.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
import { chromePath } from './browser-env.mjs';
import { stageWorker } from '../worker/test/load-worker.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const initSqlJs = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'worker', 'node_modules', 'sql.js'));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.PORT || 8897);
const SHOTS = process.env.SHOT_DIR || '/workspace/simplelift-mockups/friends-built';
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

const SQL = await initSqlJs();
const sdb = new SQL.Database();
const WROOT = path.join(ROOT, 'worker');
sdb.exec(fs.readFileSync(path.join(WROOT, 'schema.sql'), 'utf8'));
for (const m of fs.readdirSync(path.join(WROOT, 'migrations')).sort()) { try { sdb.exec(fs.readFileSync(path.join(WROOT, 'migrations', m), 'utf8')); } catch (e) {} }
class Stmt { constructor(sql) { this.sql = sql; this.args = []; } bind(...a) { this.args = a; return this; }
  _rows() { const st = sdb.prepare(this.sql); st.bind(this.args); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; }
  async first() { return this._rows()[0] || null; } async all() { return { results: this._rows() }; } async run() { this._rows(); return { success: true }; } }
const DB = { prepare: s => new Stmt(s), batch: async list => { for (const s of list) await s.run(); } };
const bdir = stageWorker(path.join(os.tmpdir(), 'sl-friends-worker-build'));
const W = (await import(pathToFileURL(path.join(bdir, 'index.mjs')).href)).default;
const WENV = { DB, PBKDF2_PASSES: '1', ALLOWED_ORIGIN: 'http://127.0.0.1:' + PORT, SHARE_APP_URL: 'http://127.0.0.1:' + PORT };
const rows = sql => { const st = sdb.prepare(sql); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; };
const api = async (method, p, b, tok) => { const res = await W.fetch(new Request('http://x' + p, { method, headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.9.0.' + Math.floor(Math.random() * 250), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: b ? JSON.stringify(b) : undefined }), WENV); return { s: res.status, j: await res.json().catch(() => null) }; };

// ---- seed accounts straight into D1 (register + verify), with workout history ----
const DAY = 864e5;
const monday = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); })();
let hid = 0;
const wk = (off, dayName, exs) => ({ id: 'h' + (++hid), date: Math.min(Date.now() - 6e4, monday + off * DAY + 10 * 36e5), planId: 'p1', planName: 'Fat Loss Full Body', dayName, units: 'lb', minutes: 48, exercises: exs });
const ex = (name, sets) => ({ name, sets: sets.map(([w, r]) => ({ w, r })) });
const plan = { id: 'p1', name: 'Fat Loss Full Body – Full Gym, 3 days', created: Date.now() - 35 * DAY, next: 0, days: [
  { id: 'd1', name: 'Day 1 · Full body', rest: false, exercises: [{ id: 'e1', name: 'Goblet squat', sets: 3, repMin: 12, repMax: 12, weight: '', rest: 90 }, { id: 'e2', name: 'Dumbbell bench press', sets: 3, repMin: 12, repMax: 12, weight: '', rest: 90 }] },
  { id: 'd2', name: 'Day 2 · Full body', rest: false, exercises: [{ id: 'e3', name: 'Lat pulldown', sets: 3, repMin: 12, repMax: 12, weight: '', rest: 90 }] }] };
async function account(email, history) {
  const reg = await api('POST', '/register', { email, password: 'correct horse 1' });
  sdb.run('UPDATE users SET verified=1 WHERE email=?', [email]);
  const tok = reg.j.token;
  const data = { version: 1, settings: { units: 'lb', unitsChosen: true }, plans: [plan], activePlanId: 'p1', history };
  await api('PUT', '/data', { data, updatedAt: Date.now() }, tok);
  return { email, tok, data };
}
const tz = new Date().getTimezoneOffset();
const me = await account('me@example.com', [wk(-8, 'Full body', [ex('Bench press', [[135, 5]])]), wk(0, 'Push Day', [ex('Bench press', [[145, 5]])]), wk(1, 'Leg Day', [ex('Back squat', [[185, 5]])])]);
const jordan = await account('jordan@example.com', [wk(-16, 'Push', [ex('Bench press', [[205, 5]])]), wk(-9, 'Push', [ex('Bench press', [[215, 5]])]), wk(-2, 'Push', [ex('Bench press', [[225, 5]])]),
  wk(0, 'Push Day', [ex('Bench press', [[225, 6]]), ex('Overhead press', [[95, 8]])]), wk(0.3, 'Pull Day', [ex('Lat pulldown', [[110, 12]])]), wk(1, 'Leg Day', [ex('Back squat', [[275, 5]])]), wk(1.2, 'Push Day', [ex('Bench press', [[230, 5]])]), wk(2, 'Pull Day', [ex('Barbell row', [[155, 8]])])]);
const riley = await account('riley@example.com', [wk(0, 'Full body', [ex('Goblet squat', [[50, 12]])])]);
const casey = await account('casey@example.com', []);
const sam = await account('sam@example.com', [wk(1, 'Full body', [ex('Goblet squat', [[50, 12]])]), wk(-6, 'Full body', [ex('Goblet squat', [[45, 12]])])]);
// friends set up through the API for the other accounts
const prof = async (a, name) => (await api('POST', '/friends/profile', { name, tz }, a.tok)).j.profile;
const pj = await prof(jordan, 'Jordan'), pr = await prof(riley, 'Riley'), pc = await prof(casey, 'Casey'), ps = await prof(sam, 'Sam');
await api('POST', '/friends/privacy', { share: true }, jordan.tok);
await api('POST', '/friends/privacy', { share: true }, sam.tok);
const uidOf = email => rows("SELECT id FROM users WHERE email='" + email + "'")[0].id;

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-fr-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const errs = [];
  let offline = false;
  async function open(acct, { width = 390, url = '/' } = {}) {
    const page = await browser.newPage();
    await page.setViewport({ width, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.setRequestInterception(true);
    page.on('request', async req => {
      const u = req.url();
      if (/workers\.dev/.test(u)) {
        if (offline) return req.abort('internetdisconnected');
        if (/\/geo$/.test(u)) return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"country":null}' });
        if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' });
        const h = req.headers();
        const r = await W.fetch(new Request(u, { method: req.method(), headers: { 'Content-Type': 'application/json', Authorization: h.authorization || '', 'CF-Connecting-IP': '10.2.3.4' }, body: ['POST', 'PUT'].includes(req.method()) ? (req.postData() || '{}') : undefined }), WENV);
        const hd = {}; r.headers.forEach((v, k) => { hd[k] = v; }); hd['access-control-allow-origin'] = '*';
        return req.respond({ status: r.status, headers: hd, body: await r.text() });
      }
      req.continue();
    });
    await page.evaluateOnNewDocument(() => {
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
        PlayBilling: { restore: async () => ({ purchases: [{ purchaseToken: 't', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }], code: 0 }),
          getProducts: async () => ({ products: [], code: 0 }), purchase: async () => ({}), acknowledge: async () => ({ ok: true }), addListener: () => ({ remove() {} }) } } };
    });
    await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((data, auth, owner) => {
      localStorage.clear();
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() }));
      localStorage.setItem('simplelift_v1', JSON.stringify(data));
      localStorage.setItem('simplelift_auth', JSON.stringify(auth));
      localStorage.setItem('simplelift_owner', owner);
    }, acct.data, { token: acct.tok, email: acct.email, verified: true }, acct.email);
    await page.goto('http://127.0.0.1:' + PORT + url, { waitUntil: 'domcontentloaded' });
    await sleep(1200);
    return page;
  }
  const realTap = async (p, sel, label) => {
    await p.waitForSelector(sel, { timeout: 5000 }).catch(() => {});
    const el = await p.$(sel);
    if (!el) { check(false, 'real tap: missing ' + label + ' (' + sel + ')'); return false; }
    await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(150);
    const box = await el.boundingBox();
    if (!box) { check(false, 'real tap: not visible ' + label + ' (' + sel + ')'); return false; }
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const blocked = await p.evaluate((x, y, sel) => { const e = document.elementFromPoint(x, y); const t = document.querySelector(sel); return !e || !(t === e || t.contains(e)); }, x, y, sel);
    if (blocked) check(false, 'real tap on ' + label + ' is blocked by another element on top');
    await p.mouse.click(x, y);
    await sleep(500);
    return !blocked;
  };
  const type = async (p, sel, text) => { await realTap(p, sel, sel); await p.type(sel, text); };
  const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name) });
  const text = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => '');
  const view = p => p.evaluate(() => route.v);
  // nothing interactive hidden behind the bottom nav: scroll to the bottom and check the last element ends above the nav
  const navClear = async (p, label) => {
    const r = await p.evaluate(async () => { window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 200));
      const nav = document.querySelector('#tabs').getBoundingClientRect();
      const els = [...document.querySelectorAll('#view button, #view input, #view .card, #view .fr-links')].filter(e => e.getBoundingClientRect().height > 0);
      const last = els.map(e => e.getBoundingClientRect().bottom).sort((a, b) => b - a)[0] || 0;
      return { navTop: nav.top, last, ok: last <= nav.top + 1 }; });
    await p.evaluate(() => window.scrollTo(0, 0));
    check(r.ok, label + ': content ends above the bottom nav (last ' + Math.round(r.last) + ', nav top ' + Math.round(r.navTop) + ')');
  };

  // ===== tab bar =====
  let p = await open(me);
  const tabs = await p.$$eval('#tabs button', bs => bs.map(b => b.dataset.tab));
  check(JSON.stringify(tabs) === JSON.stringify(['home', 'plans', 'history', 'friends', 'settings']), 'bottom nav: Today / Plans / Progress / Friends / Settings (' + tabs.join(',') + ')');
  await realTap(p, '#tabs button[data-tab="friends"]', 'Friends tab');
  await p.waitForSelector('#frNamePick', { timeout: 6000 }).catch(() => {});
  check(await p.$('#frNamePick') !== null, 'first time opening Friends: display name picker');
  check((await text(p, '#title')) === 'Friends', 'Friends title');
  await shot(p, '0-display-name.png');
  await type(p, '#frName', 'Alex');
  await realTap(p, '[data-act="frSaveName"]', 'Continue');
  await p.waitForSelector('#frEmpty', { timeout: 6000 }).catch(() => {});
  check(await p.$('#frEmpty') !== null, 'no friends yet: empty state with code + invite');
  check(rows("SELECT name FROM friend_profiles WHERE user_id='" + uidOf('me@example.com') + "'")[0]?.name === 'Alex', 'display name saved on the server');
  check(await p.$('#frEmpty .fr-qr path') !== null, 'QR code drawn on the empty state');
  await shot(p, '7-empty-no-friends.png');
  await navClear(p, 'empty state');

  // ===== add friend by code =====
  await realTap(p, '#frEmpty [data-act="frAdd"]', "Enter a friend's code");
  await p.waitForSelector('#frCodeIn', { timeout: 5000 }).catch(() => {});
  check((await view(p)) === 'frAdd', 'Add friend screen opens');
  check(await p.$('.fr-qr path') !== null, 'QR code of the invite link on Add friend');
  const myCode = (await text(p, '#frMyCode')).trim();
  check(/^SL-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/.test(myCode), 'own friend code shown: ' + myCode);
  await shot(p, '2-add-friend.png');
  await type(p, '#frCodeIn', 'ZZZZ');
  await realTap(p, '[data-act="frSendCode"]', 'Add');
  check(/No one has that friend code/.test(await text(p, '#frCodeErr')), 'unknown code shows an error');
  await p.$eval('#frCodeIn', e => { e.value = ''; });
  await type(p, '#frCodeIn', pj.code.slice(3));
  await realTap(p, '[data-act="frSendCode"]', 'Add');
  await sleep(600);
  check(/Jordan/.test(await text(p, '#view')) && /Waiting/.test(await text(p, '#view')), 'request to Jordan sent, shows as sent/waiting');
  // Jordan accepts through the API
  await api('POST', '/friends/accept', { id: uidOf('me@example.com') }, jordan.tok);
  // Riley and Casey send requests to me
  await api('POST', '/friends/request', { code: myCode }, riley.tok);
  await api('POST', '/friends/request', { code: myCode }, casey.tok);
  await realTap(p, '#back', 'Back');
  await sleep(300);
  await p.evaluate(() => Friends.load(true)); await sleep(900);
  check(await p.$('#frBoard') !== null, 'Friends home shows the weekly board once there is a friend');
  const boardTxt = await text(p, '#frBoard');
  check(/Jordan/.test(boardTxt) && /You/.test(boardTxt), 'board lists Jordan and You');
  check(await p.$('#frReqBan') !== null, 'pending requests banner on Friends home');
  const feedTxt = await text(p, '#view');
  check(/Jordan finished/.test(feedTxt), 'feed shows a friend finishing a workout');
  check(/Jordan hit a PR/.test(feedTxt) && /lb × /.test(feedTxt), 'feed shows a PR with weight by default');
  await shot(p, '1-friends-home.png');
  await navClear(p, 'friends home');

  // fist bump
  const before = await p.$eval(".fr-bump", e => e.textContent.replace(/[^0-9]/g, "").trim());
  await realTap(p, '.fr-bump', 'fist bump');
  await sleep(500);
  const after = await p.$eval(".fr-bump", e => ({ t: e.textContent.replace(/[^0-9]/g, "").trim(), on: e.classList.contains("on") }));
  check(after.on && +after.t === +before + 1, 'fist bump toggles on and counts (' + before + ' -> ' + after.t + ')');
  check(rows('SELECT COUNT(*) n FROM friend_bumps')[0].n === 1, 'fist bump stored on the server');
  await shot(p, '1b-friends-home-bumped.png');

  // ===== accept a request =====
  await realTap(p, '#frReqBan', 'requests banner');
  await p.waitForSelector('[data-act="frAccept"]', { timeout: 5000 }).catch(() => {});
  check((await p.$$('[data-act="frAccept"]')).length === 2, 'two incoming requests (Riley, Casey)');
  await shot(p, '2b-add-friend-requests.png');
  await realTap(p, '[data-act="frAccept"]', 'Accept');
  await sleep(600);
  check((await p.$$('[data-act="frAccept"]')).length === 1, 'accept removes the request');
  const dec = await p.$$('[data-act="frDecline"]');
  await realTap(p, '[data-act="frDecline"]', 'Decline');
  await sleep(600);
  check((await p.$$('[data-act="frAccept"]')).length === 0, 'decline removes the request');
  check(rows("SELECT COUNT(*) n FROM friend_links WHERE status='accepted'").length && rows("SELECT COUNT(*) n FROM friend_links WHERE status='accepted'")[0].n === 2, 'two friendships accepted');
  await navClear(p, 'add friend');

  // ===== friend profile =====
  await realTap(p, '#back', 'Back');
  await sleep(400);
  const jid = uidOf('jordan@example.com');
  await realTap(p, '.fr-brow[data-id="' + jid + '"]', 'Jordan on the board');
  await p.waitForSelector('.fr-hero', { timeout: 5000 }).catch(() => {});
  check((await view(p)) === 'frProfile' && /Jordan/.test(await text(p, '.fr-hero')), 'friend profile opens from the board');
  check((await text(p, '#title')) === 'Jordan', 'profile title is the friend name');
  check(await p.$('#frPlan') !== null && /Fat Loss Full Body/.test(await text(p, '#frPlan')), 'current plan card shown');
  check(/lb × /.test(await text(p, '.fr-prs')), 'recent PRs show weights by default');
  await realTap(p, '#frHead', 'overflow menu');
  check(await p.$('#frMenu') !== null && /Remove friend/.test(await text(p, '#frMenu')) && /Block/.test(await text(p, '#frMenu')) && /Report/.test(await text(p, '#frMenu')), 'overflow menu: Remove friend, Block, Report');
  await shot(p, '3-friend-profile-menu.png');
  await realTap(p, '#frHead', 'close menu');
  await shot(p, '3b-friend-profile.png');
  await navClear(p, 'friend profile');
  const plansBefore = await p.evaluate(() => db().plans.length);
  await realTap(p, '[data-act="frCopyPlan"]', 'Copy this plan');
  await sleep(500);
  const plansAfter = await p.evaluate(() => ({ n: db().plans.length, v: route.v, names: db().plans.map(x => x.name) }));
  check(plansAfter.n === plansBefore + 1 && plansAfter.names.some(x => /Fat Loss Full Body/.test(x)), "Copy this plan adds the friend's plan to my plans");

  // ===== privacy =====
  await realTap(p, '#tabs button[data-tab="friends"]', 'Friends tab');
  await sleep(600);
  await realTap(p, '[data-act="frPrivacy"]', 'Friends privacy');
  await p.waitForSelector('.fr-master', { timeout: 5000 }).catch(() => {});
  check(/Private/.test(await text(p, '.fr-status')), 'privacy starts Private');
  await shot(p, '4-privacy-private.png');
  await realTap(p, '[data-act="frToggle"][data-k="share"]', 'Share with friends');
  await sleep(500);
  check(rows("SELECT share_all FROM friend_profiles WHERE user_id='" + uidOf('me@example.com') + "'")[0].share_all === 1, 'master switch saved on the server');
  check((await p.$eval('[data-act="frToggle"][data-k="share"]', e => e.getAttribute('aria-checked'))) === 'true', 'master switch shows on');
  await realTap(p, '[data-act="frToggle"][data-k="prWeights"]', 'Show weights on PRs');
  await sleep(500);
  check(rows("SELECT share_pr_weights FROM friend_profiles WHERE user_id='" + uidOf('me@example.com') + "'")[0].share_pr_weights === 0, 'PR weights toggle saved off');
  await shot(p, '4b-privacy-sharing.png');
  await navClear(p, 'privacy');
  // Jordan sees my PRs without weights
  const jp = await api('GET', '/friends/user/' + uidOf('me@example.com'), null, jordan.tok);
  check(jp.j.prs && jp.j.prs.length >= 1 && jp.j.prs.every(x => x.w === undefined), 'friend receives my PRs as reps only after toggling weights off');

  // ===== report =====
  await realTap(p, '#back', 'Back');
  await sleep(300);
  await realTap(p, '.fr-brow[data-id="' + jid + '"]', 'Jordan on the board');
  await p.waitForSelector('.fr-hero', { timeout: 5000 }).catch(() => {});
  await realTap(p, '#frHead', 'overflow menu');
  await realTap(p, '#frMenu [data-act="frReport"]', 'Report');
  await p.waitForSelector('#frReport', { timeout: 4000 }).catch(() => {});
  const reasons = await p.$$eval('#frReport input[name="frReason"]', xs => xs.map(x => x.value));
  check(JSON.stringify(reasons) === JSON.stringify(['harassment', 'inappropriate_name', 'spam', 'other']), 'report reasons: harassment, inappropriate name, spam, other');
  await shot(p, '8-report.png');
  await realTap(p, '#frReport input[value="spam"]', 'Spam');
  await type(p, '#frNote', 'keeps sending junk');
  console.log('NOTE', JSON.stringify(await p.$eval('#frNote', e => e.value)), await p.evaluate(() => document.activeElement && document.activeElement.id));
  const sendBtn = await p.$$('.sheet [data-sv]');
  for (const b of sendBtn) if ((await b.evaluate(x => x.textContent.trim())) === 'Send report') { const bb = await b.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
  await sleep(700);
  console.log('REPORTS', JSON.stringify(rows('SELECT reason,note FROM friend_reports')), await p.evaluate(() => document.querySelector('#toast').textContent)); check(rows("SELECT COUNT(*) n FROM friend_reports WHERE reason='spam' AND note='keeps sending junk'")[0].n === 1, 'report stored server-side for review');

  // ===== block =====
  const rid = await p.evaluate(j => (Friends.S.data.friends.find(f => f.id !== j) || {}).id, jid);
  const rname = await p.evaluate(id => (Friends.S.data.friends.find(f => f.id === id) || {}).name, rid);
  const rtok = rname === 'Riley' ? riley.tok : casey.tok;
  await realTap(p, '#back', 'Back');
  await sleep(300);
  await realTap(p, '.fr-brow[data-id="' + rid + '"]', 'second friend on the board');
  await p.waitForSelector('.fr-hero', { timeout: 5000 }).catch(() => {});
  await realTap(p, '#frHead', 'overflow menu');
  await realTap(p, '#frMenu [data-act="frBlock"]', 'Block');
  await p.waitForSelector('.sheet', { timeout: 4000 }).catch(() => {});
  const blk = await p.$$('.sheet [data-sv]');
  for (const b of blk) if ((await b.evaluate(x => x.textContent.trim())) === 'Block') { const bb = await b.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
  await sleep(900);
  check((await view(p)) === 'friends', 'after block, back on Friends home');
  check(!(await text(p, '#frBoard')).includes(rname), 'blocked friend removed from the board');
  check(rows("SELECT COUNT(*) n FROM friend_blocks WHERE blocked='" + rid + "'")[0].n === 1, 'block stored');
  check((await api('POST', '/friends/request', { code: myCode }, rtok)).j.error === 'code_not_found', 'blocked person cannot send a new request');

  // ===== offline =====
  offline = true;
  await p.evaluate(() => { Friends.S.at = 0; Friends.S.errAt = 0; });
  await p.evaluate(() => Friends.load(true)); await sleep(900);
  console.log('OFFLINE', await view(p), JSON.stringify(await p.evaluate(() => ({err: Friends.S.err, off: Friends.S.offline, loading: Friends.S.loading, data: !!Friends.S.data}))), await p.$('#frErr') !== null, await p.$('#frBoard') !== null);
  check(await p.$('#frErr') !== null && await p.$('#frBoard') !== null, 'offline: message shown, last loaded board still visible');
  await shot(p, '9-offline.png');
  offline = false;
  await realTap(p, '[data-act="frReload"]', 'Try again');
  await sleep(900);
  check(await p.$('#frErr') === null, 'back online: retry clears the offline message');
  await p.close();

  // ===== invite link prefill =====
  p = await open(me, { url: '/?friend=' + ps.code });
  await sleep(1500);
  check((await view(p)) === 'frAdd' && (await p.$eval('#frCodeIn', e => e.value)) === ps.code.slice(3), 'invite link opens Add friend with the code prefilled');
  await shot(p, '6-invite-link-prefilled.png');
  await realTap(p, '[data-act="frSendCode"]', 'Add');
  await sleep(800);
  check(/Sam/.test(await text(p, '#view')) && /Waiting/.test(await text(p, '#view')), 'request sent from the invite link');
  await p.close();

  // ===== 360 px: tab labels readable, all languages =====
  p = await open(me, { width: 360 });
  const langs = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'tr', 'pl', 'zh', 'ja', 'ko', 'ar', 'hi', 'id'];
  const bad = [];
  for (const l of langs) {
    await p.evaluate(async l => { await I18N.use(l); }, l); await sleep(250);
    const r = await p.$$eval('#tabs button span', ss => ss.map(s => ({ t: s.textContent, cut: s.scrollWidth > s.clientWidth + 1, w: s.getBoundingClientRect().width })));
    if (r.some(x => x.cut || !x.t.trim())) bad.push(l + ':' + JSON.stringify(r));
    if (l === 'en' || l === 'de' || l === 'ar') await shot(p, 'tabs-360-' + l + '.png');
  }
  check(bad.length === 0, '360 px: all 5 tab labels fit in all 16 languages ' + bad.join(' '));
  await p.evaluate(async () => { await I18N.use('en'); });
  await p.close();

  check(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
