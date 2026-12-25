// v50: Rate / Share Simple Lift (Settings rows) and the Android Back exit confirmation. See AGENTS.md.
'use strict';
const PLAY_URL='https://play.google.com/store/apps/details?id=app.simplelift',PLAY_MARKET='market://details?id=app.simplelift';
const capPlugin=n=>{try{const P=window.Capacitor&&Capacitor.Plugins;return P&&P[n]||null}catch(e){return null}};
function openLink(u){try{const w=window.open(u,'_blank','noopener');if(w)return true}catch(e){}
  try{const a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener noreferrer';document.body.appendChild(a);a.click();a.remove();return true}catch(e){return false}}
// Android app: the Play in-app review card when the wrapper has the plugin (Google decides whether it shows), else the Play Store app, else the web page.
async function rateApp(){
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
  const text=t('share.text'),S=capPlugin('Share');
  if(S&&typeof S.share==='function'){try{await S.share({title:'Simple Lift',text,url:PLAY_URL,dialogTitle:t('set.share')});return 'native'}catch(e){if(/cancel/i.test(String(e&&e.message||e)))return 'cancelled'}}
  else if(typeof navigator.share==='function'){try{await navigator.share({title:'Simple Lift',text,url:PLAY_URL});return 'web'}catch(e){if(e&&e.name==='AbortError')return 'cancelled'}}
  const ok=await copyText(PLAY_URL);toast(ok?t('share.copied'):PLAY_URL,ok?'':'err');return ok?'copied':'none';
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
(function(){const init=()=>{const A=capPlugin('App');if(!A||typeof A.addListener!=='function'||!isNativeApp())return;
  try{A.addListener('backButton',nativeBack)}catch(e){}};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init()})();
