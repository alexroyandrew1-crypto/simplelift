// In-app AI content reporting (report sheet -> POST /ai/report, offline queue) and the website/PWA Google Play landing page.
// Run: node test/ai-report.mjs   (Puppeteer; screenshots go to ARTIFACTS_DIR/ai-report)
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { artifactDir, chromePath } from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART = artifactDir('ai-report');
const PORT = +(process.env.PORT_AIREPORT || 8913);
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- static checks ----
const ver = read('config.js').match(/APP_VERSION='(\d+)'/)[1];
const cache = read('sw.js').match(/const C='simplelift-v(\d+)'/)[1];
check(cache === ver && +ver >= 52, 'APP_VERSION and service worker cache match (v' + ver + ')');
check(/'aireport\.js'/.test(read('sw.js')) && /'weblock\.js'/.test(read('sw.js')), 'service worker precaches aireport.js and weblock.js');
const KEYS = ['air.title', 'air.msg', 'air.r.offensive', 'air.r.unsafe', 'air.r.wrong', 'air.r.other', 'air.note', 'air.notePh', 'air.priv', 'air.send', 'air.thanks', 'air.queued', 'wl.pitch', 'wl.sub', 'wl.play', 'wl.loading', 'wl.unavailable', 'wl.notFound', 'wl.friend', 'wl.get'];
for (const f of ['i18n.js', ...['es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'tr', 'pl', 'zh', 'ja', 'ko', 'ar', 'hi', 'id'].map(l => 'lang-' + l + '.js')]) {
  const s = read(f);
  const missing = KEYS.filter(k => !new RegExp('^"' + k.replace(/\./g, '\\.') + '": ".+",$', 'm').test(s));
  check(!missing.length, f + ' has all ' + KEYS.length + ' new report/landing strings' + (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''));
}
check(!/mailto:[^"']*AI(%20| )plan/i.test(['app-shell.js', 'app-views.js', 'app-actions.js', 'aireport.js'].map(read).join('\n')), 'the old mailto AI report is gone');

// ---- server ----
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + PORT;
const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-air-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });

const PLAN = { id: 'p1', name: 'My Plan', created: 1, next: 0, pb: { week: 1 }, days: [
  { id: 'd1', name: 'Full Body A', rest: false, exercises: [{ id: 'e1', name: 'Goblet Squat', sets: 3, repMin: 10, repMax: 12, weight: '', rest: 90 }, { id: 'e2', name: 'Dumbbell Bench Press', sets: 3, repMin: 8, repMax: 10, weight: '', rest: 90 }] },
  { id: 'd2', name: 'Rest', rest: true, exercises: [] }] };

// mode: 'ok' | 'offline' | 'fail500'
async function open({ native = true, dev = true, lang = 'en', query = '', signedIn = true, host = '127.0.0.1' } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = []; page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
  const sent = [];
  const state = { mode: 'ok' };
  await page.setRequestInterception(true);
  page.on('request', req => {
    const u = req.url();
    if (u.startsWith(BASE) || u.startsWith('http://localhost:' + PORT)) return req.continue();
    if (/\/ai\/report$/.test(u)) {
      let body = null; try { body = JSON.parse(req.postData() || 'null'); } catch {}
      sent.push({ body, auth: req.headers()['authorization'] || null, method: req.method() });
      if (state.mode === 'offline') return req.abort('internetdisconnected');
      if (state.mode === 'fail500') return req.respond({ status: 500, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '{}' });
      return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, body: '{"ok":true,"id":"r1"}' });
    }
    if (/\/ai\/plan$/.test(u)) {
      const days = JSON.parse(JSON.stringify(PLAN.days));
      days[0].exercises[0].name = 'Leg Press';
      return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, body: JSON.stringify({ plan: { name: 'My Plan', days }, remaining: 4 }) });
    }
    if (/\/plans\/share\//.test(u)) return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }, body: JSON.stringify({ plan: { name: 'Shared Push Day', days: PLAN.days } }) });
    return req.respond({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '{}' });
  });
  await page.evaluateOnNewDocument(native => {
    if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
      PlayBilling: { restore: async () => ({ code: 0, purchases: [{ purchaseToken: 't', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }] }), getProducts: async () => ({ code: 0, products: [] }), acknowledge: async () => ({ ok: true }), addListener: () => ({ remove() {} }) } } };
  }, native);
  const q = [query.replace(/^\?/, ''), dev ? 'dev=1' : ''].filter(Boolean).join('&');
  await page.goto('http://' + host + ':' + PORT + '/' + (q ? '?' + q : ''), { waitUntil: 'domcontentloaded' });
  await page.evaluate((lang, signedIn, plan) => {
    localStorage.clear();
    localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() }));
    localStorage.setItem('simplelift_lang', lang); localStorage.setItem('simplelift_lang_toast', lang);
    localStorage.setItem('simplelift_v1', JSON.stringify({ version: 1, settings: { units: 'lb', unitsChosen: true }, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1 }));
    if (signedIn) localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'tok-123', email: 'a@b.c', verified: true, plan: 'paid' }));
  }, lang, signedIn, PLAN);
  await page.goto('http://' + host + ':' + PORT + '/' + (q ? '?' + q : ''), { waitUntil: 'domcontentloaded' });
  await sleep(900);
  return { page, ctx, sent, state, errs };
}
async function aiDraft(page, ai, flow) {
  await page.evaluate((ai, flow) => {
    const pl = rulePlan({ goal: 'muscle', experience: 'intermediate', days: 3, minutes: 45, equipment: 'full', focus: [], injuries: '' });
    pl.name = 'AI Push Day'; openDraft(pl); draft._new = 1; draft._ai = ai; draft._flow = flow; go('editor');
  }, ai, flow);
  await sleep(300);
}
const sheetInfo = page => page.evaluate(() => { const s = document.querySelector('#aiReportSheet'); return s && { chips: [...s.querySelectorAll('[data-reason]')].map(c => c.textContent.trim()), disabled: s.querySelector('#airSend') && s.querySelector('#airSend').disabled, text: s.innerText }; });

try {
  // 1. Android app: AI builder result -> Report -> sheet -> send
  {
    const { page, ctx, sent } = await open({ signedIn: true });
    check(!(await page.$('#wl')), 'Android app: no web landing page, the full app runs');
    await aiDraft(page, { ai: true, remaining: 3 }, 'ai');
    const btn = await page.$('.ainote button.aireport[data-act="aiReport"]');
    check(!!btn, 'AI plan builder result has a Report button');
    await page.click('.ainote button.aireport');
    await sleep(200);
    let s = await sheetInfo(page);
    check(s && s.chips.join('|') === 'Offensive or inappropriate|Unsafe exercise or advice|Wrong or broken plan|Other', 'Report opens an in-app sheet with the 4 reasons');
    check(s && s.disabled === true, 'Send is disabled until a reason is picked');
    check(s && (await page.$('#airNote')), 'sheet has an optional note field');
    await page.screenshot({ path: path.join(ART, 'report-sheet.png') });
    await page.click('[data-reason="unsafe"]');
    check((await sheetInfo(page)).disabled === false, 'picking a reason enables Send');
    await page.type('#airNote', 'Squats every day is too much');
    await page.screenshot({ path: path.join(ART, 'report-sheet-picked.png') });
    await page.click('#airSend');
    await sleep(500);
    const r = sent.find(x => x.body);
    check(r && r.body.reason === 'unsafe' && r.body.note === 'Squats every day is too much' && r.body.source === 'ai_builder', 'Send posts reason, note and source ai_builder to /ai/report');
    check(r && r.auth === 'Bearer tok-123', 'signed-in report sends the account token');
    check(r && /AI Push Day/.test(r.body.output || '') && r.body.appVersion === ver && r.body.platform === 'android', 'report carries the AI plan snapshot, app version and platform');
    const done = await page.$eval('#aiReportSheet', e => e.innerText).catch(() => '');
    const toast = await page.$eval('#toast', e => e.textContent);
    check(/Thanks, we'll review it/.test(done) && /Thanks, we'll review it/.test(toast), '"Thanks, we\'ll review it" is shown (sheet + toast)');
    await page.screenshot({ path: path.join(ART, 'report-thanks.png') });
    await page.click('#aiReportSheet #airCancel');
    check(!(await page.$('#aiReportSheet')), 'Done closes the sheet');
    await ctx.close();
  }
  // 2. Photo / pasted plan read by AI
  for (const [label, ai, src] of [['AI photo import', { ai: true, photo: true }, 'ai_photo'], ['AI text import', { ai: true }, 'ai_paste']]) {
    const { page, ctx, sent } = await open();
    await aiDraft(page, ai, 'paste');
    check(!!(await page.$('.ainote button.aireport')), label + ': has a Report button');
    await page.click('.ainote button.aireport'); await sleep(200);
    await page.click('[data-reason="offensive"]');
    await page.click('#airSend'); await sleep(400);
    
    await ctx.close();
  }
  { // built-in (non-AI) plan: no Report
    const { page, ctx } = await open();
    await aiDraft(page, { ai: false, note: 'Offline, so I used the built-in builder.' }, 'ai');
    check(!(await page.$('.ainote .aireport')), 'a built-in (non-AI) plan has no Report button');
    await ctx.close();
  }
  // 3. Cancel closes without sending
  {
    const { page, ctx, sent } = await open();
    await aiDraft(page, { ai: true }, 'ai');
    await page.click('.ainote button.aireport'); await sleep(200);
    await page.click('#airCancel'); await sleep(100);
    check(!(await page.$('#aiReportSheet')) && sent.length === 0, 'Cancel closes the sheet without sending');
    await ctx.close();
  }
  // 4. Offline: queued, then retried when back online
  {
    const { page, ctx, sent, state } = await open();
    state.mode = 'offline';
    await aiDraft(page, { ai: true }, 'ai');
    await page.click('.ainote button.aireport'); await sleep(200);
    await page.click('[data-reason="wrong"]');
    await page.click('#airSend'); await sleep(600);
    const q = await page.evaluate(() => JSON.parse(localStorage.getItem('simplelift_ai_reports') || '[]'));
    const txt = await page.$eval('#aiReportSheet', e => e.innerText).catch(() => '');
    check(q.length === 1 && q[0].reason === 'wrong', 'offline: the report is queued on the phone');
    check(/Thanks, we'll review it/.test(txt) && /offline/i.test(txt), 'offline: thanks message says it will be sent later');
    await page.click('#aiReportSheet #airCancel');
    state.mode = 'ok';
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await sleep(600); const q2 = await page.evaluate(() => JSON.parse(localStorage.getItem('simplelift_ai_reports') || '[]'));
    check(sent.filter(x => x.body && x.method === 'POST').length >= 1 && q2.length === 0, 'back online: the queued report is sent and removed from the queue');
    await ctx.close();
  }
  // 5. Edit with AI on a pre-built plan: preview + applied
  {
    const { page, ctx, sent } = await open({ signedIn: true });
    await page.evaluate(() => { PB.S.startedFor = 'p1'; go('home'); });
    await sleep(300);
    if (!(await page.$('#pbAiText'))) { const b = await page.$('[data-act="pbAiOpen"]'); if (b) { await b.click(); await sleep(300); } }
    check(!!(await page.$('#pbAiText')), 'Edit with AI box is shown on Today for the started plan');
    await page.type('#pbAiText', 'swap squats for leg press');
    await page.click('[data-act="pbAiSend"]'); await sleep(800);
    const prev = await page.evaluate(() => { const p = document.querySelector('.pb-prev'); return p && { ai: !/built-in editor/.test(p.innerText), report: !!p.querySelector('button.aireport[data-kind="pbPreview"]'), txt: p.innerText }; });
    check(prev && prev.ai && prev.report, 'Edit with AI preview has a Report button' + (prev ? '' : ' (no preview)'));
    if (prev && prev.report) {
      await page.click('.pb-prev button.aireport'); await sleep(200);
      await page.screenshot({ path: path.join(ART, 'report-sheet-ai-edit.png') });
      await page.click('[data-reason="other"]');
      await page.click('#airSend'); await sleep(400);
      const b = sent[sent.length - 1] && sent[sent.length - 1].body;
      check(b && b.source === 'ai_edit_preview' && /leg press/i.test(b.input || '') && /Leg Press/.test(b.output || ''), 'preview report: source ai_edit_preview, includes the instruction and the previewed plan');
      await page.click('#aiReportSheet #airCancel');
    }
    await page.evaluate(() => document.querySelector('[data-act="pbAiApply"]').scrollIntoView({ block: 'center' }));
    await page.click('[data-act="pbAiApply"]'); await sleep(400);
    const applied = await page.$('button.aireport[data-kind="pbApplied"]');
    check(!!applied, 'applied AI edit has a Report button');
    if (applied) {
      await page.evaluate(() => document.querySelector('button.aireport[data-kind="pbApplied"]').scrollIntoView({ block: 'center' }));
      await page.click('button.aireport[data-kind="pbApplied"]'); await sleep(200);
      await page.click('[data-reason="unsafe"]');
      await page.click('#airSend'); await sleep(400);
      const b = sent[sent.length - 1] && sent[sent.length - 1].body;
      check(b && b.source === 'ai_edit_applied' && /leg press/i.test(b.input || ''), 'applied report: source ai_edit_applied with the instruction');
    }
    await ctx.close();
  }
  // 6. Arabic sheet is translated
  {
    const { page, ctx } = await open({ lang: 'ar' });
    await aiDraft(page, { ai: true }, 'ai');
    await page.click('.ainote button.aireport'); await sleep(300);
    const s = await sheetInfo(page);
    check(s && /[\u0600-\u06FF]/.test(s.chips.join('')) && !/Offensive/.test(s.chips.join('')), 'Arabic: report sheet reasons are translated');
    await page.screenshot({ path: path.join(ART, 'report-sheet-ar.png') });
    await ctx.close();
  }
  // 7. Website / PWA lock
  {
    const { page, ctx } = await open({ native: false, dev: false });
    const w = await page.evaluate(() => { const el = document.querySelector('#wl'); return el && { text: el.innerText, play: el.querySelector('#wlPlay') && el.querySelector('#wlPlay').href, links: [...el.querySelectorAll('.wl-links a')].map(a => a.textContent + ' ' + a.getAttribute('href')), logo: !!el.querySelector('img'), tabs: getComputedStyle(document.querySelector('#tabs')).display }; });
    check(w && w.logo && /My Bench Pad/.test(w.text) && /Your workout plans, made simple\./.test(w.text), 'website: branded landing page with logo and pitch');
    check(w && /^https:\/\/play\.google\.com\/store\/apps\/details\?id=/.test(w.play) && /Get it on Google Play/.test(w.text), 'website: Get it on Google Play button links to the Play listing'); check(w && w.links.length === 4 && /\/terms$/.test(w.links[0]) && /\/privacy$/.test(w.links[1]) && /\/health$/.test(w.links[2]) && w.links[3].endsWith('https://mybenchpad.com/delete'), 'website: links to Terms, Privacy, Health & Safety and Delete account');
    check(w && w.tabs === 'none' && !(await page.$('#paywall')), 'website: app tabs and paywall are hidden');
    await page.screenshot({ path: path.join(ART, 'web-landing.png') });
    await ctx.close();
  }
  {
    const { page, ctx } = await open({ native: false, dev: false, query: '?share=abcd1234' });
    const txt = await page.$eval('#wl', e => e.innerText).catch(() => '');
    check(/Shared Push Day/.test(txt) && /Goblet Squat/.test(txt) && /Get it on Google Play/.test(txt), 'website: a shared plan link shows the shared plan and Get it on Google Play');
    await page.screenshot({ path: path.join(ART, 'web-shared-plan.png') });
    await ctx.close();
  }
  {
    const { page, ctx } = await open({ native: false, dev: false, lang: 'fr' });
    const txt = await page.$eval('#wl', e => e.innerText).catch(() => ''); check(/Google Play/.test(txt) && /Disponible sur Google Play/.test(txt), 'website: landing page is translated (French)');
    await ctx.close();
  }
  {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    await page.goto(BASE + '/delete.html', { waitUntil: 'domcontentloaded' });
    check(/delete/i.test(await page.title()) || /delete/i.test(await page.$eval('body', b => b.innerText)), 'delete.html still works on the website');
    await ctx.close();
  }
  {
    const { page, ctx } = await open({ native: false, dev: true });
    check(!(await page.$('#wl')) && !!(await page.$('#tabs')), 'localhost with ?dev=1 runs the full app (dev/test escape)');
    await ctx.close();
  }
  {
    const { page, ctx } = await open({ native: true, dev: false });
    check(!(await page.$('#wl')) && !!(await page.$('#tabs')), 'Android app (Capacitor, served from localhost) runs the full app without ?dev=1');
    await ctx.close();
  }
} catch (e) { failed++; console.error('ERROR', e); }
await browser.close(); server.close();
console.log(failed ? failed + ' failed' : 'ai-report: all checks passed');
process.exit(failed ? 1 : 0);
