// Required subscription paywall in a fake Android (Capacitor + PlayBilling plugin stub). Run: node test/paywall.mjs
// SHOT_DIR=/path also saves phone-size screenshots.
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { chromePath } from './browser-env.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8796;
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

// Sample Play data for the stub only (the app itself never contains prices).
export const SAMPLE = { productId: 'simplelift_pro', title: 'My Bench Pad', offers: [
  { basePlanId: 'monthly', offerId: '', offerToken: 'm0', phases: [{ formattedPrice: 'CA$2.00', priceAmountMicros: 2000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1M' }] },
  { basePlanId: 'monthly', offerId: 'trial7', offerToken: 'm7', phases: [{ formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'CAD', billingPeriod: 'P1W', billingCycleCount: 1 }, { formattedPrice: 'CA$2.00', priceAmountMicros: 2000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1M' }] },
  { basePlanId: 'yearly', offerId: '', offerToken: 'y0', phases: [{ formattedPrice: 'CA$10.00', priceAmountMicros: 10000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1Y' }] },
  { basePlanId: 'yearly', offerId: 'trial7', offerToken: 'y7', phases: [{ formattedPrice: 'Free', priceAmountMicros: 0, priceCurrencyCode: 'CAD', billingPeriod: 'P7D', billingCycleCount: 1 }, { formattedPrice: 'CA$10.00', priceAmountMicros: 10000000, priceCurrencyCode: 'CAD', billingPeriod: 'P1Y' }] }
] };

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-pw-')), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const errs = [];
  const PLAN = { id: 'p1', name: 'PPL', created: 1, next: 0, days: [{ id: 'd1', name: 'Push', rest: false, exercises: [{ id: 'e1', name: 'Bench Press', sets: 3, repMin: 6, repMax: 8, weight: 155, rest: 120, note: '' }] }] };
  async function open({ plan = true, native = true, purchases = [], fail = false, legal = true, cache = null, query = '' } = {}) {
    let page; for (let k = 0; ; k++) { try { page = await browser.newPage(); break; } catch (e) { if (k >= 3 || !/Session with given id not found/.test(e.message)) throw e; await sleep(400); } }
    await page.evaluateOnNewDocument(() => { /* swe/sign-in: existing tests act as a signed-in user (sign-in is required now); test/signin.mjs covers the signed-out gate */
    const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
    const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
    seed(); });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', e.message); });
    await page.evaluateOnNewDocument((native, purchases, fail, sample) => {
      window.__acks = []; window.__bought = null;
      if (native) window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { PlayBilling: {
        restore: async () => { if (fail) throw new Error('offline'); return { purchases, code: 0 }; },
        getProducts: async () => ({ products: [sample], code: 0 }),
        purchase: async o => { window.__bought = o; purchases.push({ purchaseToken: 'tok-new', productId: o.productId, acknowledged: false, autoRenewing: true, purchaseState: 1 }); return purchases[purchases.length - 1]; },
        acknowledge: async o => { window.__acks.push(o.purchaseToken); return { ok: true, code: 0 }; },
        addListener: () => ({ remove() {} }) } } };
    }, native, purchases, fail, SAMPLE);
    await page.goto('http://127.0.0.1:' + PORT + '/' + (query ? query + '&dev=1' : '?dev=1'), { waitUntil: 'domcontentloaded' });
    await page.evaluate((legal, cache, plan, PLANX) => {
      localStorage.clear();
      localStorage.setItem('simplelift_lang', 'en'); localStorage.setItem('simplelift_lang_toast', 'en');
      if (legal) localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() }));
      if (cache) localStorage.setItem('simplelift_sub_v1', JSON.stringify(cache));
      if (plan) localStorage.setItem('simplelift_v1', JSON.stringify({ version: 1, settings: { units: 'lb', unitsChosen: true }, plans: [PLANX], activePlanId: 'p1', history: [], active: null, updatedAt: 1 }));
    }, legal, cache, plan, PLAN);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(700);
    return page;
  }
  const wall = p => p.evaluate(() => !!document.querySelector('#paywall'));

  let p;
  // new user: onboarding and plan preview come before the paywall
  p = await open({ plan: false });
  check(!(await wall(p)), 'new user with no plan: no paywall on the empty Today screen (onboarding first)');
  await p.evaluate(() => { go('chooser'); });
  await sleep(200);
  check(!(await wall(p)), 'new user: plan chooser is reachable before the paywall');
  await p.evaluate(() => { ACT.newPlan(); render(); });
  await sleep(200);
  check(!(await wall(p)) && await p.evaluate(() => route.v === 'editor'), 'new user: the matching plan preview (editor) is visible before the paywall');
  await p.evaluate(() => { draft.name = 'My plan'; if (!draft.days.length) draft.days.push({ id: 'd9', name: 'Day 1', rest: false, exercises: [{ id: 'e9', name: 'Squat', sets: 3, repMin: 5, repMax: 5, weight: 100, rest: 120 }] }); ACT.savePlan(); });
  await sleep(300);
  check(await wall(p), 'saving the plan shows the paywall');
  check(/Start your 7-day free trial to unlock this plan/.test(await p.$eval('#paywall', e => e.innerText)), 'paywall headline: Start your 7-day free trial to unlock this plan');
  check(await p.evaluate(() => db().plans.length === 0), 'the plan is not saved while locked');
  if (process.env.SHOT_DIR) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); await p.screenshot({ path: path.join(process.env.SHOT_DIR, 'paywall-unlock-plan.png') }); }
  await p.evaluate(() => { window.Capacitor.Plugins.PlayBilling.restore = async () => ({ purchases: [{ purchaseToken: 'tok-new', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }], code: 0 }); });
  await p.click('#paywall [data-pw="buy"]');
  await sleep(600);
  check(!(await wall(p)), 'after starting the trial the paywall goes away and the plan preview is back');
  await p.evaluate(() => ACT.savePlan());
  await sleep(300);
  check(await p.evaluate(() => db().plans.length === 1), 'after subscribing the plan can be saved');
  await p.close();
  p = await open({ plan: false });
  await p.evaluate(() => tab('history'));
  await sleep(300);
  check(await wall(p), 'new user leaving onboarding (Progress tab) sees the paywall');
  await p.close();

  // web: not locked
  p = await open({ native: false });
  check(!(await wall(p)), 'website / PWA (no native Play Billing) is not locked');
  await p.close();

  // first run: legal first
  p = await open({ legal: false });
  check(!(await wall(p)) && await p.$('#legalGate'), 'first run shows the legal acceptance before the paywall');
  await p.close();

  // native, no subscription: paywall
  p = await open({});
  check(await wall(p), 'Android app without a subscription shows the paywall');
  const txt = await p.$eval('#paywall', e => e.innerText);
  check(/CA\$10\.00/.test(txt) && /CA\$2\.00/.test(txt), 'prices shown are the ones Google Play returned');
  check(/Save 58%/.test(txt), 'yearly badge shows savings computed from Play prices');
  check(/Start 7-day free trial/.test(txt), 'button says Start 7-day free trial');
  check(/Free for 7 days, then CA\$10\.00\/year\. Cancel anytime in Google Play\./.test(txt) && /renews until you cancel/.test(txt), 'disclosure: Free for 7 days, then <price>/year. Cancel anytime in Google Play.');
  check(/Restore purchases/.test(txt) && /Manage subscription/.test(txt) && /privacy policy/i.test(txt) && /terms of use/i.test(txt), 'Restore, Manage subscription, Privacy and Terms are present');
  const yearlyOn = await p.$eval('#paywall .pw-opt.yr', e => e.getAttribute('aria-checked'));
  check(yearlyOn === 'true', 'yearly is selected (highlighted) by default');
  if (process.env.SHOT_DIR) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); await p.screenshot({ path: path.join(process.env.SHOT_DIR, 'paywall.png') }); }
  await p.click('#paywall .pw-opt[data-kind="monthly"]');
  const t2 = await p.$eval('#paywall .pw-disc', e => e.innerText);
  check(/Free for 7 days, then CA\$2\.00\/month\. Cancel anytime in Google Play\./.test(t2), 'choosing monthly updates the disclosure to the monthly Play price');
  await p.click('#paywall [data-pw="terms"]');
  check(await p.$('#paywall .pw-legal'), 'Terms opens over the paywall');
  await p.click('#paywall [data-pw="legalClose"]');
  await p.click('#paywall [data-pw="buy"]');
  await sleep(600);
  const bought = await p.evaluate(() => window.__bought);
  check(bought && bought.basePlanId === 'monthly' && bought.offerToken === 'm7', 'purchase uses the chosen base plan and its free-trial offer token');
  check(!(await wall(p)), 'after purchase + restore the app unlocks');
  const acks = await p.evaluate(() => window.__acks);
  check(acks.includes('tok-new'), 'purchase is acknowledged on the device');
  await p.close();

  // active subscription
  p = await open({ purchases: [{ purchaseToken: 't1', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }] });
  check(!(await wall(p)), 'active subscription: full access');
  await p.close();
  // cancelled but still active
  p = await open({ purchases: [{ purchaseToken: 't2', productId: 'simplelift_pro', acknowledged: true, autoRenewing: false, purchaseState: 1 }] });
  check(!(await wall(p)), 'cancelled but not yet expired: full access');
  await p.close();
  // unacknowledged gets acknowledged
  p = await open({ purchases: [{ purchaseToken: 't3', productId: 'simplelift_pro', acknowledged: false, autoRenewing: true, purchaseState: 1 }] });
  check((await p.evaluate(() => window.__acks)).includes('t3'), 'an unacknowledged subscription is acknowledged on launch');
  await p.close();
  // pending
  p = await open({ purchases: [{ purchaseToken: 't4', productId: 'simplelift_pro', pending: true, purchaseState: 2 }] });
  check(await wall(p) && /pending/i.test(await p.$eval('#paywall', e => e.innerText)), 'pending payment: locked, with a pending message');
  await p.close();
  // offline with recent cache
  p = await open({ fail: true, cache: { state: 'active', checkedAt: Date.now() - 2 * 86400000 } });
  check(!(await wall(p)), 'offline with an active check 2 days ago: access');
  await p.close();
  p = await open({ fail: true, cache: { state: 'active', checkedAt: Date.now() - 9 * 86400000 } });
  check(await wall(p), 'offline with a check older than 7 days: locked');
  await p.close();
  p = await open({ fail: true });
  check(await wall(p), 'offline with no cached subscription: locked');
  await p.close();
  // expired (Play returns nothing)
  p = await open({ purchases: [], cache: { state: 'active', checkedAt: Date.now() - 86400000 } });
  check(await wall(p), 'expired (Play returns no purchase): locked even if the cache said active');
  await p.close();

  check(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close(); server.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
