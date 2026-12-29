// v50: Rate / Share My Bench Pad (Settings rows) and the Android Back exit confirmation. See AGENTS.md.
'use strict';
const PLAY_URL='https://play.google.com/store/apps/details?id=app.simplelift',PLAY_MARKET='market://details?id=app.simplelift';
// iOS: the store link is the App Store page (config.js APP_STORE_URL, empty until the App Store Connect record exists).
const iosApp=()=>typeof isIOSApp==='function'&&isIOSApp();
const storeUrl=()=>iosApp()?(typeof APP_STORE_URL==='string'?APP_STORE_URL:''):PLAY_URL;
const capPlugin=n=>{try{const P=window.Capacitor&&Capacitor.Plugins;return P&&P[n]||null}catch(e){return null}};
function openLink(u){try{const w=window.open(u,'_blank','noopener');if(w)return true}catch(e){}
  try{const a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener noreferrer';document.body.appendChild(a);a.click();a.remove();return true}catch(e){return false}}
// Android app: the Play in-app review card when the wrapper has the plugin (Google decides whether it shows), else the Play Store app, else the web page.
async function rateApp(){
  // iOS: StoreKit's requestReview (e.g. @capacitor-community/in-app-review, which supports iOS) when the wrapper has it,
  // else the App Store page. Never opens Google Play.
  if(iosApp()){
    const R=capPlugin('InAppReview');
    if(R&&typeof R.requestReview==='function'){try{await R.requestReview();return 'review'}catch(e){}}
    const u=storeUrl();if(u){openLink(u);return 'web'}
    return 'none';
  }
  if(isNativeApp()){
    const R=capPlugin('InAppReview');
    if(R&&typeof R.requestReview==='function'){try{await R.requestReview();return 'review'}catch(e){}}
    try{location.href=PLAY_MARKET;return 'market'}catch(e){}
  }
  openLink(PLAY_URL);return 'web';
}
async function copyText(s){try{await navigator.clipboard.writeText(s);return true}catch(e){}
  try{const ta=document.createElement('textarea');ta.value=s;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok}catch(e){return false}}
// native share sheet (@capacitor/share in the app, navigator.share in a browser); if neither works or it fails, copy the link
async function shareApp(){
  const text=t('share.text'),S=capPlugin('Share'),U=storeUrl(); // iOS: App Store link, or no link yet (never the Play link)
  if(S&&typeof S.share==='function'){try{await S.share(Object.assign({title:'My Bench Pad',text,dialogTitle:t('set.share')},U?{url:U}:{}));return 'native'}catch(e){if(/cancel/i.test(String(e&&e.message||e)))return 'cancelled'}}
  else if(typeof navigator.share==='function'){try{await navigator.share(Object.assign({title:'My Bench Pad',text},U?{url:U}:{}));return 'web'}catch(e){if(e&&e.name==='AbortError')return 'cancelled'}}
  const C=U||text;const ok=await copyText(C);toast(ok?t('share.copied'):C,ok?'':'err');return ok?'copied':'none';
}

/* ---------- Android hardware Back on the main screen: ask before leaving ---------- */
// With a backButton listener registered, Capacitor hands every Back press to the page (it no longer goes back or exits by itself),
// so this repeats what Back did before: an open sheet stays open (Back is swallowed), otherwise the in-app Back.
let exitOpen=false,exitBg=null;
const kpOpen=()=>{try{return typeof Keypad!=='undefined'&&Keypad.isOpen()}catch(e){return false}};
function atMain(){return legalOK()&&stack.length===0&&!(route.v==='ai'&&ai&&ai.step>0)&&!(db().active&&route.v!=='session'&&route.v!=='home')}
async function exitConfirm(){
  if(exitOpen)return;exitOpen=true;
  const a=db().active;
  const p=sheet({title:t('exit.title'),msg:a?t('exit.workout'):'',actions:[{v:1,label:t('exit.exit'),cls:'bad'},{v:0,label:t('cancel')}]});
  exitBg=document.querySelector('.sheet-bg');if(exitBg)exitBg.id='exitAsk';
  const v=await p;exitOpen=false;exitBg=null;
  if(v===1){const A=capPlugin('App');try{if(A&&A.exitApp)await A.exitApp()}catch(e){}}
}
async function nativeBack(){
  if(typeof Paywall!=='undefined'&&Paywall&&Paywall.locked()){const A=capPlugin('App');try{if(A&&A.exitApp)await A.exitApp()}catch(e){}return} // paywall: Back leaves the app
  if(exitOpen){const bg=exitBg;if(bg&&bg.isConnected)bg.dispatchEvent(new MouseEvent('click',{bubbles:true}));return} // Back on the question = Cancel
  if(document.querySelector('.sheet-bg,.sheet'))return;            // same as before: Back does nothing while a sheet is open
  if(kpOpen()){try{Keypad.close()}catch(e){}return}
  if(atMain()){await exitConfirm();return}
  await back();armBack();
}
(function(){const init=()=>{if(iosApp())return; // iOS has no system Back button; the exit confirmation is Android-only
  const A=capPlugin('App');if(!A||typeof A.addListener!=='function'||!isNativeApp())return;
  try{A.addListener('backButton',nativeBack)}catch(e){}};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init()})();

/* ---------- v52: "? How to" on each workout exercise card: opens a Google search for how to do that exercise ---------- */
// Android app: Capacitor's WebView sends any top-level navigation to another site out to the phone's browser
// (Bridge.launchIntent -> ACTION_VIEW) and keeps this page, so Back returns straight to the live workout.
// It does not support new windows (target=_blank / window.open), so in the app the link navigates in place and is handed off.
// In a web browser the link keeps target=_blank and opens a new tab, leaving the workout open.
function howToName(e){const n=(typeof exNow==='function'?exNow(e):e&&e.name)||'';return typeof I18N!=='undefined'&&I18N.exName?I18N.exName(n):n}
function howToUrl(name){return 'https://www.google.com/search?q='+encodeURIComponent('how to do '+name)}
function howToPill(e){
  const name=howToName(e),native=typeof isNativeApp==='function'&&isNativeApp();
  return '<a class="xh-howto" data-act="exHowTo" href="'+esc(howToUrl(name))+'"'+(native?'':' target="_blank"')+' rel="noopener noreferrer" aria-label="'+tA('s.howTo')+': '+esc(name)+'"><b aria-hidden="true">?</b><span>'+esc(t('s.howTo'))+'</span></a>';
}

/* ---------- v52: "↗ Swipe ›" hint under horizontal day-pill strips that run off the edge ---------- */
// Shown only while the strip overflows and is not scrolled to its end; tapping it scrolls the strip along.
const SWIPE_ARROW='<svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 9.5 9 3M4.2 3H9v4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const isRtl=()=>document.documentElement.getAttribute('dir')==='rtl';
function swipeHintFor(strip){
  let row=strip.nextElementSibling;
  if(!row||!row.classList.contains('swipe-row')){
    row=document.createElement('div');row.className='swipe-row';row.hidden=true;
    const b=document.createElement('button');b.type='button';b.className='swipe-hint';
    b.innerHTML=SWIPE_ARROW+'<span></span><span class="swipe-ch" aria-hidden="true">›</span>';
    b.addEventListener('click',()=>{try{strip.scrollBy({left:isRtl()?-160:160,behavior:'smooth'})}catch(e){strip.scrollLeft+=(isRtl()?-160:160)}});
    row.appendChild(b);strip.after(row);
    strip.addEventListener('scroll',()=>swipeSync(strip,row),{passive:true});
  }
  return row;
}
function swipeSync(strip,row){
  row=row||swipeHintFor(strip);
  const over=strip.scrollWidth>strip.clientWidth+4;
  const atEnd=Math.abs(strip.scrollLeft)+strip.clientWidth>=strip.scrollWidth-8;
  const show=over&&!atEnd&&strip.clientWidth>0;
  const label=t('swipe.hint');
  const b=row.firstElementChild;if(b.firstElementChild.nextElementSibling.textContent!==label){b.firstElementChild.nextElementSibling.textContent=label;b.setAttribute('aria-label',label)}
  row.classList.toggle('rtl',isRtl());
  row.hidden=!show;
}
function swipeHintsSync(){
  document.querySelectorAll('.daytabs').forEach(s=>swipeSync(s));
}
window.addEventListener('resize',()=>swipeHintsSync());
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>swipeHintsSync()).catch(()=>{});
