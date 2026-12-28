// iOS version (branch ios/v1): the iOS wrapper gets platform-aware behaviour, and Android / web stay the same.
// Fake Capacitor with getPlatform() === 'ios'. Run: node test/ios-platform.mjs
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromePath } from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8817;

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
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ['--no-sandbox'] });
const errors = [];
async function open(platform) {
  const ctx = await browser.createBrowserContext(); // separate storage per page
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  page.on('pageerror', e => errors.push(platform + ': ' + e.message));
  await page.evaluateOnNewDocument(signedIn => { // settings checks act as a signed-in user; the sign-in gate is checked signed out
    if (!signedIn) return;
    try { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } catch (e) {}
  }, !platform.endsWith('gate'));
  await page.evaluateOnNewDocument(platform => {
    platform = platform === 'gate' ? 'ios' : platform === 'android-gate' ? 'android' : platform;
    window.__calls = []; window.__opened = [];
    window.open = u => { window.__opened.push(String(u)); return {}; };
    window.fetch = async () => new Response('{}', { status: 200 });
    if (platform !== 'web') {
      window.__back = 0;
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, Plugins: {
        LocalNotifications: { schedule: async () => ({}), cancel: async () => ({}), checkPermissions: async () => ({ display: 'granted' }), requestPermissions: async () => ({ display: 'granted' }) },
        Share: { share: async o => { window.__calls.push(['share', o]); } },
        App: { addListener: n => { if (n === 'backButton') window.__back++; return { remove() {} }; }, exitApp: async () => {} }
      } };
      if (platform === 'android') window.Capacitor.Plugins.PlayBilling = {
        restore: async () => ({ code: 0, purchases: [{ purchaseToken: 't', productId: 'simplelift_pro', acknowledged: true, autoRenewing: true, purchaseState: 1 }] }),
        getProducts: async () => ({ products: [] })
      };
    }
  }, platform);
  await page.goto('http://127.0.0.1:' + PORT + '/' + (platform === 'web' ? '' : '?dev=1'), { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('simplelift_terms', JSON.stringify({ v: LEGAL.v, at: new Date().toISOString() }));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
  });
  await page.reload({ waitUntil: 'networkidle2' });
  await sleep(400);
  return page;
}

try {
  // ---------- iOS ----------
  let p = await open('ios');
  check(await p.evaluate(() => isIOSApp() && SL_PLATFORM === 'ios'), 'iOS: platform detected as ios');
  check(await p.evaluate(() => !document.querySelector('#wl') && !!document.querySelector('#tabs')), 'iOS: native app runs (no website Google Play lock page)');
  check(await p.evaluate(() => !Paywall.locked() && Paywall.provider() === 'ios'), 'iOS: paywall not locked; billing provider is ios');
  check(await p.evaluate(() => IOSBilling.provider === 'ios' && IOSBilling.implemented === false && typeof IOSBilling.plugin().restore === 'function'), 'iOS: IOSBilling stub exposes the provider interface');
  check(await p.evaluate(() => IOSBilling.verifyUrl('https://api.example/') === 'https://api.example/billing/apple/verify'), 'iOS: seam for Worker App Store verification URL');
  check(await p.evaluate(() => Paywall.manageUrl() === 'https://apps.apple.com/account/subscriptions'), 'iOS: Manage subscription points to Apple subscriptions');

  await p.evaluate(() => tab('settings')); await sleep(300);
  const rows = await p.evaluate(() => ({ rate: !!document.querySelector('#setRate'), manage: document.querySelector('#setManageSub .mut') && document.querySelector('#setManageSub .mut').textContent, restore: !!document.querySelector('#setRestore'), share: !!document.querySelector('#setShare'), text: document.querySelector('#settingsHub') ? document.querySelector('#settingsHub').innerText : document.body.innerText }));
  check(!rows.rate, 'iOS: Rate row hidden while there is no App Store link');
  check(rows.manage && /App Store/.test(rows.manage) && !/Google Play/.test(rows.manage), 'iOS: Manage subscription hint says App Store (' + rows.manage + ')');
  check(!rows.restore, 'iOS: Restore purchases hidden until StoreKit 2');
  check(rows.share, 'iOS: Share row shown');
  check(!/Google Play/.test(rows.text), 'iOS: Settings hub has no "Google Play" wording');
  await p.evaluate(() => document.querySelector('#setShare').click()); await sleep(300);
  const shared = await p.evaluate(() => (window.__calls.find(c => c[0] === 'share') || [])[1]);
  check(shared && !shared.url && !/play\.google/.test(JSON.stringify(shared)), 'iOS: Share uses the native sheet without the Google Play link');
  await p.evaluate(() => Paywall.manage()); await sleep(100);
  check(await p.evaluate(() => window.__opened.length === 1 && window.__opened[0] === 'https://apps.apple.com/account/subscriptions'), 'iOS: Manage subscription opens Apple subscriptions');
  check(await p.evaluate(() => window.__back === 0), 'iOS: no Android Back exit handler registered');

  // sign-in screen on iOS (signed out)
  p = await open('gate');
  const si = await p.evaluate(async () => {
    return { needed: SignIn.needed(), google: !!document.querySelector('#siGoogle'), email: !!document.querySelector('#siEmailUp'), gate: !!document.querySelector('#signInGate') };
  });
  check(si.needed && si.gate && !si.google && si.email, 'iOS: sign-in shows email sign-up and hides Continue with Google (' + JSON.stringify(si) + ')');
  await p.close();

  // ---------- Android unchanged ----------
  p = await open('android');
  check(await p.evaluate(() => !isIOSApp() && SL_PLATFORM === 'android'), 'Android: platform detected as android');
  check(await p.evaluate(() => Paywall.provider() === 'play' && Paywall.manageUrl().startsWith('https://play.google.com/store/account/subscriptions')), 'Android: Play billing provider and Play manage link unchanged');
  check(await p.evaluate(() => window.__back === 1), 'Android: Back exit handler still registered');
  await p.evaluate(() => tab('settings')); await sleep(300);
  const a = await p.evaluate(() => ({ rate: !!document.querySelector('#setRate'), restore: !!document.querySelector('#setRestore'), hint: document.querySelector('#setManageSub .mut').textContent }));
  check(a.rate && a.restore && /Google Play/.test(a.hint), 'Android: Rate, Restore and Google Play manage hint unchanged');
  await p.evaluate(() => document.querySelector('#setShare').click()); await sleep(300);
  const ash = await p.evaluate(() => (window.__calls.find(c => c[0] === 'share') || [])[1]);
  check(ash && ash.url === 'https://play.google.com/store/apps/details?id=app.simplelift', 'Android: Share still sends the Play link');
  await p.close();
  p = await open('android-gate');
  const asi = await p.evaluate(async () => { route = { v: 'home', p: {} }; render(); await new Promise(r => setTimeout(r, 400)); return { needed: SignIn.needed(), google: !!document.querySelector('#siGoogle') }; });
  check(asi.needed && asi.google, 'Android: Continue with Google still shown (' + JSON.stringify(asi) + ')');
  await p.close();

  // ---------- web unchanged ----------
  p = await open('web');
  check(await p.evaluate(() => SL_PLATFORM === 'web' && !!document.querySelector('#wl')), 'web: Google Play landing page unchanged');
  await p.close();

  check(errors.length === 0, 'no page errors (' + errors.join(' | ') + ')');
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
