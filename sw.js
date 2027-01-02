// My Bench Pad service worker (v46). Opens from the cache first, so the app starts instantly even on bad gym Wi-Fi.
// Updates: each release changes this file (cache name), so the browser installs the new version in the background.
// It then WAITS, and the page shows "Update available — tap to refresh"; tapping it sends 'skipWaiting'.
// (Revalidation happens per version, never file by file, so old and new files are never mixed.)
// Language files (lang-xx.js) are cached on first use in the versioned cache. On each update the new version
// re-downloads the languages the old cache had, so a non-English phone stays translated offline after updating.
// OCR files (big, rarely change) are cache-first in their own cache and cached on first use.
const C='simplelift-v61',OCR='simplelift-ocr-1';
const FILES=['./','index.html','delete.html','privacy.html','config.js','legal.js','i18n.js','style.css','library.js','store.js','appearance.js','generator.js','parser.js','changes.js','ocr.js','watch.js','sync.js','live.js','errors.js','restalert.js','applinks.js','app-shell.js','app-views.js','app-workout.js','app-session.js','app-actions.js','keypad.js','pins.js','streak.js','progress.js','photos.js','keepawake.js','alts.js','coach.js','ai-history.js','prebuilt-data.js','prebuilt.js','planshare.js','qrcode.js','signin.js','friends.js','billing.js','aireport.js','weblock.js','app-boot.js','manifest.json','icon.svg','bench-mark.png','icon-192.png','icon-512.png','icon-512-maskable.png','apple-touch-icon.png','favicon.ico','favicon-32.png','favicon-16.png'];
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(C);await c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})));
  const langs=new Set();for(const k of await caches.keys())if(k!==C&&/^simplelift-v\d+$/.test(k))for(const r of await (await caches.open(k)).keys()){const m=new URL(r.url).pathname.match(/lang-([a-z]{2})\.js$/);if(m)langs.add(m[1])}
  for(const l of langs)await c.add(new Request('lang-'+l+'.js',{cache:'reload'})).catch(()=>{});
  // Pages from v20 and older have no "Update available" bar, so take over right away for them (they show their own reload bar).
  const old=(await caches.keys()).some(k=>/^simplelift-v(\d+)$/.test(k)&&+k.slice(12)<=20);if(old)self.skipWaiting();
  // v52: the website/PWA is now a Google Play landing page. Existing web/PWA users must not keep the old full app from the
  // waiting worker, so on the website (not the Android app, which serves from localhost) the new version takes over right away.
  if(!isLocal())self.skipWaiting()})())});
function isLocal(){return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(self.location.hostname)}
self.addEventListener('message',e=>{if(e.data==='skipWaiting')self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{const keep=[C,OCR];for(const k of await caches.keys())if(!keep.includes(k))await caches.delete(k);await self.clients.claim();
    // v52: reload open website/PWA tabs so they show the landing page instead of the old app still in memory.
    if(!isLocal())for(const c of await self.clients.matchAll({type:'window'})){try{const u=new URL(c.url);if(!/(?:delete|privacy)\.html$/.test(u.pathname)&&c.navigate)await c.navigate(c.url)}catch(err){}}})())});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;const url=new URL(req.url);if(url.origin!==location.origin)return;
  if(url.pathname.includes('/ocr/')){e.respondWith(caches.open(OCR).then(async c=>{const hit=await c.match(req);if(hit)return hit;const res=await fetch(req);if(res.ok)c.put(req,res.clone());return res}));return}
  e.respondWith((async()=>{const c=await caches.open(C);
    const hit=(await c.match(req,{ignoreSearch:true}))||(req.mode==='navigate'?await c.match('index.html'):null);if(hit)return hit;
    try{const res=await fetch(req);if(res.ok)c.put(req,res.clone());return res}catch(err){return Response.error()}})());
});

// v42: rest-over notification while the app is in the background (see restalert.js and docs/REST-ALERTS.md).
// The page sends {type:'rest-arm',end,...} when it goes to the background and {type:'rest-cancel'} when it is back,
// when the rest is skipped or changed, or when a set is logged. Only one rest alert is ever pending.
// Notification Triggers (TimestampTrigger) let the browser fire it even if this worker is stopped; no shipping browser
// has them today, so the usual path is a timer kept alive with waitUntil. A browser may still stop the worker early
// (Chrome allows about five minutes per event), and iOS never runs it in the background. The page's own beep is the fallback.
const REST_TAG='simplelift-rest',REST_MAX=60*60*1000;
let restJob=null;
const restVibe=[300,120,300,120,300];
function restOpts(m,extra){return Object.assign({body:String(m.body||'').slice(0,200),tag:REST_TAG,renotify:true,silent:false,requireInteraction:false,vibrate:restVibe,
  icon:m.icon||'icon-192.png',badge:m.badge||'icon-192.png',timestamp:+m.end||Date.now(),data:{end:+m.end||0}},extra||{})}
async function restShow(m){
  // the app is on screen: it beeps on its own, so stay quiet
  const open=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  if(open.some(c=>c.visibilityState==='visible'))return false;
  await self.registration.showNotification(String(m.title||'My Bench Pad').slice(0,60),restOpts(m));return true}
function restCancel(){if(!restJob)return;clearTimeout(restJob.h);const d=restJob.done;restJob=null;d(false)}
async function restClear(triggered){const ns=await self.registration.getNotifications(triggered?{tag:REST_TAG,includeTriggered:true}:{tag:REST_TAG});ns.forEach(n=>n.close())}
self.addEventListener('message',e=>{const m=e.data;if(!m||typeof m!=='object')return;
  if(m.type==='rest-cancel'){restCancel();const hasTrig=typeof TimestampTrigger!=='undefined';if(m.close||hasTrig)e.waitUntil(restClear(hasTrig).catch(()=>{}));return}
  if(m.type!=='rest-arm')return;
  restCancel();const end=+m.end,wait=end-Date.now();if(!(end>0)||wait>REST_MAX)return;
  if(typeof TimestampTrigger!=='undefined'&&wait>0){
    e.waitUntil(restClear(true).catch(()=>{}).then(()=>self.registration.showNotification(String(m.title||'My Bench Pad').slice(0,60),restOpts(m,{showTrigger:new TimestampTrigger(end)}))).catch(()=>{}));return}
  e.waitUntil(new Promise(done=>{restJob={done,h:setTimeout(()=>{restJob=null;restShow(m).catch(()=>false).then(done)},Math.max(0,wait))}}))});
self.addEventListener('notificationclick',e=>{if(!e.notification||e.notification.tag!==REST_TAG)return;e.notification.close();
  e.waitUntil((async()=>{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const c of all){if('focus' in c)try{return await c.focus()}catch(err){}}
    if(self.clients.openWindow)return self.clients.openWindow('./')})())});
