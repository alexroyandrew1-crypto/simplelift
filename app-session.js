// Rest timer, legal gate, and watch-settings form state.
'use strict';
/* ---------- rest timer ---------- */
// v24: finishing the last set of an exercise glides to the next exercise that still has sets to do (or to Finish).
// The target lands below the sticky header and above any bar still floating at the bottom (tab bar). The check-mode row and Finish stay in the page flow.
const AUTO_NEXT_MS=300;
function bottomBars(){let lim=innerHeight;for(const el of document.querySelectorAll('.sessfoot,nav#tabs,#timer')){const r=el.getBoundingClientRect();
  const st=getComputedStyle(el);if(!r.height||st.display==='none'||st.visibility==='hidden')continue;if(r.bottom>=innerHeight-2||st.position==='fixed'||st.position==='sticky')lim=Math.min(lim,r.top)}return lim}
function autoNext(j){
  if(route.v!=='session'||!db().active)return;const ae=document.activeElement;if(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
  const ex=db().active.exercises;let n=-1;for(let i=j+1;i<ex.length;i++)if(ex[i].sets.some(x=>!x.done)){n=i;break}
  const reduce=matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches,behavior=reduce?'auto':'smooth';
  const hdr=($('header')||{getBoundingClientRect:()=>({bottom:0})}).getBoundingClientRect().bottom,lim=bottomBars(),gap=8;
  if(n<0){const f=$('[data-act="finish"]');if(!f)return;const r=f.getBoundingClientRect();if(r.top>=hdr&&r.bottom<=innerHeight)return;
    scrollTo({top:document.documentElement.scrollHeight,behavior});return}
  if(db().active&&db().active.focus!==n){db().active.focus=n;Store.save(true)}
  const card=$(`.ex-card[data-ex="${n}"]`);if(!card)return;const r=card.getBoundingClientRect();
  if(r.top>=hdr+gap/2&&r.bottom<=lim)return; // already fully visible between header and bottom bars
  // align the card top under the header; if it fits in the free band, that also keeps its bottom above the bars
  const y=scrollY+r.top-hdr-gap;scrollTo({top:Math.max(0,y),behavior})}
function startTimer(sec,j){if(!restOn()||!db().active)return;const s=Math.max(1,Math.round(+sec||0));runTimer(Date.now()+s*1000,s*1000,j);startCue();
  if(typeof RestAlert!=='undefined'&&RestAlert.shouldOffer()){RestAlert.offer();if(route.v==='session'&&!$('#bnOffer'))render()}} // v42: offer once, on the first rest
// v29: optional buzz and chime when a rest starts (only from a set tick, never on restore). Both off by default.
// If the set-logged chime also plays, the rest-start chime follows it so the two stay distinct.
function startCue(){const st=db().settings;if('startDing' in st){delete st.startDing;Store.save()}if(st.startBuzz)tap();if(chimeOn('start'))playChime('start')}
function runTimer(end,totalMs,j){const sid=db().active&&db().active.id;if(timer)clearInterval(timer.h);
  const known=totalMs||(db().active&&db().active.restTotal)||Math.max(1000,end-Date.now());
  const knownEx=Number.isFinite(+j)?+j:(timer&&Number.isFinite(+timer.ex)?+timer.ex:(db().active&&Number.isFinite(+db().active.restEx)?+db().active.restEx:null));
  timer={end,sid,total:known,ex:knownEx};timer.h=setInterval(renderTimer,250);saveRest();renderTimer()}
function stopTimer(){const sid=timer&&timer.sid;if(timer)clearInterval(timer.h);timer=null;const a=db().active;if(!sid||(a&&a.id===sid))saveRest();else if(typeof RestAlert!=='undefined')RestAlert.sync();renderTimer()}
// The rest end time and the full rest length live on the active workout, so a reload still drains the border from the right place.
function saveRest(){if(typeof RestAlert!=='undefined')RestAlert.sync();const a=db().active;if(!a)return;if(timer&&timer.sid&&timer.sid!==a.id)return;const v=timer?timer.end:null,tot=timer?timer.total:null,ex=timer&&timer.ex!=null?timer.ex:null;
  if((a.restEnd||null)!==v||(a.restTotal||null)!==tot||(a.restEx??null)!==ex){a.restEnd=v;a.restTotal=tot;a.restEx=ex;Store.save(true)}}
function resumeRest(){
  const a=db().active;
  if(!restOn()||!a){if(timer)stopTimer();else paintFrame();return}
  if(timer&&timer.sid&&timer.sid!==a.id)stopTimer();
  const re=a.restEnd||0;
  if(timer&&timer.sid===a.id){renderTimer();return} // a live countdown alarms itself; don't clear it from a redraw
  if(!(re>Date.now())){if(a.restEnd){a.restEnd=null;a.restTotal=null;a.restEx=null;Store.save(true)}paintFrame();return}
  runTimer(re,a.restTotal||(re-Date.now()),a.restEx)}
function paintFrame(){let f=$('#appframe');
  if(!f){f=document.createElement('div');f.id='appframe';f.setAttribute('aria-hidden','true');document.body.appendChild(f)}
  if(!timer){f.style.setProperty('--rest-pct','0');document.documentElement.style.setProperty('--rest-pct','0');f.classList.remove('live');document.body.classList.remove('resting');document.documentElement.style.removeProperty('--rest-panel');return}
  const left=Math.max(0,timer.end-Date.now()),pct=timer.total>0?Math.max(0,Math.min(100,left/timer.total*100)):0;
  f.classList.add('live');f.style.setProperty('--rest-pct',pct.toFixed(2));document.documentElement.style.setProperty('--rest-pct',pct.toFixed(2));document.body.classList.add('resting');
  const el=$('#timer'),nav=$('nav#tabs');
  if(nav)document.documentElement.style.setProperty('--nav',Math.max(0,innerHeight-nav.getBoundingClientRect().top)+'px');
  if(el)document.documentElement.style.setProperty('--rest-panel',(el.getBoundingClientRect().height+8)+'px')}
function renderTimer(){
  if(timer&&timer.sid&&db().active&&timer.sid!==db().active.id){stopTimer();return}
  if(timer&&timer.end<=Date.now()){restDone();return} // fires even off the workout screen or right after the screen turns back on
  if(!timer){const gone=$('#timer');if(gone)gone.remove();paintFrame();return}
  const left=Math.max(0,Math.ceil((timer.end-Date.now())/1000));
  let el=$('#timer');
  if(!el){el=document.createElement('div');el.id='timer';el.className='timer';el.setAttribute('role','timer');document.body.appendChild(el)}
  if(el.dataset.ui!=='panel'||el.dataset.lang!==I18N.lang()){el.dataset.ui='panel';el.dataset.lang=I18N.lang();
    el.innerHTML=`<span class="tlab">${t('timer.lab')}</span><b id="tl"></b><span class="row"><button class="btn sm" data-act="t15" aria-label="+${t('unit.sec',{n:15})}">+${t('unit.sec',{n:15})}</button><button class="btn sm" data-act="tskip">${t('timer.skip')}</button></span><div class="drain" aria-hidden="true"><i></i></div>`}
  const tl=el.querySelector('#tl');if(tl)tl.textContent=restClock(left);
  const fill=el.querySelector('.drain i');if(fill)fill.style.width=Math.max(0,Math.min(100,timer.total>0?(left*1000/timer.total*100):0)).toFixed(2)+'%';
  el.setAttribute('aria-label',t('timer.remain',{t:restClock(left)}));
  paintFrame();
  if(left<=0)restDone()}
function linkLine(){if(typeof Live==='undefined')return '';const on=!!(Live.wear||Live.bt);return `<div class="mut" id="linkLine">${on?t('link.connected'):t('link.offline')}</div>`}
function pairErr(x){if(!x||x.offline||x.code==='network')return t('pair.needNet');
  const c=String(x.code||'');
  if(x.status===401||c==='unauthorized')return t('pair.signIn');
  if(c==='expired'||c==='code_expired'||x.status===410)return t('pair.expired');
  if(c==='bad_code'||c==='not_found'||c==='unknown_code'||x.status===404||x.status===400)return t('pair.bad');
  if(x.status===429)return t('sy.429');
  return t('pair.failPlain')}
function rememberExperience(){const x=ai&&ai.a&&ai.a.experience;if(x==='beginner'||x==='intermediate'||x==='advanced'){db().settings.experience=x;Store.save()}}
const REST_MAX_MIN=10,REST_MAX_SEC=600;
function parseRestTime(minRaw,secRaw){
  const min=minRaw===''||minRaw==null?0:Number(minRaw),sec=secRaw===''||secRaw==null?0:Number(secRaw);
  if(!Number.isFinite(min)||!Number.isFinite(sec)||min<0||sec<0)return{ok:false,sec:0};
  const m=Math.min(REST_MAX_MIN,Math.max(0,Math.trunc(min))),s=Math.min(59,Math.max(0,Math.trunc(sec)));
  return{ok:true,sec:Math.min(REST_MAX_SEC,m*60+s)}}
function restClock(s){s=Math.max(0,Math.round(+s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
// Rest is stored on the live session exercise and on the matching plan exercise (id, or the plan name).
// An alternate of that slot shares the same rest; there is no per-variant override.
function saveExerciseRest(session,ex,sec){sec=Math.max(0,Math.min(REST_MAX_SEC,Math.round(+sec||0)));ex.rest=sec;delete ex.restAuto;
  const plan=session&&Store.plan(session.planId),day=plan&&plan.days[session.dayIndex];
  const pe=day&&day.exercises.find(x=>(ex.id&&x.id===ex.id)||String(x.name||'').toLowerCase()===String(ex.name||'').toLowerCase());
  if(pe){pe.rest=sec;delete pe.restAuto;Store.upsertPlan(plan)}
  Store.save();
  const j=session&&session.exercises?session.exercises.indexOf(ex):-1;
  if(timer&&session&&timer.sid===session.id&&j>=0&&timer.ex===j)resyncRunningRest(sec)}
function resyncRunningRest(sec){if(!timer)return;const total=Math.max(0,Math.round(+sec||0))*1000;
  const elapsed=Math.max(0,(+timer.total||0)-Math.max(0,timer.end-Date.now())),left=total-elapsed;
  if(left<=0){restDone();return}timer.total=Math.max(1000,total);timer.end=Date.now()+left;saveRest();renderTimer()}

/* ---------- events ---------- */
const errMsg=x=>x&&x.message||String(x);
let authFrom='';
/* ---------- terms & health disclaimer (v25) ---------- */
const TERMS_KEY='simplelift_terms';
function legalAcc(){try{const a=JSON.parse(localStorage.getItem(TERMS_KEY)||'null');return a&&a.v?a:null}catch(e){return null}}
const legalOK=()=>{const a=legalAcc();return!!a&&a.v===LEGAL.v};
function legalAccText(){const a=legalAcc();if(!a)return '—';let d=a.at;try{d=new Intl.DateTimeFormat(I18N.locale(),{dateStyle:'medium'}).format(new Date(a.at))}catch(e){}return t('lg.acceptedOn',{v:esc(a.v),d:esc(d)})}
function legalLinks(cur){return `<div class="doclinks">${['terms','health','privacy'].filter(k=>k!==cur).map(k=>`<button type="button" class="doclink" data-act="legalDoc" data-doc="${k}"><span>${t('lg.'+k)}</span><span class="chev" aria-hidden="true">›</span></button>`).join('')}</div>`}
// v45: first-run welcome (Theme B, picked from mockup option B). Same gate as before: the box must be ticked before Accept,
// the three documents open from "Review terms and privacy", and Decline explains why the app can't continue.
const WELCOME_ICO={log:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 1.8"/>',plan:'<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 2.5h6V6H9zM8 11h8M8 15h5"/>',watch:'<rect x="7" y="3.5" width="10" height="17" rx="3"/><path d="M12 9v3.2l2 1.2"/>'};
function legalNotice(){const prev=legalAcc(),open=gate.open||!!prev;
  const ico=k=>`<span class="fico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${WELCOME_ICO[k]}</svg></span>`;
  return `<section class="welcome" id="legalGate">
    <div class="hero"><div class="langpill" id="langPill">${t('lg.langPill',{name:esc(I18N.name(I18N.lang()))})}</div>
    <img class="logo" src="icon.svg" width="80" height="80" alt="">
    <h2 id="gateTitle">${t('lg.hl').split('\n').map(esc).join('<br>')}</h2><p class="sub">${t('lg.sub')}</p></div>
    <div class="mid" aria-hidden="true"></div>
    <div class="glass"><ul class="features">${[['log','lg.f1'],['plan','lg.f2'],['watch','lg.f3']].map(([k,s])=>`<li>${ico(k)}<b>${t(s)}</b></li>`).join('')}</ul>
    ${prev?`<div class="note warn">${t('lg.changed')}</div>`:''}
    <details class="legalbox" id="legalBox"${open?' open':''}><summary><span>${t('lg.review')}</span><span class="chev" aria-hidden="true">›</span></summary>
    <p class="intro">${t('lg.intro')}</p>${legalLinks()}${I18N.lang()!=='en'?`<p class="ennote">${t('lg.enNote')}</p>`:''}</details>
    <label class="gate-chk"><input type="checkbox" id="gateChk"${gate.chk?' checked':''}> <span>${t('lg.agree')}</span></label>
    <div class="gate-msg" id="gateMsg" role="alert">${gate.msg?esc(gate.msg):''}</div></div>
    <div class="acts"><button class="btn acc full btn-go" data-act="gateYes">${t('lg.accept')}</button>
    <button class="btn-no" data-act="gateNo">${t('lg.decline')}</button></div></section>`}
// v43: the Today tile row (Plans, History, Pair a watch, Settings) is gone: it repeated the bottom tabs.
// Pair a watch stays in Settings > Watch and in the workout's ⋯ menu.
let gate={doc:null,msg:'',chk:false,open:false};
function renderGate(){const g=$('#gate');if(g)g.remove();document.body.classList.remove('gated')}
/* Watch settings live on the account. Saving PUTs them; the watch reads them on its next sync. */
const WS_KEYS=['chime','vibration','autoDetectSets','showHr','repDetect','saveActivity'];
let watchSet=null,watchSetSeq=0;
function watchSettingsFrom(raw){
  const d={chime:true,vibration:true,autoDetectSets:false,showHr:true,repDetect:true,saveActivity:true,restAlert:0,rev:0};
  const s=raw&&typeof raw==='object'?raw:{};
  const out={};
  WS_KEYS.forEach(k=>{out[k]=typeof s[k]==='boolean'?s[k]:d[k]});
  out.restAlert=s.restAlert===0||s.restAlert===1||s.restAlert===2?s.restAlert:0;
  out.rev=Number.isFinite(+s.rev)?Math.trunc(+s.rev):0;
  return out;
}
function watchSettingsBody(s){const o={restAlert:s.restAlert};WS_KEYS.forEach(k=>{o[k]=!!s[k]});return o}
function watchSettingsSame(a,b){return !!a&&!!b&&WS_KEYS.every(k=>!!a[k]===!!b[k])&&a.restAlert===b.restAlert}
function ensureWatchSettings(){
  if(watchSet)return;
  const seq=++watchSetSeq;
  watchSet={state:'load',settings:null,err:''};
  Sync.getWatchSettings().then(j=>{
    if(seq!==watchSetSeq)return;
    watchSet={state:'ready',settings:watchSettingsFrom(j&&j.watchSettings),err:''};
    if(route.v==='watchSettings')render();
  }).catch(e=>{
    if(seq!==watchSetSeq)return;
    watchSet={state:'err',settings:null,err:(e&&e.message)||t('ws.loadFail')};
    if(route.v==='watchSettings')render();
  });
}
function watchSettingsForm(){
  const s=watchSet.settings,busy=watchSet.state==='save',dis=busy?' disabled':'';
  const row=(key,title,hint)=>`<div class="between rtrow" id="ws-${key}"><div><b>${title}</b>${hint?`<div class="mut">${hint}</div>`:''}</div><button type="button" class="chip ${s[key]?'on':''}" data-act="wsToggle" data-k="${key}" aria-pressed="${!!s[key]}" aria-label="${esc(title)}: ${s[key]?t('on'):t('off')}"${dis}>${s[key]?t('on'):t('off')}</button></div>`;
  const alert=s.restAlert===1||s.restAlert===2?s.restAlert:0;
  const seg=[0,1,2].map(n=>`<button type="button" role="radio" data-act="wsAlert" data-v="${n}" aria-checked="${alert===n}" aria-pressed="${alert===n}"${dis}>${t('ws.alert'+n)}</button>`).join('');
  const when=s.rev?`<div class="mut" id="wsRev">${t('ws.updated',{d:esc(new Date(s.rev).toLocaleString(I18N.locale()))})}</div>`:`<div class="mut" id="wsWait">${t('ws.waiting')}</div>`;
  return `<div class="card" id="wsCard"><h3>${t('title.watchSettings')}</h3><div class="mut" id="wsHint">${t('ws.hint')}</div>${when}`+
    row('chime',t('ws.chime'),t('ws.chimeHint'))+row('vibration',t('ws.vibration'),'')+
    row('autoDetectSets',t('ws.auto'),t('ws.autoHint'))+row('showHr',t('ws.hr'),'')+
    row('repDetect',t('ws.reps'),t('ws.repsHint'))+row('saveActivity',t('ws.save'),'')+
    `</div><div class="card" id="wsAlert"><h3 id="wsAlertT">${t('ws.alert')}</h3><div class="seg modes" role="radiogroup" aria-labelledby="wsAlertT">${seg}</div></div>`;
}
async function pushWatchSettings(next){
  const prev=watchSet&&watchSet.settings;
  const seq=++watchSetSeq;
  watchSet={state:'save',settings:next,err:''};
  if(route.v==='watchSettings')render();
  try{
    const j=await Sync.putWatchSettings(watchSettingsBody(next));
    if(seq!==watchSetSeq)return;
    const got=watchSettingsFrom(j&&j.watchSettings);
    watchSet={state:'ready',settings:got,err:''};
    toast(watchSettingsSame(got,next)?t('ws.saved'):t('ws.newer'));
    if(typeof Live!=='undefined'&&Live.keepSettings){Live.keepSettings(Object.assign({t:'settings',src:'p'},got));if(Live.pushSettings)Live.pushSettings()}
  }catch(e){
    if(seq!==watchSetSeq)return;
    watchSet={state:'ready',settings:prev,err:''};
    toast((e&&e.message)||t('ws.fail'),'err');
  }
  if(route.v==='watchSettings')render();
}
