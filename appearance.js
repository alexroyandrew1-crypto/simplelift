// Appearance: Dark (default, the dark blue gradient), Light, or Match phone, plus an accent colour.
// The choice is kept on this device in localStorage (simplelift_appearance, simplelift_accent), like the language and text size.
// The inline script in index.html <head> applies the saved choice before the first paint; this file keeps it in sync afterwards.
'use strict';
const Appearance=(()=>{
  const PREF_KEY='simplelift_appearance',ACCENT_KEY='simplelift_accent';
  const PREFS=['dark','light','system'];
  const ACCENTS=[
    {id:'mint',swatch:'#5ee8b2'},
    {id:'blue',swatch:'#78b7ff'},
    {id:'purple',swatch:'#c3a6ff'},
    {id:'orange',swatch:'#ffb36b'},
    {id:'red',swatch:'#ff9292'},
    {id:'pink',swatch:'#ff9fcb'}];
  const THEME_COLOR={dark:'#0a0828',light:'#f6f7f9'};
  const mq=window.matchMedia?window.matchMedia('(prefers-color-scheme: light)'):null;
  const read=(k,ok,dflt)=>{try{const v=localStorage.getItem(k);return ok.includes(v)?v:dflt}catch(e){return dflt}};
  const pref=()=>read(PREF_KEY,PREFS,'dark');
  const accent=()=>read(ACCENT_KEY,ACCENTS.map(a=>a.id),'mint');
  const resolved=()=>pref()==='system'?(mq&&mq.matches?'light':'dark'):pref();
  function nativeBars(theme){
    // Android and iOS wrappers: a small Appearance plugin sets the status/navigation bar icon colour and the
    // background behind the system bars, and remembers it so the next launch starts with the right bars.
    try{const C=window.Capacitor;const P=C&&C.Plugins&&C.Plugins.Appearance;
      if(P&&C.isNativePlatform&&C.isNativePlatform()){const r=P.setTheme({theme});if(r&&r.catch)r.catch(()=>{})}}catch(e){}
  }
  function apply(){
    const h=document.documentElement,theme=resolved();
    h.setAttribute('data-theme',theme);h.setAttribute('data-accent',accent());
    h.style.colorScheme=theme;
    const m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',THEME_COLOR[theme]);
    nativeBars(theme);
    return theme;
  }
  function setPref(v){if(!PREFS.includes(v))return;try{if(v==='dark')localStorage.removeItem(PREF_KEY);else localStorage.setItem(PREF_KEY,v)}catch(e){}apply()}
  function setAccent(v){if(!ACCENTS.some(a=>a.id===v))return;try{if(v==='mint')localStorage.removeItem(ACCENT_KEY);else localStorage.setItem(ACCENT_KEY,v)}catch(e){}apply()}
  // Match phone: follow changes to the phone's setting while the app is open, and re-check when it comes back.
  if(mq){const onChange=()=>{if(pref()==='system')apply()};
    if(mq.addEventListener)mq.addEventListener('change',onChange);else if(mq.addListener)mq.addListener(onChange)}
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')apply()});
  window.addEventListener('pageshow',()=>apply());
  window.addEventListener('focus',()=>apply());
  try{const C=window.Capacitor,App=C&&C.Plugins&&C.Plugins.App;if(App&&App.addListener)App.addListener('appStateChange',s=>{if(!s||s.isActive)apply()})}catch(e){}
  // Another tab or window of the app changed the choice.
  window.addEventListener('storage',e=>{if(!e.key||e.key===PREF_KEY||e.key===ACCENT_KEY)apply()});
  function card(){
    const p=pref(),a=accent();
    return '<div class="card ap-card" id="appearanceCard"><div class="ap-row"><h3 id="apT">'+t('ap.title')+'</h3><div class="ap-desc">'+t('ap.hint')+'</div>'
      +'<div class="ap-seg" role="radiogroup" aria-labelledby="apT">'+PREFS.map(v=>'<button type="button" role="radio" data-act="setAppearance" data-v="'+v+'" aria-checked="'+(v===p)+'">'+t('ap.'+v)+'</button>').join('')+'</div></div>'
      +'<div class="ap-row"><h3 id="accT">'+t('acc.title')+'</h3>'
      +'<div class="ap-swatches" role="radiogroup" aria-labelledby="accT">'+ACCENTS.map(x=>'<button type="button" class="ap-swatch" role="radio" data-act="setAccent" data-v="'+x.id+'" aria-label="'+tA('acc.'+x.id)+'" aria-checked="'+(x.id===a)+'" style="--swatch:'+x.swatch+'"><span class="ap-dot" aria-hidden="true">'+(x.id===a?'<svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>':'')+'</span><span aria-hidden="true">'+t('acc.'+x.id)+'</span></button>').join('')+'</div></div></div>';
  }
  apply();
  return {pref,accent,resolved,apply,setPref,setAccent,card,ACCENTS,PREFS};
})();
