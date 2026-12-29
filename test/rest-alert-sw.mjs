// v42: the service worker side of the background rest alert (no browser). Loads sw.js with a fake worker scope.
// Run: node test/rest-alert-sw.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
let failed = 0;
const check = (c, m) => { if (!c) { failed++; console.error('FAIL:', m); } else console.log('ok:', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function makeScope({trigger = false} = {}) {
  const L = {}, shown = [], closed = [], focused = [], opened = [];
  let clients = [];
  const self = {
    addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); },
    skipWaiting() {},
    clients: { matchAll: async () => clients, claim: async () => {}, openWindow: async u => { opened.push(u); } },
    registration: {
      showNotification: async (title, opts) => { shown.push({title, opts}); },
      getNotifications: async () => shown.filter(n => !n.closed).map(n => ({tag: n.opts.tag, close: () => { n.closed = true; closed.push(n); }}))
    }
  };
  const ctx = {self, caches: {keys: async () => [], open: async () => ({})}, location: {origin: 'http://x'}, URL, Request: class {}, Response: {error: () => null},
    fetch: async () => null, setTimeout, clearTimeout, Date, Promise, console};
  if (trigger) ctx.TimestampTrigger = class { constructor(ts) { this.timestamp = ts; } };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const send = data => { const waits = []; for (const f of L.message || []) f({data, waitUntil: p => waits.push(p)}); return Promise.all(waits); };
  return {L, shown, closed, focused, opened, send, setClients: c => { clients = c; }};
}

const msg = (end, extra) => Object.assign({type: 'rest-arm', end, title: 'My Bench Pad', body: 'Rest over. Next set!', tag: 'simplelift-rest', icon: 'icon-192.png', badge: 'icon-192.png'}, extra || {});

// fires once at the end, with vibration and the rest tag
{ const s = makeScope(); s.setClients([{visibilityState: 'hidden'}]);
  const t0 = Date.now(); const p = s.send(msg(t0 + 150));
  await sleep(60); check(s.shown.length === 0, 'nothing shows before the rest ends');
  await p; check(s.shown.length === 1 && Date.now() - t0 >= 140, 'notification shows when the rest ends');
  const o = s.shown[0].opts;
  check(o.tag === 'simplelift-rest' && o.renotify && o.silent === false && Array.isArray(o.vibrate) && o.body === 'Rest over. Next set!', 'it carries the rest tag, sound and vibration');
}
// cancel and re-arm
{ const s = makeScope(); s.setClients([]);
  const p = s.send(msg(Date.now() + 120)); await sleep(20); await s.send({type: 'rest-cancel'}); await p; await sleep(150);
  check(s.shown.length === 0, 'rest-cancel stops a pending alert (skip, set logged, app back on screen)');
  const p1 = s.send(msg(Date.now() + 300)); await sleep(10); const p2 = s.send(msg(Date.now() + 80)); await Promise.all([p1, p2]); await sleep(300);
  check(s.shown.length === 1, 're-arming replaces the old alert, so one rest gives one notification');
}
// app visible at the end: stay quiet
{ const s = makeScope(); s.setClients([{visibilityState: 'visible'}]);
  await s.send(msg(Date.now() + 30));
  check(s.shown.length === 0, 'no notification while the app is on screen (it beeps itself)');
}
// close a shown one
{ const s = makeScope(); s.setClients([]);
  await s.send(msg(Date.now() + 10)); await s.send({type: 'rest-cancel', close: true});
  check(s.closed.length === 1, 'rest-cancel with close clears a shown rest notification');
}
// bad input
{ const s = makeScope();
  await s.send(msg(0)); await s.send(msg(Date.now() + 2 * 60 * 60 * 1000)); await s.send('skipWaiting'); await s.send(null);
  check(s.shown.length === 0, 'ignores bad, far-future and unrelated messages');
}
// Notification Triggers, where a browser has them
{ const s = makeScope({trigger: true}); const end = Date.now() + 60000;
  await s.send(msg(end));
  check(s.shown.length === 1 && s.shown[0].opts.showTrigger && s.shown[0].opts.showTrigger.timestamp === end, 'uses a TimestampTrigger when the browser supports it');
  await s.send({type: 'rest-cancel'});
  check(s.closed.length === 1, 'cancel removes a scheduled trigger notification');
}
// tap opens the app
{ const s = makeScope(); const c = {visibilityState: 'hidden', focus: async () => { s.focused.push(1); return c; }}; s.setClients([c]);
  let w; let closedN = 0; for (const f of s.L.notificationclick) f({notification: {tag: 'simplelift-rest', close: () => { closedN++; }}, waitUntil: p => { w = p; }});
  await w; check(closedN === 1 && s.focused.length === 1, 'tapping the notification focuses the open app');
  s.setClients([]); for (const f of s.L.notificationclick) f({notification: {tag: 'simplelift-rest', close() {}}, waitUntil: p => { w = p; }});
  await w; check(s.opened.length === 1, 'and opens it when it was closed');
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('rest alert worker ok');
