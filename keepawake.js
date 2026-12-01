// v45: keep the screen on while a workout is open (Settings: "Keep screen on during workouts", on by default).
// Web: the Screen Wake Lock API, taken again when the page comes back to the foreground (the browser drops the lock when it is hidden).
// Android app: the wrapper's KeepAwake plugin (capacitor/keep-awake) sets FLAG_KEEP_SCREEN_ON on the window, which is more
// reliable than the Wake Lock API inside a WebView. If the plugin is missing the Wake Lock API is used instead.
// The lock is held only while db().active is set, so finishing or discarding the workout releases it and the phone sleeps normally.
'use strict';
const KeepAwake=(()=>{
  let sentinel=null,pending=false,native=false;
  const want=()=>{try{return !!db().active&&db().settings.keepAwake!==false}catch(e){return false}};
  const plugin=()=>{try{const C=window.Capacitor,p=C&&C.Plugins&&C.Plugins.KeepAwake;return p&&typeof p.enable==='function'?p:null}catch(e){return null}};
  function viaPlugin(on){const p=plugin();if(!p)return false;
    try{const r=p[on?'enable':'disable']();if(r&&typeof r.catch==='function')r.catch(()=>{});native=on;return true}catch(e){return false}}
  async function acquire(){
    if(sentinel||pending||!navigator.wakeLock||document.visibilityState!=='visible')return;
    pending=true;
    try{const s=await navigator.wakeLock.request('screen');
      if(!want()){s.release().catch(()=>{});return}
      sentinel=s;s.addEventListener('release',()=>{if(sentinel===s)sentinel=null})}
    catch(e){}finally{pending=false}}
  function release(){const s=sentinel;sentinel=null;if(s)try{s.release().catch(()=>{})}catch(e){}}
  // force: ask the plugin again even when it already holds the flag (after the app returns to the foreground)
  function sync(force){const on=want();
    if(plugin()&&((on===native&&!(force&&on))||viaPlugin(on))){if(!on)release();return on}
    if(on)acquire();else release();
    return on}
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync(true)});
  return{sync,want,held:()=>native||!!sentinel}})();
