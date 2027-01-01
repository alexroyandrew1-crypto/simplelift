// Shell: helpers, navigation, and the render pass. Classic script so live.js can call these globals.
'use strict';
// v45: html.lite drops the glass blur on low-end phones (little memory or few cores) and when the OS asks for less transparency.
function liteFx(n,mm){try{const m=n.deviceMemory,c=n.hardwareConcurrency;return !!((m&&m<=3)||(c&&c<=4)||(mm&&mm('(prefers-reduced-transparency: reduce)').matches))}catch(e){return false}}
if(liteFx(navigator,window.matchMedia&&window.matchMedia.bind(window)))document.documentElement.classList.add('lite');
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=()=>Store.db;
const U=()=>db().settings.units;
const KG_PER_LB=0.45359237;
// Store a precise conversion (not 0.5-rounded) so 100 lb → kg → lb is 100, not 100.5.
// 100 lb * 0.45359237 = 45.359237 kg; display uses fmtW (nearest 0.5 → 45.5). IEEE dust under 1e-9 is snapped.
function convW(n,from,to){if(from===to||n===''||n==null)return n;n=+n;if(!isFinite(n)||n===0)return n;
  const x=from==='lb'&&to==='kg'?n*KG_PER_LB:from==='kg'&&to==='lb'?n/KG_PER_LB:n;
  return Math.abs(x-Math.round(x*2)/2)<1e-9?Math.round(x*2)/2:x}
function fmtW(n){if(n===''||n==null)return n;n=+n;if(!isFinite(n))return n;return Math.round(n*2)/2}
function convertAllUnits(from,to){if(from===to)return;
  const walkEx=e=>{if(!e)return;if('weight' in e)e.weight=convW(e.weight,from,to);
    if(Array.isArray(e.sets))e.sets.forEach(s=>{if(!s)return;if('w' in s)s.w=convW(s.w,from,to);if('sw' in s)s.sw=convW(s.sw,from,to)})};
  const walkPlan=p=>p&&(p.days||[]).forEach(d=>(d.exercises||[]).forEach(walkEx));
  const src=db();
  const clone=JSON.parse(JSON.stringify({plans:src.plans,active:src.active,history:src.history,draft:(typeof draft!=='undefined'&&draft)?draft:null}));
  (clone.plans||[]).forEach(walkPlan);
  if(clone.active)(clone.active.exercises||[]).forEach(walkEx);
  (clone.history||[]).forEach(w=>{(w.exercises||[]).forEach(walkEx);if(w.units===from)w.units=to});
  if(clone.draft)walkPlan(clone.draft);
  // commit the converted clone only if the walk finished (throws leave the live db untouched)
  src.plans=clone.plans;src.active=clone.active;src.history=clone.history;
  if(typeof draft!=='undefined'&&draft&&clone.draft){Object.keys(draft).forEach(k=>delete draft[k]);Object.assign(draft,clone.draft)}}
const fmtDate=t=>new Date(t).toLocaleDateString(I18N.locale(),{weekday:'short',month:'short',day:'numeric'});
const tA=(k,v)=>esc(t(k,v)); // translated text for HTML attributes
// Three bouncing dots (used across all AI loading states)
function aiDots(sz){const c='ai-dots'+(sz?' ai-dots-'+sz:'');return '<span class="'+c+'" aria-hidden="true"><i></i><i></i><i></i></span>'}
// v42: a short optional note on a set (e.g. "switched to dumbbell bench"). Plain text, one line, at most 140 characters.
// Always shown through esc(); the watches and the SL1 / live snapshot formats never carry it.
const SET_NOTE_MAX=140;
const cleanNote=v=>Array.from(String(v??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim()).slice(0,SET_NOTE_MAX).join('').trim();
const setNote=s=>s&&typeof s.note==='string'?cleanNote(s.note):'';
// v52: optional RPE logging (Settings > Workout, off by default). A set's rpe is a number 6-10 in 0.5 steps; anything else counts as unset.
const RPE_VALUES=[6,6.5,7,7.5,8,8.5,9,9.5,10];
const rpeOf=s=>{const v=s&&s.rpe!=null&&s.rpe!==''?+s.rpe:NaN;return RPE_VALUES.includes(v)?v:null};
const rpeOn=()=>{try{return db().settings.rpeLogging===true}catch(e){return false}};
const rpeTxt=v=>num(v);
let rpeOpen=null; // {j,k} of the set whose inline RPE picker is open
const num=n=>I18N.num(n);
const isLower=n=>!!libFind(n)?.lower;

/* ---------- toasts + sheets (replace alert/confirm) ---------- */
function toast(m,kind){const t=$('#toast');t.textContent=m;t.className='show'+(kind?' '+kind:'');clearTimeout(t._h);
  t._h=setTimeout(()=>t.classList.remove('show'),Math.min(6000,Math.max(1800,String(m).length*55)))}
// sheet({title,msg,html,actions:[{v,label,cls,run}]}) -> Promise<v|null>. run(el) may return true (close) or an error string.
let sheetVals={};
function sheet({title,msg,html,actions}){
  document.querySelectorAll('.sheet-bg').forEach(x=>x.remove());
  const o=document.createElement('div');o.className='sheet-bg';
  o.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shT"><h3 id="shT">${esc(title)}</h3>${msg?`<div class="sheet-msg">${esc(msg)}</div>`:''}${html||''}
    <div class="sheet-err" role="alert"></div><div class="sheet-acts">${actions.map((a,i)=>`<button class="btn full ${a.cls||''}" data-sv="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
  return new Promise(res=>{let kd;
    const done=v=>{sheetVals={};o.querySelectorAll('input[name],textarea[name]').forEach(i=>sheetVals[i.name]=i.type==='checkbox'?i.checked:i.type==='radio'?(i.checked?i.value:sheetVals[i.name]):i.value);o.remove();document.removeEventListener('keydown',kd);res(v)};
    kd=e=>{if(e.key==='Escape')done(null)};document.addEventListener('keydown',kd);
    o.addEventListener('click',async e=>{if(e.target===o){done(null);return}const b=e.target.closest('[data-sv]');if(!b||b.disabled)return;const a=actions[+b.dataset.sv];
      if(a.run){const lbl=b.textContent;b.disabled=true;b.textContent=t('working');const r=await a.run(o);if(r!==true){o.querySelector('.sheet-err').textContent=r||t('err.generic');b.disabled=false;b.textContent=lbl;return}}
      done(a.v)});
    document.body.appendChild(o);(o.querySelector('input')||o.querySelector('[data-sv]')).focus()})}
const ask=(title,msg,ok,okCls='acc',cancel=t('cancel'))=>sheet({title,msg,actions:[{v:1,label:ok,cls:okCls},{v:0,label:cancel}]}).then(v=>v===1);
const info=(title,msg)=>sheet({title,msg,actions:[{v:1,label:t('ok'),cls:'acc'}]});

/* ---------- routing ---------- */
let route={v:'home',p:{}},stack=[],draft=null,draftSnap='',ai=null,timer=null;
const snap=p=>JSON.stringify(p,(k,v)=>k[0]==='_'?undefined:v);
function openDraft(p){draft=p;draftSnap=snap(p)}
const draftDirty=()=>!!draft&&(!!draft._new||snap(draft)!==draftSnap);
async function guard(){if(!draftDirty())return true;
  const ok=await ask(t('guard.title'),draft._new&&route.v==='editor'?t('guard.newPlan'):t('guard.unsaved'),t('guard.discard'),'bad',t('guard.keep'));
  if(ok)draftSnap=snap(draft);return ok}
/* ---------- v28: plan-creation flow (guided wizard / paste) keeps its answers until saved, cancelled or started over ---------- */
const FLOW_KEY='simplelift_flow';
function flowGet(){try{return JSON.parse(localStorage.getItem(FLOW_KEY))||{}}catch(e){return{}}}
function flowSet(o){const f=Object.assign(flowGet(),o);for(const k in f)if(f[k]==null)delete f[k];try{if(Object.keys(f).length)localStorage.setItem(FLOW_KEY,JSON.stringify(f));else localStorage.removeItem(FLOW_KEY)}catch(e){}}
function saveFlow(){if(route.v==='ai'&&ai)flowSet({ai:ai.step||aiHasAnswers()?{step:ai.step,a:ai.a}:null,at:'ai'});else if(route.v==='paste')flowSet({paste:route.p.text||'',at:'paste'})}
  // Back to the chooser (or another Plans screen) keeps the draft, same as the AI wizard; save / cancel / start-over still clear it
const freshAI=()=>({step:0,a:{injuries:'',focus:[],equipment:[]}}); // v48: equipment is multi-pick (old flows with a string still load)
const aiHasAnswers=()=>!!ai&&Object.entries(ai.a).some(([k,v])=>Array.isArray(v)?v.length:v!==''&&v!=null);
// Android system back / browser back: one history entry stands for "there is somewhere to go back to"
let backArmed=false;
const canBack=()=>stack.length>0||(route.v==='ai'&&!!ai&&ai.step>0);
function armBack(){
  // Also arm while a workout is in progress on any other page, so system Back returns to that
  // workout again (tab() clears the in-app stack, which used to make Back fall through to Today).
  const want=canBack()||(!!db().active&&route.v!=='session'&&route.v!=='home');
  if(want&&!backArmed){try{history.pushState({sl:1},'')}catch(e){}backArmed=true}}
addEventListener('popstate',()=>{backArmed=false;const sh=document.querySelector('.sheet-bg,.sheet');if(sh){armBack();return}back().then(armBack)});
// Titles are set with textContent, so strings stored HTML-escaped ("Data &amp; support") must be decoded or the code shows.
const plainText=s=>{const d=document.createElement('textarea');d.innerHTML=String(s??'');return d.value};
const signInNeeded=()=>typeof SignIn!=='undefined'&&SignIn.needed();
function go(v,p={},push=true){if(!legalOK()&&v!=='legal'&&v!=='home'){toast(t('lg.ackFirst'));return}if(signInNeeded()&&v!=='legal')return;if(push){route.scroll=window.scrollY||0;stack.push(route)}route={v,p};afterNav()}
// v30: tab() clears the in-app stack but leaves the browser Back sentinel. Back then had nowhere
// to go and opened Today, which draws the plan (no checks) while the rest interval keeps alarming.
function pop(){
  if(stack.length)route=stack.pop();
  else if(db().active&&route.v!=='session'&&route.v!=='home')route={v:'session',p:{}};
  else route={v:'home',p:{}};
  afterNav()}
async function back(){if(route.v==='ai'&&ai&&ai.step>0){ACT.aiPrev();return}
  if(route.v==='pbQ'&&typeof PB!=='undefined'&&PB.S.step>0){ACT.pbBack();return} // one wizard step back, answers kept
  // back from a new plan to the wizard / paste screen it came from: not leaving the flow, the answers are still there
  const toFlow=route.v==='editor'&&draft&&draft._new&&stack.length&&(/^(ai|paste)$/.test(stack[stack.length-1].v)||(!!draft._planChat&&stack[stack.length-1].v==='planChatPreview'&&snap(draft)===draftSnap));
  if(!toFlow&&(route.v==='editor'||(route.v==='day'&&route.p.direct))&&!await guard())return;if(toFlow)draftSnap=snap(draft);pop()}
async function tab(v){if(signInNeeded()){stack=[];route={v:'signin',p:{}};afterNav();return}if(!legalOK()){toast(t('lg.ackFirst'));if(route.v!=='home'){stack=[];route={v:'home',p:{}};afterNav()}return}if((route.v==='editor'||route.v==='day')&&!await guard())return;stack=[];if(v==='home'&&db().active)v='session'; // v27: Today returns to the running workout
  const fl=flowGet();
  // v52 test7: the Plans tab always opens the Plans list; a saved legacy Guided wizard (at:'ai') never reopens from the tab.
  if(v==='plans'&&fl.at==='ai')flowSet({ai:null,at:null});
  route={v,p:{}};afterNav()}
$('#back').onclick=back;
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));

// v49: when WATCH_ENABLED is false, strings that mention the watch use their ".nw" (no watch) variant.
const tw=(k,v)=>t(WATCH_ENABLED?k:k+'.nw',v);
const WATCH_VIEWS=['watch','pair','watchSettings'];
const TITLES={legal:'lg.legal',home:'tab.today',plans:'tab.plans',day:'title.editDay',ai:'title.newPlan',paste:'title.paste',watch:'title.watch',account:'title.account',pair:'title.pair',chooser:'title.newPlan',session:'title.workout',history:'tab.history',hist:'title.workout',settings:'tab.settings',watchSettings:'title.watchSettings'};
const ROOT={legal:'settings',home:'home',session:'home',plans:'plans',editor:'plans',day:'plans',chooser:'plans',ai:'plans',paste:'plans',history:'history',hist:'history',settings:'settings',account:'settings',pair:'settings',watch:'settings',watchSettings:'settings'};
// Which screen is showing: the view, plus the Settings section / legal document, which are separate screens.
function screenKey(v){const p=route.p||{};return v==='settings'?'settings:'+(p.sec||''):v==='legal'?'legal:'+(p.doc||''):v}
function stripScrolls(m){const out=[];m.querySelectorAll('*').forEach(el=>{if(el.scrollLeft||el.scrollTop)out.push([childPath(el,m),el.scrollLeft,el.scrollTop])});return out}
function childPath(el,root){const p=[];while(el&&el!==root){const par=el.parentNode;p.push([...par.children].indexOf(el));el=par}return p.reverse().join('.')}
function restoreStripScrolls(m,keep){for(const [path,x,y] of keep){let el=m;for(const i of path.split('.')){el=el&&el.children[+i]}if(el){if(x)el.scrollLeft=x;if(y)el.scrollTop=y}}}
function render(){
  if(window.SL_WEB_LOCK){if(window.WebLock)WebLock.paint();return} // website/PWA: branded Google Play page instead of the app
  if(!WATCH_ENABLED&&(WATCH_VIEWS.includes(route.v)||(route.v==='settings'&&route.p.sec==='devices'))){route={v:'settings',p:{}};stack=[]}
  if(!legalOK()&&route.v!=='legal'&&route.v!=='home'){route={v:'home',p:{}};stack=[]}
  document.body.classList.toggle('need-ack',!legalOK());
  const siGate=legalOK()&&signInNeeded();
  document.body.classList.toggle('need-signin',siGate);
  if(siGate&&route.v!=='legal'){route={v:'signin',p:{}};stack=[]}
  let v=route.v;if(!VIEWS[v]){v=route.v=v==='progress'?'history':'home'}
  $('#title').textContent=plainText(!legalOK()&&v==='home'?'My Bench Pad':v==='legal'?t({terms:'lg.terms',health:'lg.health',privacy:'lg.privacy'}[route.p.doc]||'lg.legal'):v==='editor'?t(draft&&draft._new?'title.newPlan':'title.editPlan'):v==='day'&&route.p.direct?t('title.editDay'):v==='settings'&&route.p.sec&&SET_SECS[route.p.sec]?t(SET_SECS[route.p.sec].title):TITLES[v]?t(TITLES[v]):'My Bench Pad');
  $('#back').style.visibility=stack.length?'visible':'hidden';
  const planShare=document.getElementById('planHeaderShare');
  if(v==='editor'&&draft&&typeof PlanShare!=='undefined'){
    const html=PlanShare.btn('draft');
    if(planShare){if(planShare.dataset.html!==html){planShare.innerHTML=html;planShare.dataset.html=html}}
    else{const w=document.createElement('div');w.id='planHeaderShare';w.innerHTML=html;w.dataset.html=html;document.getElementById('top').appendChild(w)}
  }else if(planShare)planShare.remove();
  const root=v==='watch'&&db().active?'home':ROOT[v];
  document.querySelectorAll('#tabs button').forEach(b=>{const on=b.dataset.tab===root;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  document.body.classList.toggle('session-screen',v==='session'); // v52: the Workout header scrolls away with the page
  const m=$('#view');
  // v52: the fade-in is for opening a screen. Re-drawing the same screen (a settings toggle, a privacy switch,
  // a filter pill) must not replay it, or the whole page flashes. Keep scroll positions of inner strips too.
  const scr=screenKey(v),same=render.scr===scr&&m.childNodes.length>0;render.scr=scr;
  if(same){
    m.style.animation='none';
    const y=window.scrollY,keep=stripScrolls(m);
    m.innerHTML=VIEWS[v](route.p);
    restoreStripScrolls(m,keep);
    if(window.scrollY!==y)scrollTo(0,y);
  }else{
    m.style.animation='none';m.offsetHeight;m.style.animation='';
    m.innerHTML=VIEWS[v](route.p);
  }
  resumeRest();renderGate();saveFlow();armBack();updateNet();
  if(typeof cdAfterRender==='function')cdAfterRender(); // v48: cardio stopwatch clock
  if(typeof KeepAwake!=='undefined')KeepAwake.sync(); // v45: screen stays on while a workout is open
  if(typeof SignIn!=='undefined'&&SignIn)SignIn.afterRender();
  if(typeof Friends!=='undefined'&&Friends)Friends.afterRender();
  if(typeof Paywall!=='undefined'&&Paywall)Paywall.sync(); // required subscription paywall
  if(typeof kbSync==='function')kbSync(false,true);
  if((v==='planChat'||v==='progressAi')&&typeof pcAfterRender==='function')pcAfterRender();
  if((v==='planChat'||v==='progressAi')&&typeof aihEnsure==='function')aihEnsure(v==='planChat'?'plan':'progress');
  if(typeof swipeHintsSync==='function')swipeHintsSync(); // v52: Swipe hint under overflowing day strips
  const homeDays=v==='home'&&route.v==='home'&&legalOK()&&!!m.querySelector('.daycard');
  document.body.classList.toggle('home-swipe',homeDays);
  if(homeDays)$('#title').textContent=plainText(homeDayTitle());
  if(v==='history'&&typeof phSyncEntry==='function')phSyncEntry();
  if(v==='history'&&typeof cnDecorateHistory==='function')cnDecorateHistory(); // v52: photo count on the Progress photos row
  if(v!=='photos'&&v!=='photoCompare'&&typeof phCloseViewer==='function')phCloseViewer();
  afterNav.v=route.v;
}
// Entering the workout from another page scrolls to the exercise you were on. Re-rendering a set does not.
function afterNav(){
  const y=+route.scroll||0;
  const entered=route.v==='session'&&afterNav.v!=='session';
  render();
  // A fresh screen opens at the top. Back (in-app or the browser) returns to the scroll that was saved on the way in.
  if(entered)scrollToFocus();
  else if(route.v!=='session')scrollTo(0,y);
  const pin=route.v==='pair'&&$('#pairIn');if(pin)pin.focus();
}
function scrollToFocus(){
  const a=db().active;if(!a||route.v!=='session')return;
  const done=(a.exercises||[]).some(e=>(e.sets||[]).some(x=>x.done));
  if(!(a.focus|0)&&!done){scrollTo({top:0,behavior:'auto'});return}
  const card=document.querySelector(`.ex-card[data-ex="${a.focus|0}"]`);if(!card)return;
  const hdr=Math.max(0,($('header')||{getBoundingClientRect:()=>({bottom:0})}).getBoundingClientRect().bottom); // 0 once a non-pinned header has scrolled away
  scrollTo({top:Math.max(0,scrollY+card.getBoundingClientRect().top-hdr-8),behavior:'auto'});
}
function noteFocus(j){const a=db().active;if(a&&j>=0&&a.exercises&&j<a.exercises.length)a.focus=j}

/* ---------- helpers ---------- */
function nextDayIndex(plan){if(!plan||!plan.days.some(d=>!d.rest&&d.exercises.length))return -1;
  let i=(plan.next||0)%plan.days.length;for(let k=0;k<plan.days.length;k++){const d=plan.days[(i+k)%plan.days.length];if(!d.rest&&d.exercises.length)return(i+k)%plan.days.length}return -1}
const repTxt=e=>e.repMin===e.repMax?e.repMin:`${e.repMin}–${e.repMax}`;
const restTxt=s=>s>=60?`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`:t('unit.sec',{n:s});
const AI_TAG='<span class="tag ai">✨ AI</span>';
// v44: true inside the Android (Capacitor) wrapper, false on the website. Play forbids links to outside payment methods in the app.
const isNativeApp=()=>{try{const C=window.Capacitor;return !!(C&&(typeof C.isNativePlatform==='function'?C.isNativePlatform():(typeof C.getPlatform==='function'&&C.getPlatform()!=='web')))}catch(e){return false}};
// v44: Play's AI-generated content policy needs an in-app way to report AI output. Opens a pre-filled email to support.
const isPaidLocked=w=>['paid','signin','verify'].includes(w);

