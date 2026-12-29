// Plans, suggestions, backgrounds, and starting or finishing a workout.
'use strict';
const BGS={
 aurora:'radial-gradient(ellipse at 20% 10%,#1f7a4d 0,transparent 55%),radial-gradient(ellipse at 80% 30%,#1e3a8a 0,transparent 50%),linear-gradient(160deg,#0b1020,#05070c)',
 sunset:'linear-gradient(170deg,#3b0d2e 0%,#7c2d12 45%,#f59e0b 100%)',
 ocean:'radial-gradient(circle at 70% 20%,#0ea5e9 0,transparent 45%),linear-gradient(180deg,#082f49,#020617)',
 steel:'repeating-linear-gradient(135deg,#1c2028 0 14px,#171a21 14px 28px)',
 forest:'radial-gradient(circle at 30% 80%,#166534 0,transparent 50%),linear-gradient(200deg,#052e16,#0a0f0a)',
 ember:'radial-gradient(circle at 50% 110%,#dc2626 0,transparent 55%),radial-gradient(circle at 10% 0,#7c2d12 0,transparent 40%),#0c0a09',
 grape:'linear-gradient(135deg,#2e1065,#701a75 55%,#0f0a1a)',
 grid:'linear-gradient(#ffffff0d 1px,transparent 1px) 0 0/32px 32px,linear-gradient(90deg,#ffffff0d 1px,transparent 1px) 0 0/32px 32px,linear-gradient(180deg,#111827,#030712)'};
const BG_KEY='simplelift_bg_img';
const THEME_VER=46;
// v46: default background is named Blue (darker Theme B). Legacy kind "none" was that same blue
// gradient, so one-time migrate it to kind "blue". After themeVer is set, kind "none" means black.
function migrateBg(){const s=db().settings;if((s.themeVer||0)>=THEME_VER)return;
  const b=s.bg;if(!b||!b.kind||b.kind==='none')s.bg=Object.assign({dim:.45},b||{},{kind:'blue'});
  s.themeVer=THEME_VER;Store.save()}
function bgSettings(){migrateBg();return db().settings.bg||{kind:'blue',dim:.45}}
function applyBg(){const b=bgSettings();let el=$('#bg');if(!el){el=document.createElement('div');el.id='bg';document.body.prepend(el)}
  let css='';if(b.kind==='preset'&&BGS[b.id])css=BGS[b.id];else if(b.kind==='custom'){const u=localStorage.getItem(BG_KEY);if(u)css=`center/cover no-repeat url("${u}")`}
  el.style.background=css;el.style.setProperty('--dim',css?b.dim:0);document.body.classList.toggle('hasbg',!!css);
  document.body.classList.toggle('theme-black',!css&&b.kind==='none')}
function setBg(o){db().settings.bg=Object.assign(bgSettings(),o);Store.save();applyBg()}
function loadBgFile(file){return new Promise((res,rej)=>{if(!file||!/^image\//.test(file.type))return rej(new Error(t('err.notPic')));
  if(file.size>25e6)return rej(new Error(t('err.picBig')));
  const img=new Image();img.onload=()=>{const sc=Math.min(1,1080/img.width);const c=document.createElement('canvas');c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);let q=.8,u=c.toDataURL('image/jpeg',q);while(u.length>1.4e6&&q>.35){q-=.15;u=c.toDataURL('image/jpeg',q)}
    URL.revokeObjectURL(img.src);if(u.length>1.8e6)return rej(new Error(t('err.picStillBig')));res(u)};
  img.onerror=()=>rej(new Error(t('err.picRead')));img.src=URL.createObjectURL(file)})}
const COLORS=['#4ade80','#60a5fa','#f472b6','#facc15','#fb923c','#a78bfa','#2dd4bf','#f87171'];
// Wizard steps. Questions, hints, option labels and descriptions are translation keys: q.KEY, qh.KEY (or qh.HINT), o.KEY.VALUE, od.KEY.VALUE.
// opts: [value, hasDescription]. v48: 10 questions + review. opt = optional step (header says Optional, Next skips it),
// custom = the step has its own controls (days + weekdays/rotate). v50: no step auto-advances; only Next does.
// chips = title-chip options (multi-pick equipment).
const AI_STEPS=[
 {key:'goal',opts:[['muscle',1],['strength',1],['general',1],['fatloss',1]]},
 {key:'experience',opts:[['beginner',1],['intermediate',1],['advanced',1]]},
 {key:'split',chips:1,hint:1,opts:[['full'],['upper'],['ppl'],['bro',1],['arnold',1],['auto',1]]},
 {key:'days',custom:1,grid:1,opts:[[2],[3],[4],[5],[6],[7]]},
 {key:'minutes',grid:1,opts:[[20],[30],[45],[60],[75],[90],[105],[120]]},
 {key:'equipment',multi:1,chips:1,hint:1,opts:[['full'],['barbell'],['dumbbells'],['machines'],['bodyweight']]},
 // the four optional questions share one screen (extras)
 {key:'extras',opt:1,extras:[
  {key:'focus',multi:1,hint:1,opts:[['chest'],['back'],['shoulders'],['biceps'],['triceps'],['quads'],['glutes'],['core']]},
  {key:'injuries',text:1,hint:1,opts:[]},
  {key:'intensity',hint:1,opts:[['auto',1],['strength',1],['muscle',1],['endurance',1]]},
  {key:'alternates',hint:1,opts:[['yes',1],['no',1]]}]}
];
const aiEquip=a=>{const e=a&&a.equipment;return(Array.isArray(e)?e:e?[e]:[]).filter(x=>EQUIP_KEYS.includes(x))};
function optLabel(k,v){return k==='days'?t('n.day',{n:v}):k==='minutes'?(v===120?t('o.minutes.120'):t('unit.min',{n:v})):k==='equipment'?t('o.eq.'+v):t('o.'+k+'.'+v)}
function aiGoalLine(a){const g=['muscle','strength','general','fatloss'].includes(a.goal)?a.goal:'general',x=['beginner','intermediate','advanced'].includes(a.experience)?a.experience:'beginner';return[t('o.goal.'+g),t('o.experience.'+x)].join(' · ')}
function aiSummary(a){const eq=aiEquip(a).map(x=>t('o.eq.'+x)).join(', ')||t('o.eq.full');
  const w=parseInjuries(a.injuries).words,f=(a.focus||[]).filter(x=>x!=='none');
  return [t('sum.days',{n:+a.days||3}),t('unit.min',{n:+a.minutes||45}),eq,...(w.length?[t('sum.inj',{v:w.slice(0,2).map(x=>t('inj.'+x)).join(t('sum.injAnd'))})]:[]),...(f.length?[t('sum.focus',{v:f.slice(0,2).map(x=>t('sum.f.'+x)).join(' & ')})]:[])].join(', ')}
// v48 review: one row per answer (label, value); empty optional answers are left out
function aiRecap(a){const n=+a.days||3,rows=[],wd=Array.isArray(a.weekdays)?a.weekdays.slice().sort((x,y)=>x-y):[];
  rows.push([t('sum.split'),a.split?t(a.split==='auto'?'sum.splitAuto':'o.split.'+a.split):t('sum.splitAuto')]);
  rows.push([t('sum.sched'),t('sum.lift',{n})+' · '+(a.schedule==='rotate'?t('sum.rotating'):wd.length===n?wd.map(i=>I18N.weekday(i).slice(0,3)).join(', '):t('sum.spread'))]);
  rows.push([t('sum.session'),t('unit.min',{n:+a.minutes||45})]);
  rows.push([t('sum.equip'),aiEquip(a).map(x=>t('o.eq.'+x)).join(', ')||t('o.eq.full')]);
  const f=(a.focus||[]).filter(x=>x!=='none');if(f.length)rows.push([t('sum.focusL'),f.map(x=>t('o.focus.'+x)).join(', ')]);
  const w=parseInjuries(a.injuries).words;if(w.length)rows.push([t('sum.avoid'),w.map(x=>t('inj.'+x)).join(', ')]);
  if(a.intensity&&a.intensity!=='auto')rows.push([t('sum.style'),t('o.intensity.'+a.intensity)]);
  if(a.alternates==='yes'||a.alternates===true)rows.push([t('sum.alts'),t('sum.altsYes')]);
  return rows}
// v48: days step extras: fixed weekdays (Mon=0) or a rotation
function aiSchedCard(a){const n=+a.days||0,rot=a.schedule==='rotate',wd=Array.isArray(a.weekdays)?a.weekdays:[];
  return `<div class="card mixcard"><div class="mut" id="schQ">${t('wiz.sched')}</div>
  <div class="seg two" role="radiogroup" aria-labelledby="schQ"><button type="button" role="radio" data-act="aiSet" data-k="schedule" data-v="week" aria-checked="${!rot}" aria-pressed="${!rot}">${t('wiz.weekdays')}</button><button type="button" role="radio" data-act="aiSet" data-k="schedule" data-v="rotate" aria-checked="${rot}" aria-pressed="${rot}">${t('wiz.rotate')}</button></div>
  ${rot?`<div class="mut mixhint">${t('wiz.rotHint')}</div>`:`<div class="chips mt2" role="group" aria-labelledby="schQ">${[0,1,2,3,4,5,6].map(i=>`<button class="chip ${wd.includes(i)?'on':''}" data-act="aiSet" data-k="weekday" data-v="${i}" aria-pressed="${wd.includes(i)}">${esc(I18N.weekday(i).slice(0,3))}</button>`).join('')}</div>
  <div class="mut mixhint">${n?t('wiz.wdHint',{n}):t('wiz.wdFirst')}</div>`}</div>`}
function injHint(x){const r=parseInjuries(x);return x&&x.trim()?(r.words.length?t('wiz.injOk',{v:`<b class="acc-txt">${r.words.map(x=>esc(t('inj.'+x))).join(', ')}</b>`}):t('wiz.injNone')):''}
function dayColor(d){return d&&d.color||'#4ade80'}
const CHECK_MODES=['set','exercise','none'];
function normMode(m){return CHECK_MODES.includes(m)?m:'set'}
function checkMode(){return normMode(db().settings&&db().settings.checkMode)}
function sessionMode(){const a=db().active;return a&&CHECK_MODES.includes(a.checkMode)?a.checkMode:checkMode()}
function modePicker(){const m=route.v==='session'?sessionMode():checkMode();
  return `<div class="seg modes" id="modePicker" role="radiogroup" aria-label="${tA('cm.aria')}">${CHECK_MODES.map(k=>`<button type="button" role="radio" data-act="checkMode" data-v="${k}" aria-checked="${m===k}" aria-pressed="${m===k}">${t('cm.'+k)}</button>`).join('')}</div>`}
function setCheckMode(v){if(!CHECK_MODES.includes(v))return;db().settings.checkMode=v;
  const a=db().active,plan=Store.activePlan();
  const here=!!a; // the picker lives in Settings > Workout now; a workout in progress follows the new choice
  if(here)a.checkMode=v;Store.save();render();if(here&&typeof Live!=='undefined')Live.push()}
// v50: cardio is not part of a plan any more: every day (rest or workout) gets this button, which opens the cardio logger (stopwatch or typed time)
const cardioBtn=()=>'<button type="button" class="btn full add-cardio-btn" data-act="cardioOpen" aria-haspopup="dialog">+ '+t('cd.add')+'</button>';
// The current day is the workout in progress, or the day Today normally opens on.
function homeCurrentDay(plan){
  const a=db().active;
  if(a&&a.planId===plan.id&&plan.days[a.dayIndex])return a.dayIndex;
  let i=plan.schedule==='week'&&plan.days.length===7?(new Date().getDay()+6)%7:nextDayIndex(plan);
  return i<0?0:i;
}
function homeSelectedDay(plan){
  const sel=route.p.sel;
  return sel==null||!plan.days[sel]?homeCurrentDay(plan):+sel;
}
function homeDayTitle(){
  const plan=Store.activePlan();
  if(!plan||!plan.days.length)return t('tab.today');
  if(plan.days.length===1)return t('tab.today');
  const sel=homeSelectedDay(plan);
  return t(sel===homeCurrentDay(plan)?'home.todayOf':'home.workoutOf',{n:num(sel+1),total:num(plan.days.length)});
}
function todayHTML(plan){
  // v48: a weekday plan (schedule 'week', 7 days) opens on today's weekday; otherwise on the next training day
  let sel=route.p.sel;if(sel==null||!plan.days[sel])sel=homeCurrentDay(plan);
  const d=plan.days[sel],c=dayColor(d),nx=nextDayIndex(plan);
  const cur=db().active,live=!!(cur&&cur.planId===plan.id&&cur.dayIndex===sel);
  const liveDone=live?cur.exercises.reduce((s,e)=>s+e.sets.filter(x=>x.done).length,0):0;
  const liveTot=live?cur.exercises.reduce((s,e)=>s+e.sets.length,0):0;
  const tabs=`<div class="daytabs" role="tablist" aria-label="${tA('t.days',{name:plan.name})}">${plan.days.map((x,j)=>`<button class="daytab ${j===sel?'on':''}" role="tab" aria-selected="${j===sel}" style="--dc:${esc(dayColor(x))}" data-act="selDay" data-i="${j}">${esc(x.name)}${x.rest?' 💤':''}</button>`).join('')}</div>`;
  if(!d)return tabs;
  let body=`<div class="card daycard" style="--dc:${esc(c)}"><div class="between"><div class="grow"><div class="mut">${t('t.plan',{name:esc(plan.name)})}</div><h2 class="dayname">${esc(d.name)} ${sel===nx?`<span class="tag">${t('t.upNext')}</span>`:''}</h2></div>
    <span class="row" style="gap:4px">${typeof PlanShare!=='undefined'?PlanShare.btn(plan.id):''}<button class="btn sm" data-act="editDay" data-i="${sel}">✎ ${t('title.editDay')}</button></span></div>`;
  if(d.rest)body+=`<div class="center restbox"><div class="empty-ico" aria-hidden="true">💤</div><h3>${t('day.rest')}</h3><div class="mut">${t('t.restHint')}</div></div></div>`;
  else if(!d.exercises.length)body+=`<div class="mut pad">${t('t.noEx')}</div></div>`;
  else body+=`<div class="mut">${t('n.exercise',{n:d.exercises.length})} · ${t('n.set',{n:d.exercises.reduce((s,e)=>s+(+e.sets||0),0)})}</div>
    ${live?`<div class="mut">${t('home.inProgress',{day:esc(cur.dayName)})} · ${t('s.progress',{done:liveDone,tot:liveTot})}</div>`:''}
    <button class="btn acc full startbtn" data-act="start" data-i="${sel}">${live?t('home.resume'):t('t.start')}</button>
    <div class="exlist">${d.exercises.map(e=>`<div class="between lrow"><span>${esc(I18N.exName(e.name))}</span><span class="right">${e.sets}×${repTxt(e)}</span></div>`).join('')}</div>
    </div>`;
  return tabs+body+(typeof cdTodayHTML==='function'?cdTodayHTML():'');
}
function uniqueNames(list){const out=[];list.forEach(n=>{const s=String(n||'').trim();if(!s)return;if(!out.some(x=>x.toLowerCase()===s.toLowerCase()))out.push(s)});return out}
function planDayNames(){const names=[];(db().plans||[]).forEach(p=>(p.days||[]).forEach(d=>{if(!d.rest)names.push(d.name)}));return uniqueNames(names)}
function planExerciseNames(){const names=[];(db().plans||[]).forEach(p=>(p.days||[]).forEach(d=>(d.exercises||[]).forEach(e=>names.push(e.name))));return uniqueNames(names)}
// v52: Progress pickers put the active plan's workouts/exercises first, marked "Active in plan".
function activePlanDayNames(){const p=Store.activePlan();if(!p)return[];return uniqueNames((p.days||[]).filter(d=>!d.rest).map(d=>d.name))}
function activePlanExerciseNames(){const p=Store.activePlan();if(!p)return[];const names=[];(p.days||[]).forEach(d=>{if(!d.rest)(d.exercises||[]).forEach(e=>names.push(e.name))});return uniqueNames(names)}
function inActivePlan(n,active){const k=String(n||'').trim().toLowerCase();return active.some(a=>a.toLowerCase()===k)}
function activePlanFirst(all,active){if(!active.length)return all;const top=[];active.forEach(a=>{const hit=all.find(n=>n.toLowerCase()===a.toLowerCase());if(hit&&!top.includes(hit))top.push(hit)});return top.concat(all.filter(n=>!inActivePlan(n,active)))} // active items in plan order, the rest keep their order
function trackPrefs(){const s=db().settings&&db().settings.track;return{days:s&&Array.isArray(s.days)?s.days.slice():[],exercises:s&&Array.isArray(s.exercises)?s.exercises.slice():[]}}
function saveTrack(next){db().settings.track={days:next.days.slice(),exercises:next.exercises.slice()};Store.save()}
function exSeries(name){const key=String(name||'').toLowerCase(),rows=[];
  db().history.slice().sort((a,b)=>a.date-b.date).forEach(w=>(w.exercises||[]).forEach(e=>{
    if(String(e.name||'').toLowerCase()!==key)return;
    const sets=e.sets||[],top=sets.reduce((b,s)=>{const score=(+s.w||0)*(+s.r||0),bs=b?(+b.w||0)*(+b.r||0):-1;return score>bs?s:b},null);
    const hw=sets.reduce((b,s)=>(+s.w||0)>(+((b&&b.w))||0)?s:b,null); // v52: heaviest set of this session (weight PR)
    rows.push({date:w.date,started:w.started,day:w.dayName,w:+(top&&top.w)||0,r:+(top&&top.r)||0,sets:sets.length,units:w.units||U(),hw:hw&&+hw.w>0?+hw.w:0,hr:hw&&+hw.w>0?(+hw.r||0):0,notes:[...new Set(sets.map(setNote).filter(Boolean))],rpes:sets.map(rpeOf).filter(v=>v!=null)})}));
  let best=-1;return rows.map((r,i)=>{const score=r.w*r.r;let mark=i===0?'baseline':'';if(i>0&&score>best)mark='best';if(i===0||score>best)best=score;return Object.assign({},r,{mark})})}
// v52: weight PR = the heaviest logged set (> 0) across every session of the exercise, compared in the current units.
// Ties: the session where that weight was first reached (oldest) carries the badge; later repeats of the same weight do not.
const WPR_ICO='<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.3A6 6 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A6 6 0 0 1 7.3 12H7a4 4 0 0 1-4-4V5h3V3zm0 4H5v1a2 2 0 0 0 1 1.7V7zm12 0v2.7A2 2 0 0 0 19 8V7h-1zM8 21h8v1H8v-1z"/></svg>';
function weightPrIndex(rows){const u=U();let best=0,idx=-1;
  rows.forEach((r,i)=>{if(!(r.hw>0))return;const w=r2(convW(r.hw,r.units,u));if(w>best+1e-9){best=w;idx=i}});
  return idx} // rows are oldest first, so the first strict improvement is the earliest session at the max weight
function exerciseTrack(name){const rows=exSeries(name),pr=weightPrIndex(rows),cdDays=typeof cdByDay==='function'?cdByDay():null;
  const body=rows.length?rows.map((r,i)=>Object.assign({},r,{pr:i===pr})).reverse().map(r=>{const cd=cdDays?cdDayLine(r,cdDays):'';return `<div class="between lrow${r.pr?' wpr-row':''}${cd?' has-cardio':''}"><span><span class="mut">${fmtDate(r.date)}</span><br>${esc(r.day||'')}${r.notes&&r.notes.length?`<br><span class="mut hnote"><span aria-hidden="true">📝</span> ${esc(r.notes.join(' · '))}</span>`:''}</span><span class="wpr-side">${esc(num(fmtW(r.w)))} ${esc(r.units)} × ${esc(r.r)}${r.pr&&r2(convW(r.hw,r.units,U()))>r2(convW(r.w,r.units,U()))+1e-9?`<span class="wpr-set">${esc(t('pg.pr'))}: ${esc(num(fmtW(r.hw)))} ${esc(r.units)} × ${esc(r.hr)}</span>`:''}${r.rpes&&r.rpes.length?` <span class="rpe-hist">${esc(t('rpe.hist',{v:r.rpes.map(rpeTxt).join(' · ')}))}</span>`:''}${r.mark==='baseline'?` <span class="tag">${t('h.baseline')}</span>`:''}${r.pr?` <span class="wpr" role="img" aria-label="${tA('pg.pr')}">${WPR_ICO}<b>${esc(t('pg.pr'))}</b></span>`:''}</span>${cd}</div>`}).join(''):`<div class="mut mt2">${t('h.noneHint')}</div>`;
  return `<div class="card"><h3>${esc(I18N.exName(name))}</h3><div class="mut">${t('h.exCount',{n:rows.length})}</div>${body}</div>`}
function linkLabel(){const n=typeof netInfo==='function'?netInfo():{on:navigator.onLine!==false,kind:'unknown'};
  if(!n.on)return t('net.offlineTitle');if(n.kind==='wifi')return t('net.viaWifi');if(n.kind==='cell')return t('net.viaCell');return t('net.viaUnknown')}
function syncClass(){if(navigator.onLine===false)return 'bad';if(Sync.a.held==='wifi')return 'wait';if(Sync.a.err)return 'bad';if(Sync.busy)return 'wait';return 'ok'}
function accountCard(){if(typeof API_URL!=='string'||!API_URL)return '';const a=Sync.a;
  if(!a.token)return `<div class="card"><h3>${t('title.account')}</h3><div class="mut">${tw('acc.optional')}</div>
  <div class="row mt2"><button class="btn acc" data-act="account" data-mode="up">${t('acc.signUp')}</button><button class="btn" data-act="account" data-mode="in">${t('ac.signIn')}</button></div>
  <div class="mut mt3">${t('net.thisPhone',{v:esc(linkLabel())})}</div></div>`;
  if(a.verified===false)return `<div class="card"><h3>${t('title.account')}</h3><div class="acct-email">${esc(a.email||'')}</div><div class="mut">⚠ ${tw('acc.unverified')}</div>
  <div class="row wrap mt2"><button class="btn sm acc" data-act="account" data-mode="verify">${t('acc.enterCode')}</button><button class="btn sm" data-act="acOut">${t('ac.signOut')}</button><button class="btn sm bad" data-act="delAcct">${t('acc.del')}</button></div></div>`;
  const wifi=!!db().settings.syncWifiOnly;
  return `<div class="card" id="acctCard"><div class="acct-email">${esc(a.email||'')}</div>
  <button class="btn full mt2" data-act="syncNow">${t('acc.syncNow')}</button>
  <div class="between mt3"><div class="grow"><b>${t('acc.wifiOnly')}</b><div class="mut">${tw('acc.wifiOnlyHint')}</div></div><button class="chip ${wifi?'on':''}" data-act="wifiOnly" aria-pressed="${wifi}">${wifi?t('on'):t('off')}</button></div>
  <div class="sync-line ${syncClass()} mt2" id="syncStatus" role="status">${esc(Sync.status())}</div>
  <div class="mut" id="netThisPhone">${t('net.thisPhone',{v:esc(linkLabel())})}</div>
  <div class="mut mt2">${t('acc.syncHint')}</div>
  <div class="acct-actions"><button class="btn full" data-act="acOut">${t('ac.signOut')}</button>
  <button class="btn bad full" data-act="delAcct">${t('acc.del')}…</button></div></div>`}
function updateNet(){const bar=$('#netbar');if(!bar)return;
  // v52: the top offline / waiting-for-Wi-Fi / couldn't-sync banner is no longer shown, and the header connection
  // dot (#netdot) is removed. Offline state and failed background syncs stay silent; the status is still kept in
  // Sync.a and shown inline in Settings > Account, next to the Sync on Wi-Fi only toggle.
  bar.className='netbar';bar.hidden=true;bar.innerHTML=''}
// Gentle backup reminder: only without an account, only once workouts exist, at most every 14 days, dismissible.
const NAG_MS=14*864e5;
function backupNag(){const s=db().settings,h=db().history;if(Sync.a.token||!h.length)return'';
  const base=Math.max(s.backupAt||0,s.nagAt||0,Math.min(...h.map(x=>x.date||0)));if(Date.now()-base<NAG_MS)return'';
  return `<div class="card nag" role="status"><b>${t('nag.title')}</b><div class="mut mt1">${t('nag.hint')}</div>
  <div class="row mt2"><button class="btn sm acc" data-act="export">${t('nag.now')}</button><button class="btn sm" data-act="nagLater">${t('nag.later')}</button></div></div>`}
// Weights: no automatic filling. A set starts with the plan's own start weight if the user typed one, otherwise blank.
// Nothing is guessed for a new exercise and nothing is added when last time hit the top of the rep range.
// Last time's sets are only shown as history ("Last: 155×8, ...").
function exType(e){return e.type||(isLower(e.name)?'lower':'upper')}
function liftExperience(){const x=db().settings&&db().settings.experience;if(x==='beginner'||x==='intermediate'||x==='advanced')return x;
  const n=(db().history||[]).length;return n>=40?'advanced':n>=12?'intermediate':'beginner'}
function suggest(e){const l=Store.lastFor(e.name,e.oldId,!!e._exact),start=e.weight===''||e.weight==null?'':+e.weight;
  return{w:start,last:l&&l.sets.length?l:null,wAt:()=>start}}
const createOpts=()=>`<button class="big pc-entry pc-primary" data-act="planChat">💬 ${t('pc.title')}<small>${t('pc.hint')}</small></button>
  <button class="big" data-act="newPlan">✎ ${t('co.own')}<small>${t('co.ownHint')}</small></button>
  <button class="big pc-import-compact" data-act="paste">📷 ${t('co.copy')}<small>${t('co.copyHint')}</small></button>`;
const foot=(...b)=>{b=b.filter(Boolean);return `<div class="foot${b.length>1?' two':''}">${b.join('')}</div>`};
// v19: paid + verified + online -> the photo goes to Grok vision (/ai/parse-image) and opens straight in the plan preview.
// Any AI failure falls back silently to on-device OCR with a short note; Cancel stops the AI request and keeps you on this screen.
let picCtl=null;
// v22: several pictures at once (pages / screenshots of one plan). Picked pictures wait in a tray until "Read".
let picTray=[];
function trayHTML(){if(!picTray.length)return '';
  return `<div class="card tray"><div class="between"><b>${t('p.trayN',{n:picTray.length})}</b><span class="mut">${t('p.trayMax',{n:MAX_PICS})}</span></div>
  <div class="thumbs mt2">${picTray.map((p,i)=>`<div class="thumb"><img src="${p.url}" alt="${tA('p.picN',{n:i+1})}"><button class="icon-btn rm" data-act="rmPic" data-i="${i}" aria-label="${tA('p.rmPic',{n:i+1})}">×</button></div>`).join('')}</div>
  <div class="grid2 mt2">${picTray.length<MAX_PICS?`<button class="btn" data-act="pickPic">＋ ${t('p.addMore')}</button>`:'<span></span>'}<button class="btn acc" data-act="readPics">${t('p.readN',{n:picTray.length})}</button></div></div>`}
function refreshTray(){const el=$('#picTray');if(el)el.innerHTML=trayHTML()}
function addPics(files){const fs=[...files].filter(f=>f&&/^image\//.test(f.type));const room=MAX_PICS-picTray.length;
  if(fs.length>room)toast(t('p.tooMany',{n:MAX_PICS}));
  fs.slice(0,Math.max(0,room)).forEach(f=>picTray.push({file:f,url:URL.createObjectURL(f)}));refreshTray()}
function clearTray(){picTray.forEach(p=>URL.revokeObjectURL(p.url));picTray=[];refreshTray()}
async function runOCR(files){files=Array.isArray(files)?files:[files];const n=files.length;const box=$('#ocrBox');box.hidden=false;const set=(p,m)=>{$('#ocrBar').style.width=Math.round(p*100)+'%';$('#ocrPct').textContent=Math.round(p*100)+'%';$('#ocrMsg').textContent=m+'…'};
  let note='';
  if(aiPrecheck()===''){
    const ctl=picCtl=new AbortController();$('#ocrCancel').hidden=false;box.classList.add('ai-reading');if($('#ocrDots'))$('#ocrDots').hidden=false;$('#ocrSub').textContent=t('p.sending');
    $('#ocrBar').style.width='35%';$('#ocrBar').classList.add('pulse');$('#ocrPct').textContent='';$('#ocrMsg').textContent=t('p.readingAI');
    let r=null;try{const imgs=[];for(const f of files)imgs.push(await imageToJpeg(f));r=await parseImagePlan(imgs,ctl.signal)}catch(e){lastAI={ai:false,note:photoNote('')}}
    if(picCtl===ctl)picCtl=null;const b=$('#ocrBox');if(!b||route.v!=='paste')return;$('#ocrCancel').hidden=true;b.classList.remove('ai-reading');if($('#ocrDots'))$('#ocrDots').hidden=true;$('#ocrBar').classList.remove('pulse');
    if(r){openDraft(r.plan);draft._new=1;draft._ai=Object.assign({},lastAI,{photo:true});draft._issues=issuesOf(r);draft._flow='paste';go('editor');toast(t('p.readOK'));return}
    if(ctl.signal.aborted||(lastAI&&lastAI.cancelled)){b.hidden=true;toast(t('cancelled'));return}
    note=(lastAI&&lastAI.note)||photoNote('');$('#ocrSub').textContent=t('p.onPhone')}
  // free / fallback: read each picture on the phone and join the text in order
  try{const parts=[];for(let i=0;i<n;i++){const pre=n>1?t('p.picOf',{i:i+1,n})+' · ':'';
      try{parts.push(await imageToText(files[i],(p,m)=>set((i+p)/n,pre+m)))}catch(e){if(n===1)throw e;parts.push('')}}
    const txt=parts.filter(Boolean).join('\n\n');if(!txt)throw new Error(t('ocr.noText'));
    const ta=$('#pasteText');ta.value=(ta.value.trim()?ta.value.trim()+'\n\n':'')+txt;route.p.text=ta.value;saveFlow();$('#ocrMsg').textContent=t('p.ocrDone');$('#ocrPct').textContent='';
    if(note)$('#ocrSub').textContent='ⓘ '+note;ta.focus()}
  catch(e){box.hidden=true;info(t('p.ocrFail'),String(e&&e.message||e))}}
const issuesOf=r=>({unparsed:r.unparsed,skipped:r.skipped,days:r.plan.days.filter(d=>!d.rest).length,count:r.plan.days.reduce((s,d)=>s+d.exercises.length,0)});
/* ---------- data helpers ---------- */
const vol=w=>w.exercises.reduce((s,e)=>s+e.sets.reduce((a,x)=>a+(+x.w||0)*(+x.r||0),0),0);
const sets=w=>w.exercises.reduce((s,e)=>s+e.sets.length,0);
// Fill missing rests from the library; refresh ones that were auto-filled (restAuto) in case the name changed. User-entered rests are untouched.
function autoRests(p){p.days.forEach(d=>d.exercises.forEach(e=>{if(e.restAuto)e.rest='';fillRest(e)}))}
const newEx=()=>({id:Store.uid(),name:'',sets:3,repMin:8,repMax:12,weight:'',rest:'',restAuto:true,note:''}); // rest filled from the library when a name is chosen
const clone=o=>JSON.parse(JSON.stringify(o));
function blankPlan(){return{id:Store.uid(),name:t('ed.namePh'),created:Date.now(),next:0,days:[{id:Store.uid(),name:t('dayN',{n:1}),rest:false,exercises:[newEx()]}]}}
// ===== v48 builder: split templates, weekdays / rotate, rep style, alternates =====
// An alternate is stored the same way AI plans write it: the exercise name "Primary or Alternate" (alts.js shows the chips).
const exPrimary=n=>String(n||'').split(/\s+or\s+/i)[0];
const exAltPart=n=>String(n||'').split(/\s+or\s+/i).slice(1).join(' or ');
const exJoin=(a,b)=>{a=String(a||'').trim();b=String(b||'').trim();return b?(a?a+' or '+b:' or '+b):a};
const TPL_SPLITS=['full','upper','ppl','bro','arnold'],REP_STYLES={strength:[4,6],muscle:[8,12],endurance:[12,20]};
const tplOf=p=>Object.assign({split:'ppl',days:3,schedule:p.schedule==='rotate'?'rotate':'week'},p._tpl||{});
function tplCard(p){const T=tplOf(p),open=p._new&&!p._flow&&!p._tplDone;
  const c=(act,k,v,label,on)=>`<button type="button" class="chip ${on?'on':''}" data-act="${act}" data-k="${k}" data-v="${v}" aria-pressed="${!!on}">${esc(label)}</button>`;
  return `<details class="card tpl" id="tplCard"${open||p._tplOpen?' open':''}><summary><b>${t('tpl.title')}</b> <span class="mut">· ${t('optionalLc')}</span></summary><div class="mut mt2">${t('tpl.hint')}</div>
  <div class="mixrow"><div class="mut">${t('sum.split')}</div><div class="chips">${TPL_SPLITS.map(v=>c('tplSet','split',v,t('o.split.'+v),T.split===v)).join('')}</div></div>
  <div class="mixrow"><div class="mut">${t('tpl.days')}</div><div class="chips">${[2,3,4,5,6,7].map(v=>c('tplSet','days',v,String(v),T.days===v)).join('')}</div></div>
  <div class="mixrow"><div class="mut">${t('wiz.sched')}</div><div class="chips">${c('tplSet','schedule','week',t('wiz.weekdays'),T.schedule==='week')}${c('tplSet','schedule','rotate',t('wiz.rotate'),T.schedule==='rotate')}</div></div>
  <button type="button" class="btn acc full mt3" data-act="tplFill">${t('tpl.fill')}</button>
  <div class="mixrow mt3"><div class="mut">${t('tpl.reps')}</div><div class="chips">${Object.keys(REP_STYLES).map(v=>c('repAll','style',v,t('tpl.rep.'+v),T.style===v)).join('')}</div></div></details>`}
// The editor no longer asks weekdays vs rotate: a 7-day plan follows Mon-Sun weekdays, any other length rotates.
const autoSchedule=p=>p.days.length===7?'week':'rotate';
// before saving: an old cardio day becomes a rest day (v50), and an alternate typed without a main exercise becomes the exercise
function tidyDays(p){p.days.forEach(d=>{if(d.cardio){d.rest=true;d.exercises=[]}delete d.cardio;delete d.cardioType;delete d.cardioMin;
  d.exercises.forEach(e=>{if(!exPrimary(e.name).trim()&&exAltPart(e.name).trim())e.name=exAltPart(e.name).trim()})})}
const swap=(a,i,j)=>{if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]]};

async function startWorkout(i){
  const plan=Store.activePlan(),d=plan.days[i],cur=db().active;
  // v27: never silently replace a workout in progress
  if(cur){if(cur.planId===plan.id&&cur.dayIndex===i){if(route.v==='session'){render();scrollToFocus()}else go('session');return}
    if(!await ask(t('s.discardQ'),t('s.discardMsg'),t('s.discard'),'bad',t('fin.keep'))){if(route.v==='session')return;go('session');return}}
  const ex=d.exercises.filter(e=>e.name.trim()).map(e=>{
    const g=suggest(e),last=g.last,lower=exType(e)==='lower';
    // v29: reps always start at the plan's target; what was done last time stays visible in the 'Last' line. Weights still recall per set.
    const w=g.w===''||g.w==null?'':g.w,r=+e.repMin||8;
    const wN=n=>g.wAt?(g.wAt(n)||''):w,rN=()=>r;
    const lastTxt=last?last.sets.map(s=>`${fmtW(s.w)||0}×${s.r}`).join(', '):'';
    return{id:e.id,oldId:e.oldId,type:e.type,name:e.name,lower,repMin:+e.repMin,repMax:+e.repMax,rest:restOf(e),note:e.note,last:lastTxt,sets:[...Array(Math.max(1,+e.sets||1))].map((_,n)=>({w:wN(n),sw:wN(n),r:rN(n),done:false,ws:'s'}))}});
  if(!ex.length){toast(t('t.addFirst'));return}
  stopTimer(); // an old interval must not keep alarming over a new workout
  // Reps and weights below live on the session only. The plan's repMin/repMax/weight stay the saved defaults.
  clearSessionMarker();
  db().active={id:Store.uid(),planId:plan.id,planName:plan.name,dayIndex:i,dayName:d.name,started:Date.now(),focus:0,checkMode:checkMode(),rev:0,order:ex.map((_,n)=>n),exercises:ex};if(typeof altAutoPick==='function')altAutoPick(db().active);Store.save();go('session');
  if(typeof Live!=='undefined')Live.push();
}
// Finish, discard and sign-out all go through here so a later sync cannot revive the session.
function endSession(){markSessionCleared();stopTimer();if(db().active){db().active=null;Store.save()}
  if(typeof Sync!=='undefined'&&Sync.on())Sync.now()} // push active:cleared + history immediately so a second device cannot revive this session
// Switching to another plan discards an unfinished workout only after the user confirms.
let planSwitchDialog=null;
function needsPlanSwitchConfirm(nextPlanId){const a=db().active;return !!a&&a.planId!==nextPlanId}
async function confirmSwitchPlan(nextPlanId){
  if(!needsPlanSwitchConfirm(nextPlanId))return true;
  if(planSwitchDialog&&planSwitchDialog.isConnected)return false;
  const a=db().active,id=a.id,owner=db();
  const answer=ask(t('plans.switchQ'),t('plans.switchMsg',{day:a.dayName||a.planName||''}),t('plans.switchDiscard'),'bad',t('plans.switchKeep'));
  const dialog=document.querySelector('.sheet-bg');planSwitchDialog=dialog;
  try{
    if(!await answer)return false;
    // Do not discard a different workout that arrived through sync while the dialog was open.
    if(db()!==owner||(db().active&&db().active.id!==id))return false;
    if(typeof Live!=='undefined')Live.drop();
    endSession();
    return true;
  }finally{if(planSwitchDialog===dialog)planSwitchDialog=null}
}
// Keep switches that need no warning synchronous.
function withPlanSwitchConfirm(nextPlanId,proceed,cancelled=false){
  if(!needsPlanSwitchConfirm(nextPlanId))return proceed(false);
  return confirmSwitchPlan(nextPlanId).then(ok=>ok?proceed(true):cancelled);
}
// Mark every unticked set done. A blank weight takes the previous set's weight if that one was filled in; otherwise it stays blank (saved as 0). Blank reps take the rep target.
function fillRemaining(a){const pl=Store.plan(a.planId),day=pl&&pl.days[a.dayIndex];
  a.exercises.forEach(le=>{const pe=day&&day.exercises.find(e=>e.name===le.name);
    le.sets.forEach((st,k)=>{if(st.done)return;
      if(st.w===''||st.w==null){const prev=k>0?le.sets[k-1].w:'';st.w=prev!==''&&prev!=null?prev:'';st.ws=st.ws||'s'}
      if(st.r===''||st.r==null)st.r=pe?(+pe.repMin||8):8;
      st.done=true})});Store.save()}
async function finishFlow(){const a=db().active;if(!a)return;
  if(sessionMode()==='none'){fillRemaining(a);finishWorkout();return}
  const left=a.exercises.reduce((n,e)=>n+e.sets.filter(x=>!x.done).length,0),done=a.exercises.reduce((n,e)=>n+e.sets.filter(x=>x.done).length,0);
  if(!left)return finishWorkout();
  const acts=[{v:'fill',label:t('fin.fill',{n:left}),cls:'acc'}];
  acts.push(done?{v:'ticked',label:t('fin.ticked',{n:done})}:{v:'close',label:t('fin.close'),cls:'bad'});
  acts.push({v:null,label:t('fin.keep')});
  const v=await sheet({title:t('fin.title'),msg:t('fin.msg',{n:left}),actions:acts});
  if(v==='fill'){fillRemaining(a);finishWorkout()}else if(v==='ticked'||v==='close')finishWorkout()}
function finishWorkout(){
  const a=db().active;if(!a)return;
  if(typeof Live!=='undefined')Live.finish();
  const exs=a.exercises.map(e=>({name:e.alt||e.name,...(e.alt?{base:e.name}:{}),oldId:e.alt?undefined:e.oldId,type:e.type,lower:e.lower,sets:e.sets.filter(s=>s.done).map(s=>{const o={w:+s.w||0,r:+s.r||0},n=setNote(s);if(n)o.note=n;const rp=rpeOf(s);if(rp!=null)o.rpe=rp;return o})})).filter(e=>e.sets.length);
  if(exs.length)Store.addHistory({id:a.id,date:Date.now(),...(+a.started>0&&+a.started<=Date.now()?{started:+a.started}:{}),planId:a.planId,planName:a.planName,dayName:a.dayName,units:U(),minutes:Math.round((Date.now()-a.started)/6e4),exercises:exs});
  const p=Store.plan(a.planId);if(p){p.next=(a.dayIndex+1)%p.days.length;Store.upsertPlan(p)}
  endSession();stack=[];toast(exs.length?t('fin.saved'):t('fin.closed'));route={v:'history',p:{}};afterNav()}
async function wipeLocalAppData(){
  endSession();draft=null;
  try{if(typeof phWipeAll==='function')await phWipeAll()}catch(e){} // v52: clear the on-device progress photo cache (the account copy is removed by /auth/delete-account)
  try{Store.reset()}catch(e){}
  try{
    const keep=new Set();
    const drop=[];
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k&&k.startsWith('simplelift'))drop.push(k);
    }
    for(const k of drop)localStorage.removeItem(k);
  }catch(e){}
  try{
    if(window.indexedDB&&indexedDB.databases){
      const dbs=await indexedDB.databases();
      for(const d of dbs||[]){
        if(d&&d.name&&/simplelift|tesseract|^keyval-store$/i.test(d.name))indexedDB.deleteDatabase(d.name);
      }
    }
  }catch(e){}
  try{
    if(window.caches){
      for(const k of await caches.keys()){
        if(/ocr|tesseract/i.test(k))await caches.delete(k);
      }
    }
  }catch(e){}
  try{applyBg()}catch(e){}
  try{if(typeof applyFs==='function')applyFs()}catch(e){}
}
function localReset(){wipeLocalAppData()}

// v52: + Add exercise inside an active workout. The sheet reuses the Edit day exercise box (library suggestions + any custom name).
// "Save to plan" defaults to OFF every time the sheet opens; ON also appends the exercise to the saved plan day.
function sessPlanDay(a){
  if(!a||!a.planId)return null;
  const p=Store.plan(a.planId);if(!p||!Array.isArray(p.days))return null;
  let d=null;
  if(a.dayId)d=p.days.find(x=>x&&x.id===a.dayId)||null;
  if(!d&&a.dayIndex!=null&&p.days[a.dayIndex])d=p.days[a.dayIndex];
  if(!d&&a.dayName){const m=p.days.filter(x=>x&&x.name===a.dayName);if(m.length===1)d=m[0]}
  return d&&!d.rest&&Array.isArray(d.exercises)?{p,d}:null}
let sxSavePlan=false,sxPicked='';
function sxSaveRowHTML(){const on=sxSavePlan;
  return '<div class="between sx-save" id="sxSaveRow"><div class="grow"><b id="sxSaveL">'+esc(t('sx.savePlan'))+'</b><div class="mut">'+esc(t('sx.savePlanHint'))+'</div></div>'
    +'<button type="button" class="chip '+(on?'on':'')+'" data-act="sxSaveT" aria-pressed="'+on+'" aria-labelledby="sxSaveL">'+(on?t('on'):t('off'))+'</button></div>'}
function sxSheetHTML(canSave){
  return '<div class="ac sx-ac"><label for="sxName">'+esc(t('day.exercise'))+'</label><input id="sxName" name="sxName" type="text" autocomplete="off" enterkeyhint="done" placeholder="'+tA('day.exPh')+'"><div class="aclist" id="sxAc" hidden></div></div>'
    +(canSave?sxSaveRowHTML():'')}
function sxShowAC(q){const box=$('#sxAc');if(!box)return;q=String(q||'').trim().toLowerCase();
  if(!q){box.hidden=true;return}
  const words=q.split(/\s+/);
  const m=LIBRARY.filter(x=>{const loc=I18N.exName(x.name);const s=(x.name+' '+loc+' '+x.muscle+' '+x.equip).toLowerCase();return words.every(w=>s.includes(w))}).slice(0,8);
  if(!m.length||(m.length===1&&(m[0].name.toLowerCase()===q||I18N.exName(m[0].name).toLowerCase()===q))){box.hidden=true;return}
  box.innerHTML=m.map(x=>'<div data-sxpick="'+esc(x.name)+'">'+esc(I18N.exName(x.name))+' <small>· '+esc(x.muscle)+' · '+esc(x.equip)+'</small></div>').join('');box.hidden=false}
// Adds to the workout in progress; with savePlan, also to the matching saved plan day. Returns the new exercise index or -1.
function sessAddExercise(raw,savePlan){
  const a=db().active;if(!a)return -1;
  const typed=String(raw||'').trim();if(!typed)return -1;
  const key=String(I18N.exKey(typed)||typed).trim();
  const L=libFind(key)||libFind(typed);
  const name=L?L.name:key;
  const rest=restFor(name),id=Store.uid();
  const g=suggest({name}),last=g.last;
  const lastTxt=last?last.sets.map(s=>(fmtW(s.w)||0)+'×'+s.r).join(', '):'';
  a.exercises.push({id,type:exType({name}),name,lower:exType({name})==='lower',repMin:8,repMax:10,rest,note:'',last:lastTxt,
    sets:[0,1,2].map(()=>({w:'',sw:'',r:8,done:false,ws:'s'}))});
  if(Array.isArray(a.order)&&!a.order.includes(a.exercises.length-1))a.order.push(a.exercises.length-1);
  if(savePlan){const hit=sessPlanDay(a);
    if(hit){hit.d.exercises.push({id,name,sets:3,repMin:8,repMax:10,weight:'',rest,restAuto:true,note:''});hit.p.updatedAt=Date.now()}}
  Store.save();
  if(typeof Live!=='undefined')Live.push();
  return a.exercises.length-1}
function sxFocusNew(j){const card=document.querySelector('.ex-card[data-ex="'+j+'"]');if(!card)return;
  const hdr=Math.max(0,($('header')||{getBoundingClientRect:()=>({bottom:0})}).getBoundingClientRect().bottom); // 0 once a non-pinned header has scrolled away
  const reduce=matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollTo({top:Math.max(0,scrollY+card.getBoundingClientRect().top-hdr-8),behavior:reduce?'auto':'smooth'});
  card.classList.add('sx-new');setTimeout(()=>card.classList.remove('sx-new'),1600)}
async function sessAddExFlow(){
  const a=db().active;if(!a||route.v!=='session')return;
  sxSavePlan=false;sxPicked=''; // always starts OFF
  const canSave=!!sessPlanDay(a);
  const readName=o=>{const i=o.querySelector('#sxName');return i?i.value:''};
  const p=sheet({title:t('day.addEx').replace(/^\+\s*/,''),html:sxSheetHTML(canSave),actions:[
    {v:'add',label:t('alt.add'),cls:'acc',run:o=>readName(o).trim()?true:t('sx.needName')},
    {v:null,label:t('cancel')}]});
  const sh=document.querySelector('.sheet-bg .sheet');let name='';
  if(sh){sh.classList.add('sx-sheet');
    const inp=sh.querySelector('#sxName');
    inp.addEventListener('input',()=>sxShowAC(inp.value));
    sh.addEventListener('click',e=>{const pk=e.target.closest('[data-sxpick]');if(pk){inp.value=I18N.exName(pk.dataset.sxpick);sxPicked=pk.dataset.sxpick;const box=sh.querySelector('#sxAc');if(box)box.hidden=true;return}
      if(!e.target.closest('.ac')){const box=sh.querySelector('#sxAc');if(box)box.hidden=true}});
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const b=sh.querySelector('[data-sv="0"]');if(b)b.click()}});
  }
  const v=await p;
  if(v!=='add')return;
  name=String(sheetVals.sxName||'').trim();
  // a picked suggestion keeps its canonical library name even when the shown text is translated
  if(sxPicked&&I18N.exName(sxPicked)===name)name=sxPicked;
  const save=canSave&&sxSavePlan;
  const j=sessAddExercise(name,save);
  if(j<0)return;
  render();
  toast(save?t('sx.addedPlan',{name:I18N.exName(I18N.exKey(name)||name)}):t('sx.added',{name:I18N.exName(I18N.exKey(name)||name)}));
  setTimeout(()=>sxFocusNew(j),60)}
