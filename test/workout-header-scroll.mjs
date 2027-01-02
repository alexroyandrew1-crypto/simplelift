// v52: the active Workout screen's top header (back, "Workout", status) scrolls away with the page instead of staying pinned.
// Other screens keep the sticky header, and the bottom tab bar stays fixed. (Puppeteer)
// Run: node test/workout-header-scroll.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8796;

const ex = (id, name, sets) => ({id, name, sets, repMin: 8, repMax: 12, weight: 100, rest: 90, note: ''});
const PLAN = {
  id: 'p1', name: 'Push Pull Legs', created: 1, next: 0,
  days: [{id: 'd1', name: 'Push B', rest: false, color: '#3dcf97', exercises: [
    ex('e1', 'Barbell Bench Press', 4), ex('e2', 'Shoulder Press', 4), ex('e3', 'Incline Dumbbell Press', 4),
    ex('e4', 'Cable Fly', 4), ex('e5', 'Triceps Pushdown', 4), ex('e6', 'Lateral Raise', 4)
  ]}]
};

let failed = 0;
function check(cond, msg) {
  if (!cond) { failed++; console.error('FAIL:', msg); }
  else console.log('ok:', msg);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u === '/') u = '/index.html';
  const file = path.join(ROOT, u);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
  res.writeHead(200, {'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
  fs.createReadStream(file).pipe(res);
});

async function seed(page) {
  await page.evaluate(plan => {
    localStorage.setItem('simplelift_terms', JSON.stringify({v: LEGAL.v, at: new Date().toISOString()}));
    localStorage.setItem('simplelift_lang', 'en');
    localStorage.setItem('simplelift_lang_toast', 'en');
    localStorage.setItem('simplelift_bgalert_asked', '1');
    Store.reset();
    Object.assign(Store.db, {version: 1, settings: {units: 'lb', unitsChosen: true, themeVer: 46}, plans: [plan], activePlanId: plan.id, history: [], active: null, updatedAt: 1});
    Store.save();
  }, PLAN);
}

async function startWorkout(page) {
  await page.waitForFunction(() => document.querySelector('#title') && /^Today(?: · [0-9]+ of [0-9]+)?$/.test(document.querySelector('#title').textContent) && document.querySelector('[data-act="start"]'));
  await page.click('[data-act="start"]');
  await page.waitForFunction(() => document.querySelector('#title') && document.querySelector('#title').textContent === 'Workout');
  await page.evaluate(() => { const later = document.querySelector('[data-act="bnLater"]'); if (later) later.click(); });
  await sleep(150);
}

const headerState = page => page.evaluate(() => {
  const h = document.querySelector('header#top'), r = h.getBoundingClientRect();
  const tabs = document.querySelector('nav#tabs'), tr = tabs.getBoundingClientRect();
  return {
    pos: getComputedStyle(h).position, top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height),
    y: Math.round(scrollY), maxScroll: Math.round(document.documentElement.scrollHeight - innerHeight),
    tabsPos: getComputedStyle(tabs).position, tabsBottom: Math.round(innerHeight - tr.bottom), tabsVisible: tr.top < innerHeight && tr.bottom > 0,
    title: document.querySelector('#title').textContent, session: document.body.classList.contains('session-screen')
  };
});

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: chromePath(), headless: 'new',
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sl-whdr-')),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--lang=en-US']
  });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      const seed = () => { try { if (!localStorage.getItem('simplelift_auth')) { localStorage.setItem('simplelift_auth', JSON.stringify({ token: 'a'.repeat(64), email: 'tester@example.test', verified: true, plan: 'paid' })); localStorage.setItem('simplelift_owner', 'tester@example.test'); } } catch (e) {} };
      const clear = Storage.prototype.clear; Storage.prototype.clear = function () { clear.call(this); if (this === window.localStorage) seed(); };
      seed(); });
    await page.setViewport({width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
    page.on('pageerror', e => console.log('PAGEERROR', e.message));
    await page.evaluateOnNewDocument(() => { window.fetch = async () => new Response('{}', {status: 200}); });
    await page.goto('http://127.0.0.1:' + PORT + '/?dev=1', {waitUntil: 'networkidle2'});
    await seed(page);
    await page.reload({waitUntil: 'networkidle2'});

    // Today keeps the shared sticky header.
    await page.waitForFunction(() => document.querySelector('#title') && /^Today/.test(document.querySelector('#title').textContent));
    const today = await headerState(page);
    check(today.pos === 'sticky' && !today.session, 'Today keeps the sticky top header (' + today.pos + ')');

    await startWorkout(page);
    await page.evaluate(() => scrollTo(0, 0));
    const top = await headerState(page);
    check(top.title === 'Workout' && top.session, 'Workout screen is showing');
    check(top.pos !== 'sticky' && top.pos !== 'fixed', 'Workout header is not sticky or fixed (' + top.pos + ')');
    check(top.top >= 0 && top.height > 20, 'Workout header shows at the top of the page before scrolling (top ' + top.top + ')');
    check(top.maxScroll > 300, 'Workout page is long enough to scroll (' + top.maxScroll + 'px)');

    await page.evaluate(() => scrollTo(0, 400));
    await sleep(100);
    const down = await headerState(page);
    check(down.y >= 300, 'page scrolled down (' + down.y + 'px)');
    check(down.bottom <= 0, 'Workout header scrolled up and away with the page (header bottom ' + down.bottom + ')');
    check(down.tabsPos === 'fixed' && down.tabsVisible, 'bottom tab bar stays pinned while scrolled (' + down.tabsPos + ')');

    // Back to the top: the header (and its back arrow) is there again.
    await page.evaluate(() => scrollTo(0, 0));
    await sleep(100);
    const back = await headerState(page);
    check(back.top >= 0 && back.bottom > 20, 'Workout header is back at the top after scrolling up');

    // The back arrow still works: leave the workout via a pushed screen, then go back.
    // The back arrow still works from the Workout screen: open a screen on top of it, then tap back.
    await page.evaluate(() => go('settings'));
    await sleep(200);
    const pushed = await page.evaluate(() => ({title: document.querySelector('#title').textContent, back: getComputedStyle(document.querySelector('#back')).visibility, pos: getComputedStyle(document.querySelector('header#top')).position}));
    check(pushed.title !== 'Workout' && pushed.back === 'visible', 'a screen opened from the workout shows the header back arrow (' + pushed.title + ')');
    check(pushed.pos === 'sticky', 'a screen opened from the workout keeps the sticky header (' + pushed.pos + ')');
    await page.click('#back');
    await sleep(250);
    const afterBack = await page.evaluate(() => document.querySelector('#title').textContent);
    check(afterBack === 'Workout', 'header back arrow returns to the Workout screen (got ' + afterBack + ')');
    const ws = await headerState(page);
    check(ws.pos !== 'sticky' && ws.pos !== 'fixed', 'Workout header is still not pinned after navigating back (' + ws.pos + ')');
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
  console.log('all checks passed');
}
main().catch(e => { console.error(e); server.close(); process.exit(1); });
