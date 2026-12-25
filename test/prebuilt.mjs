// Pre-built plans + shared plan links in headless Chrome (web, and a fake Android app for the paywall).
// Run: node test/prebuilt.mjs   SHOT_DIR=/path saves phone-size screenshots.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path'; import os from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
import { chromePath } from './browser-env.mjs';
import { stageWorker } from '../worker/test/load-worker.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8881;
let failed = 0; const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(file).pipe(res);
});

// Real worker code behind a fake D1, reached through request interception.
const bdir = stageWorker(path.join(os.tmpdir(), 'sl-share-worker-build'));
const W = (await import(pathToFileURL(path.join(bdir, 'index.mjs')).href)).default;
function fakeDB() {
  const shares = new Map(), rl = new Map();
  return { shares, prepare(sql) { let a = []; const st = { bind(...x) { a = x; return st; },
    async run() { if (/^INSERT INTO shared_plans/.test(sql)) shares.set(a[0], { plan: a[1], expires: a[3] }); return {}; },
    async first() {
      if (/INSERT INTO rl/.test(sql)) { const v = (rl.get(a[0]) || 0) + 1; rl.set(a[0], v); return { n: v }; }
      if (/FROM shared_plans/.test(sql)) { const r = shares.get(a[0]); return r ? { plan: r.plan, expires: r.expires } : null; }
      return null; } }; return st; } };
}
const DB = fakeDB();
const WENV = { ALLOWED_ORIGIN: 'http://127.0.0.1:' + PORT, DB };
const apiLog = [];

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-pb-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const errs = [];
  const SHOT = process.env.SHOT_DIR; if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
  const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, name) }); };

  async function open({ native = false, subscribed = false, query = '', plans = null } = {}) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.setRequestInterception(true);
    page.on('request', async req => {
      const u = req.url();
      if (/workers\.dev|\/plans\/share|\/ai\//.test(u) && !u.startsWith('http://127.0.0.1')) {
        apiLog.push(req.method() + ' ' + u);
        if (page.__offlineShare && /plans\/share/.test(u)) return req.abort('internetdisconnected');
        const h = req.headers();
        const r = await W.fetch(new Request(u, { method: req.method(), headers: { 'Content-Type': 'application/json', Origin: h.origin || '' }, body: req.method() === 'POST' ? req.postData() : undefined }), WENV);
        const hd = {}; r.headers.forEach((v, k) => { hd[k] = v; }); hd['access-control-allow-origin'] = '*';
        return req.respond({ status: r.status, headers: hd, body: await r.text() });
      }
      req.continue();
    });
    await page.evaluateOnNewDocument((native, subscribed) => {
      window.__shared = [];
      if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
        PlayBilling: { restore: async () => ({ purchases: subscribed ? [{ purchaseToken: 't', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }] : [], code: 0 }),
          getProducts: async () => ({ products: [], code: 0 }), purchase: async () => ({}), acknowledge: async () => ({ ok: true }), addListener: () => ({ remove() {} }) },
        Share: { share: async o => { window.__shared.push(o); return {}; } } } };
    }, native, subscribed);
    await page.goto('http://127.0.0.1:' + PORT + '/' + query, { waitUntil: 'domcontentloaded' });
    await page.evaluate(plans => {
      localStorage.clear();
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() }));
      if (plans) localStorage.setItem('simplelift_v1', JSON.stringify({ version: 1, settings: { units: 'lb', unitsChosen: true }, plans, activePlanId: plans[0].id, history: [], active: null, updatedAt: 1 }));
    }, plans);
    await page.goto('http://127.0.0.1:' + PORT + '/' + query, { waitUntil: 'domcontentloaded' }); // reload() would drop ?share=
    await sleep(900);
    return page;
  }
  const tap = async (p, sel) => { await p.click(sel); await sleep(250); };
  const wall = p => p.evaluate(() => !!document.querySelector('#paywall'));
  const view = p => p.evaluate(() => route.v);

  // ---- web: flow ----
  let p = await open();
  await p.evaluate(() => go('chooser')); await sleep(200);
  check(await p.$('.pb-entry') !== null && /Pre-built plans/.test(await p.$eval('.pb-entry', e => e.innerText)), 'New plan screen has the Pre-built plans card');
  await shot(p, '1-new-plan.png');
  await tap(p, '.pb-entry');
  check(await view(p) === 'pbQ', 'card opens question 1');
  check(await p.$$eval('.pb-opt', x => x.length) === 6 && await p.$('.pb-opt[data-v="any"]') !== null, 'goal question: 5 big option cards + Any');
  await tap(p, '.pb-opt[data-v="lose"]');
  check(await view(p) === 'pbQ' && await p.evaluate(() => PB.S.step === 0), 'tap selects, does not advance');
  const c0 = await p.$eval('.pb-count', e => e.innerText);
  await tap(p, '[data-act="pbNext"]');
  await tap(p, '.pb-opt[data-v="full"]'); await tap(p, '[data-act="pbNext"]');
  await tap(p, '.pb-opt[data-v="3"]');
  const c3 = await p.$eval('.pb-count', e => e.innerText);
  check(/plans? match/.test(c0) && /plans? match/.test(c3) && c0 !== c3, 'live "N plans match" count updates (' + c0 + ' -> ' + c3 + ')');
  await shot(p, '2-question.png');
  await tap(p, '[data-act="pbNext"]');
  await tap(p, '.pb-opt[data-v="beginner"]'); await tap(p, '[data-act="pbNext"]');
  check(await p.$$eval('.pb-opt', x => x.length) === 6, 'session length question: 20 min, 30 min, 45 min, 1 hr, 1.5 hr + Any');
  await tap(p, '.pb-opt[data-v="any"]'); await tap(p, '[data-act="pbNext"]');
  check(await view(p) === 'pbRes' && await p.$$eval('.pb-plan', x => x.length) === 2, 'results list the matching plans');
  check(!/weeks\b/.test(await p.$eval('#view', e => e.innerText)), 'no fixed plan length shown (plans are continuous)');
  await shot(p, '3-results.png');
  await tap(p, '.pb-plan');
  check(await view(p) === 'pbPlan', 'tapping a plan opens the preview');
  const dt = await p.$eval('#view', e => e.innerText);
  check(/Week 1/.test(dt) && /3 days\/week/.test(dt) && /Beginner/.test(dt) && /Full gym/.test(dt) && /Use your own weights/.test(dt) && /Start this plan/.test(dt), 'preview: summary, days/week, level, equipment, week tabs, start');
  check(!/\d+\s*(lb|kg)\b/.test(dt), 'preview shows no weights');
  await tap(p, '[data-act="pbNextWeek"]');
  check(await p.evaluate(() => PB.S.week === 2) && /Week 2/.test(await p.$eval('.pb-wkline', e => e.innerText)), 'preview Next week shows week 2');
  await tap(p, '[data-act="pbRepeat"]');
  check(await p.evaluate(() => PB.S.week === 2), 'preview Repeat week stays on the same week');

  // AI edit (AI unavailable: not signed in -> built-in change requests)
  await p.type('#pbAiText', 'swap squats for leg press');
  await tap(p, '[data-act="pbAiSend"]'); await sleep(500);
  check(await p.$('.pb-prev') !== null && /Leg Press/.test(await p.$eval('.pb-prev', e => e.innerText)), 'AI edit box shows a Preview of change');
  check(/9 of 10 AI edits left today/.test(await p.$eval('.pb-ai', e => e.innerText)), 'daily cap counter: 9 of 10 AI edits left today');
  await p.evaluate(() => document.querySelector('.pb-ai').scrollIntoView({ block: 'center' }));
  await shot(p, '5-preview-ai-edit.png');
  await tap(p, '[data-act="pbAiUndo"]');
  check(await p.$('.pb-prev') === null && !/Leg Press/.test(await p.$eval('.pb-ex', e => e.innerText)), 'Undo discards the previewed change');
  await p.type('#pbAiText', 'swap squats for leg press');
  await tap(p, '[data-act="pbAiSend"]'); await sleep(500);
  await tap(p, '[data-act="pbAiApply"]');
  check(/Leg Press/.test(await p.$eval('.pb-ex', e => e.innerText)), 'Apply applies the change');
  await tap(p, '[data-act="pbAiUndo"]');
  check(!/Leg Press/.test(await p.$eval('.pb-ex', e => e.innerText)), 'Undo after Apply restores the plan');

  // edit by hand before starting -> existing editor
  await tap(p, '[data-act="pbEdit"]');
  check(await view(p) === 'editor' && await p.evaluate(() => !!draft.pb && draft.days.some(d => d.exercises.length)), 'Edit by hand opens the existing plan editor with the pre-built plan');
  await p.evaluate(() => { stack = []; go('pbPlan', {}, false); }); await sleep(200);

  // start on web (not locked)
  if (await view(p) !== 'pbPlan') await p.evaluate(() => go('pbPlan'));
  await tap(p, '[data-act="pbStart"]'); await sleep(300);
  const saved = await p.evaluate(() => { const pl = Store.activePlan(); return pl && { pb: pl.pb, n: db().plans.length, w: JSON.stringify(pl).includes('"weight":""') }; });
  check(saved && saved.n === 1 && saved.pb && saved.pb.week === 2, 'Start this plan saves it as the active plan (week counter kept)');
  await p.evaluate(() => { stack = []; go('home', {}, false); }); await sleep(200);
  check(/Week 2/.test(await p.$eval('.pb-started', e => e.innerText)), 'Today shows the running week counter');
  await tap(p, '[data-act="pbSNext"]');
  check(await p.evaluate(() => Store.activePlan().pb.week === 3), 'started plan: Next week -> Week 3');
  await tap(p, '[data-act="pbSRepeat"]');
  check(await p.evaluate(() => Store.activePlan().pb.week === 3), 'started plan: Repeat week stays at Week 3');
  await p.evaluate(() => { const pl = Store.activePlan(); pl.pb.week = 8; Store.save(); render(); });
  check(await p.$('.pb-nudge') !== null && /Want to switch things up\?/.test(await p.$eval('.pb-nudge', e => e.innerText)), 'week 8: optional "Want to switch things up?" nudge');
  await tap(p, '[data-act="pbNudgeX"]');
  check(await p.$('.pb-nudge') === null, 'nudge can be dismissed');
  await tap(p, '[data-act="pbAiOpen"]');
  check(await p.$('#pbAiText') !== null, 'started plan has the Edit with AI box');

  // edit started plan in the editor
  await p.evaluate(() => { const pl = Store.activePlan(); openDraft(clone(pl)); go('editor'); }); await sleep(200);
  check(await p.$('[data-act="sharePlan"][data-id="draft"]') !== null, 'plan editor has a Share button');

  // ---- closest matches ----
  await p.evaluate(() => { PB.S.a = { goal: 'muscle', equip: 'body', days: 6, level: 'advanced', mins: 20 }; PB.S.res = null; stack = []; go('pbRes', {}, false); }); await sleep(200);
  const ct = await p.$eval('#view', e => e.innerText);
  check(/No exact matches/.test(ct) && /Closest matches/.test(ct) && /Closest:/.test(ct), 'no exact match -> Closest matches with what differs');
  await shot(p, '4-closest.png');

  // ---- share link: create, open, import ----
  const planId = await p.evaluate(() => db().plans[0].id);
  await p.evaluate(() => { stack = []; go('plans', {}, false); }); await sleep(200);
  check(await p.$('.pb-share[data-id="' + planId + '"]') !== null, 'Plans list has a Share button on each plan');
  const link = await p.evaluate(async id => PlanShare.createLink(Store.plan(id)), planId);
  check(/\/p\/[A-Za-z0-9]{8}$/.test(link), 'Share creates a short link (' + link.replace(/^https:\/\/[^/]+/, '') + ')');
  const stored = [...DB.shares.values()].map(x => x.plan).join('');
  check(stored && !/weight/.test(stored), 'shared plan stored without weights');
  const sid = link.split('/p/')[1];
  await p.evaluate(id => PlanShare.sharePlan(Store.plan(id)), planId);
  await p.close();

  // friend opens the link on the web
  p = await open({ query: '?share=' + sid });
  await sleep(600);
  check(await view(p) === 'shared' && /Friend shared a plan/.test(await p.$eval('#view', e => e.innerText)) && /Add to my plans/.test(await p.$eval('#view', e => e.innerText)), 'opening the link shows "Friend shared a plan" preview with Add to my plans');
  await shot(p, '6-shared-plan.png');
  const before = await p.evaluate(id => JSON.stringify(Store.plan(id).days.map(d => [d.name, !!d.rest, d.exercises.map(e => [e.name, e.sets, e.repMin, e.repMax])])), planId).catch(() => null);
  await tap(p, '[data-act="psAdd"]'); await sleep(300);
  const imported = await p.evaluate(() => { const pl = db().plans[db().plans.length - 1]; return JSON.stringify(pl.days.map(d => [d.name, !!d.rest, d.exercises.map(e => [e.name, e.sets, e.repMin, e.repMax])])) + '|' + db().plans.length + '|' + JSON.stringify(pl).match(/"weight":[^,]*/g).every(x => x === '"weight":""'); });
  const orig = [...DB.shares.values()].map(x => JSON.parse(x.plan))[0];
  const origSig = JSON.stringify(orig.days.map(d => [d.name, !!d.rest, d.exercises.map(e => [e.name, e.sets, e.repMin, e.repMax])]));
  check(imported.split('|')[0] === origSig && imported.split('|')[1] === '1' && imported.split('|')[2] === 'true', 'link create -> fetch -> import gives the same plan (days, exercises, sets x reps, no weights)');

  // offline share -> text fallback
  p.__offlineShare = true;
  const fb = await p.evaluate(async () => { const calls = []; navigator.share = async o => { calls.push(o); }; const r = await PlanShare.sharePlan(db().plans[0]); return { r, calls }; });
  check(fb.calls.length === 1 && !fb.calls[0].url && /Barbell|Squat|Press|Row|x/.test(fb.calls[0].text) && /play\.google\.com/.test(fb.calls[0].text), 'offline: falls back to sharing the plan as text with the Play link');
  await p.close();

  // ---- Android app, not subscribed ----
  p = await open({ native: true });
  await p.evaluate(() => go('chooser')); await sleep(200);
  await tap(p, '.pb-entry');
  for (const v of ['lose', 'full', '3', 'beginner', 'any']) { await tap(p, '.pb-opt[data-v="' + v + '"]'); await tap(p, '[data-act="pbNext"]'); }
  await tap(p, '.pb-plan');
  check(await view(p) === 'pbPlan' && !(await wall(p)), 'Android, not subscribed: questions, matches and preview are reachable before the paywall');
  await tap(p, '[data-act="pbStart"]'); await sleep(400);
  check(await wall(p) && /Start your 7-day free trial to unlock this plan/.test(await p.$eval('#paywall', e => e.innerText)), 'Start this plan shows "Start your 7-day free trial to unlock this plan"');
  check(await p.evaluate(() => db().plans.length === 0), 'plan not saved while locked');
  await shot(p, '7-trial-paywall.png');
  await p.close();

  // friend with the Android app, not subscribed, already has... new user: link preview then paywall on add
  p = await open({ native: true, query: '?share=' + sid });
  await sleep(700);
  check(await view(p) === 'shared' && !(await wall(p)), 'Android friend opening a shared link sees the preview before the paywall');
  await tap(p, '[data-act="psAdd"]'); await sleep(400);
  check(await wall(p) && await p.evaluate(() => db().plans.length === 0), 'friend importing while not subscribed hits the paywall');
  await p.close();

  // subscribed Android user
  p = await open({ native: true, subscribed: true, query: '?share=' + sid });
  await sleep(900);
  check(await view(p) === 'shared' && !(await wall(p)), 'subscribed user opening a shared link sees the preview');
  await tap(p, '[data-act="psAdd"]'); await sleep(300);
  check(await p.evaluate(() => db().plans.length === 1), 'subscribed user can add the shared plan');
  await p.evaluate(() => { stack = []; go('plans', {}, false); }); await sleep(200);
  await tap(p, '.pb-share');
  const sh = await p.evaluate(() => window.__shared);
  check(sh.length === 1 && /\/p\/[A-Za-z0-9]{8}$/.test(sh[0].url || '') && /workout plan/.test(sh[0].text || ''), 'Android share sheet gets the short link and a one-line message');
  await p.close();

  check(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close(); server.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
