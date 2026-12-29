// Rest-over alert while My Bench Pad is in the background (v42, native scheduling v50). See docs/REST-ALERTS.md.
// While the page is visible it beeps and buzzes on its own (app-boot.js restDone). The end time is handed to the background:
//  - Android wrapper (v50): the moment a rest starts (or is adjusted), a system notification is scheduled for the end time with
//    Capacitor LocalNotifications (channel with sound + vibration, exact alarm when allowed, allowWhileIdle). The OS fires it even if
//    the app was closed. While the app is on screen the page cancels it ~1.5s before the end and beeps itself; skip/adjust/finish
//    cancels or reschedules it.
//  - web / PWA: only when the page is hidden (other app, screen off):
//    the service worker, which shows a notification at the end time (Notification Triggers where a browser has them,
//    otherwise a timer the worker keeps alive with waitUntil).
// It is taken back as soon as the page is visible again, so only one of the two ever alerts.
// Per device, off until the person allows notifications (simplelift_bgalert=1).
'use strict';
const RestAlert=(()=>{
  const KEY='simplelift_bgalert',ASKED='simplelift_bgalert_asked',TAG='simplelift-rest',NID=4201,CH='rest-timer',CUT=1500;
  let armed=0,handed=0,nPerm='default',cutT=0,chMade=0;
  const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}}};
  const N=()=>typeof Notification!=='undefined'?Notification:null;
  function native(){try{const L=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.LocalNotifications;return L&&typeof L.schedule==='function'?L:null}catch(e){return null}}
  const web=()=>!!(N()&&typeof navigator!=='undefined'&&'serviceWorker' in navigator);
  const supported=()=>!!(native()||web());
  const normN=d=>d==='granted'?'granted':d==='denied'?'denied':'default';
  function perm(){if(native())return nPerm;const n=N();return n?n.permission:'unsupported'}
  const wanted=()=>native()?ls.get(KEY)!=='0':ls.get(KEY)==='1';
  const on=()=>wanted()&&perm()==='granted';
  const hidden=()=>typeof document!=='undefined'&&document.visibilityState==='hidden';
  // the rest end this device is counting down, or 0
  function restEnd(){try{if(typeof timer==='undefined'||!timer||!restOn())return 0;const a=db().active;if(!a||(timer.sid&&timer.sid!==a.id))return 0;const next=(timer.rows||[]).filter(r=>!r.done&&+r.end>Date.now()).sort((x,y)=>x.end-y.end)[0];return next?+next.end:(+timer.end||0)}catch(e){return 0}}
  function toSW(m){try{const sw=navigator.serviceWorker;if(!sw)return;if(sw.controller){sw.controller.postMessage(m);return}
    sw.ready.then(r=>r.active&&r.active.postMessage(m)).catch(()=>{})}catch(e){}}
  function note(end){return{title:'My Bench Pad',body:t('timer.over'),tag:TAG,icon:'icon-192.png',badge:'icon-192.png',end}}
  let chP=null;
  function channel(L){if(!L||!L.createChannel)return Promise.resolve();if(chMade&&chP)return chP;chMade=1;try{chP=Promise.resolve(L.createChannel({id:CH,name:'Rest timer',description:'Alert when your rest is over',importance:5,visibility:1,vibration:true,lights:true})).catch(()=>{chMade=0;chP=null});return chP}catch(e){chMade=0;return Promise.resolve()}}
  // in the app the page beeps itself, so the scheduled system notification is dropped just before the end
  function cutoff(L,end){clearTimeout(cutT);cutT=0;const ms=end-CUT-Date.now();if(hidden()||ms<=0)return;
    cutT=setTimeout(()=>{cutT=0;if(hidden()||armed!==end)return;armed=0;window.__bgCancel=(window.__bgCancel||0)+1;Promise.resolve(L.cancel({notifications:[{id:NID}]})).catch(()=>{})},ms)}
  function arm(end){if(armed===end)return;armed=end;window.__bgArm=(window.__bgArm||[]).concat(end);const m=note(end),L=native();
    if(L){cutoff(L,end);channel(L).then(()=>Promise.resolve(L.cancel({notifications:[{id:NID}]})).catch(()=>{})).then(()=>L.schedule({notifications:[{id:NID,title:m.title,body:m.body,channelId:CH,schedule:{at:new Date(end),allowWhileIdle:true}}]})).catch(()=>{});return}
    toSW(Object.assign({type:'rest-arm'},m))}
  // close=true also clears a rest notification that is already showing (the person is back in the app)
  function disarm(close){if(!armed&&!close)return;const was=armed;armed=0;clearTimeout(cutT);cutT=0;if(was)window.__bgCancel=(window.__bgCancel||0)+1;const L=native();
    if(L){Promise.resolve(L.cancel({notifications:[{id:NID}]})).catch(()=>{});if(close&&L.removeAllDeliveredNotifications)Promise.resolve(L.removeAllDeliveredNotifications()).catch(()=>{});return}
    if(web())toSW({type:'rest-cancel',close:!!close})}
  function sync(close){const end=restEnd();if(on()&&end>Date.now()&&(hidden()||native()))arm(end);else disarm(close)}
  // back in the app: clear a shown rest notification, keep a pending one (it is cut off just before the end)
  function back(){const L=native();if(L&&L.removeAllDeliveredNotifications)Promise.resolve(L.removeAllDeliveredNotifications()).catch(()=>{});sync(!native())}
  // the page's own countdown reached the end while hidden: leave the background alert in place to fire
  // (or it ended while hidden and the background already had it: the page only shows its toast then)
  const owns=end=>end>0&&((armed===end&&hidden())||handed===end);
  function release(){armed=0;handed=0}
  async function request(){const L=native();
    if(L){try{const r=L.requestPermissions?await L.requestPermissions():{display:'granted'};nPerm=normN(r&&r.display)}catch(e){nPerm='denied'}return nPerm}
    const n=N();if(!n)return 'unsupported';if(n.permission!=='default')return n.permission;
    try{const r=await n.requestPermission();return r||n.permission}catch(e){return n.permission}}
  // call from a tap: the browser only shows its permission prompt for a user gesture
  async function enable(){ls.set(ASKED,'1');const p=await request();ls.set(KEY,p==='granted'?'1':null);sync();return p}
  function disable(){ls.set(KEY,native()?'0':null);ls.set(ASKED,'1');disarm(true)}
  const shouldOffer=()=>supported()&&!wanted()&&!ls.get(ASKED)&&perm()==='default';
  // After the first rest starts, the workout screen shows a small banner (never a modal mid-set) until Allow or ×.
  function offer(){if(shouldOffer())ls.set('simplelift_bgalert_offer','1')}
  const offering=()=>shouldOffer()&&ls.get('simplelift_bgalert_offer')==='1';
  function banner(){return offering()?`<div class="bnoffer" id="bnOffer" role="note" title="${esc(t('bn.askM'))}"><b class="grow">🔔 ${t('bn.askT')}</b><div class="row"><button type="button" class="btn sm acc" data-act="bnAllow">${t('bn.allow')}</button><button type="button" class="btn sm" data-act="bnLater" aria-label="${esc(t('bn.later'))}">${t('bn.later')}</button></div></div>`:''}
  function later(){ls.set(ASKED,'1');ls.set('simplelift_bgalert_offer',null)}
  async function refresh(){const L=native();if(!L||!L.checkPermissions)return;try{const r=await L.checkPermissions();nPerm=normN(r&&r.display);if(nPerm==='granted'&&ls.get(KEY)!=='0')ls.set(KEY,'1')}catch(e){}}
  // v52: Android app only. Notifications blocked (e.g. "Don't allow"): Settings offers a jump to the app's notification settings.
  function androidApp(){try{const C=window.Capacitor;if(!C||!native())return false;if(typeof C.getPlatform==='function')return C.getPlatform()==='android';return typeof C.isNativePlatform==='function'?!!C.isNativePlatform():true}catch(e){return false}}
  const blockedNative=()=>androidApp()&&perm()==='denied';
  // true when the settings screen was opened; false when this wrapper has no AppSettings plugin (older APK) or it failed
  async function openSettings(){try{const P=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.AppSettings;if(!P||typeof P.openNotificationSettings!=='function')return false;await P.openNotificationSettings();return true}catch(e){return false}}
  // back from the phone settings (or anywhere): read the permission again and redraw Settings if it changed
  let recheckP=null;
  function recheck(){if(!native()||hidden())return;if(recheckP)return recheckP;const before=nPerm+'|'+on();
    recheckP=refresh().then(()=>{recheckP=null;sync();if(before!==nPerm+'|'+on()&&typeof render==='function'&&typeof route!=='undefined'&&route&&route.v==='settings'&&document.querySelector('#rtBg'))render()}).catch(()=>{recheckP=null});return recheckP}
  async function ensureNativePerm(){const L=native();if(!L||ls.get(KEY)==='0')return;await refresh();if(nPerm==='granted'){sync();return}if(!ls.get(ASKED)&&nPerm==='default'){await enable()}}
  if(typeof document!=='undefined'){
    document.addEventListener('visibilitychange',()=>{if(!hidden()){const end=restEnd();if(armed&&armed===end&&end<=Date.now())handed=end}if(hidden())sync(false);else{back();recheck()}});
    try{const A=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.App;if(A&&A.addListener)A.addListener('appStateChange',st=>{if(st&&st.isActive)recheck()})}catch(e){}
    addEventListener('pagehide',()=>{const end=restEnd();if(on()&&end>Date.now())arm(end)});
    refresh().then(()=>{if(native()){sync();if(blockedNative()&&document.querySelector('#rtBg')&&typeof render==='function')render()}});setTimeout(()=>{if(!hidden()){if(native())back();else disarm(true)}},0)} // a fresh page takes back any alert an earlier page left with the worker
  return{supported,perm,wanted,on,enable,disable,sync,owns,release,shouldOffer,offer,banner,later,ensureNativePerm,blockedNative,openSettings,refresh,armed:()=>armed,TAG};
})();
