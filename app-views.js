// Screen templates. Called from render(); helpers they use are loaded with the other app scripts.
'use strict';
/* ---------- views ---------- */
// Add a watch by appending {id, ready}. id matches watch.type.<id> and, when ready, pair.lead.<id>.
const WATCH_TYPES=[{id:'samsung',ready:true},{id:'garmin',ready:true},{id:'apple',ready:true}];
const watchType=id=>WATCH_TYPES.find(w=>w.id===id);
// v46: Settings is a short list of groups; each row opens a subpage (same cards as before, nothing added or removed).
const SET_SECS={
  customize:{title:'sec.customize',hint:'sec.customizeHint'},
  workout:{title:'sec.work',hint:'sec.workHint'},
  account:{title:'title.account',hint:'sec.accountHint'},
  ...(WATCH_ENABLED?{devices:{title:'sec.devices',hint:'sec.devicesHint'}}:{}),
  data:{title:'sec.dataSupport',hint:'sec.dataSupportHint'}
};
const VIEWS={
signin(){return SignIn.view()},
chooser(){return `<div class="mut">${t('chooser.intro')}</div>`+createOpts()},
home(){
  if(!legalOK())return legalNotice();
  const a=db().active,plan=Store.activePlan();let h=backupNag();
  if(a)h+=`<button class="big acc" data-act="resume">${t('home.resume')}<small>${t('home.inProgress',{day:esc(a.dayName)})}</small></button>`;
  if(plan)return h+(plan.pb&&typeof PB!=='undefined'?PB.startedCard(plan):'')+todayHTML(plan);
  if(db().plans.length)return h+`<div class="card empty"><h2>${t('home.pickPlan')}</h2><div class="mut">${t('home.pickPlanHint')}</div><button class="btn acc full" data-act="goPlans">${t('home.goPlans')}</button></div>`;
  return h+`<div class="card empty"><div class="empty-ico" aria-hidden="true">🏋️</div><h2>${t('home.noPlan')}</h2><div class="mut">${t('home.noPlanHint')}</div>
    <button class="btn acc full" data-act="chooser">${t('plans.new')}</button>
    ${typeof API_URL==='string'&&API_URL&&!Sync.a.token?`<div class="mut mt3">${t('home.haveAcct')}</div><div class="row mt2"><button class="btn" data-act="account" data-mode="in" data-from="home">${t('ac.signIn')}</button><button class="btn" data-act="account" data-mode="up" data-from="home">${t('ac.create')}</button></div>`:''}</div>`;
},
plans(){
  const ps=db().plans;
  return `<button class="btn acc full" data-act="chooser">${t('plans.new')}</button>`+(ps.length?ps.map(p=>{const tr=p.days.filter(d=>!d.rest).length,rs=p.days.length-tr;
    return `<div class="card"><div class="between"><div class="grow"><h3>${esc(p.name)}</h3><div class="mut">${t('n.trainingDay',{n:tr})}${rs?` · ${t('n.restDay',{n:rs})}`:''}</div></div>
    <span class="row" style="gap:6px">${p.id===db().activePlanId?`<span class="tag">${t('plans.active')}</span>`:`<button class="btn sm" data-act="activate" data-id="${p.id}">${t('plans.use')}</button>`}${PlanShare.btn(p.id)}</span></div>
    <div class="row mt3"><button class="btn grow" data-act="edit" data-id="${p.id}">${t('edit')}</button><button class="btn" data-act="dup" data-id="${p.id}">${t('copy')}</button><button class="btn bad" data-act="delPlan" data-id="${p.id}">${t('delete')}</button></div></div>`}).join('')
    :`<div class="card empty"><div class="empty-ico" aria-hidden="true">📋</div><h3>${t('plans.none')}</h3><div class="mut">${t('plans.noneHint')}</div></div>`);
},
editor(){
  const p=draft;
  const I=p._issues;const iss=I?`<div class="card issues ${I.unparsed.length?'warn':'good'}"><b>${t('ed.found',{ex:t('n.exercise',{n:I.count}),days:t('n.day',{n:I.days})})}</b> ${t('ed.checkBelow')}
    ${I.unparsed.length?`<div class="warn-txt mt2">${t('ed.unparsed',{n:I.unparsed.length})}</div><ul class="mut list">${I.unparsed.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><div class="mut">${t('ed.addYourself')}</div>`:''}
    ${I.skipped.length?`<div class="mut mt2">${t('ed.skipped',{n:I.skipped.length})}</div>`:''}</div>`:'';
  const CR=p._cr;const req=`<details class="card"${CR?' open':''}><summary><b>${t('cr.title')}</b> <span class="mut">· ${t('optionalLc')}</span></summary><div class="mut mt2">${t('cr.hint')}</div>
    <label for="crText">${t('cr.label')}</label><textarea id="crText" rows="3" placeholder="${tA('cr.ph')}"></textarea><button class="btn acc full" data-act="applyCR">${t('cr.apply')}</button>
    ${CR?`<div class="mt3">${CR.changes.length?`<b>${t('cr.changed')}</b><ul class="list">${CR.changes.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:`<b>${t('cr.nothing')}</b>`}
    ${CR.notUnderstood.length?`<div class="warn-txt">${t('cr.notDone')}</div><ul class="mut list">${CR.notUnderstood.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><div class="mut">${t('cr.try')}</div>`:''}</div>`:''}</details>`;
  const A=p._ai;const aiN=A&&(A.ai||A.note)?`<div class="mut ainote">${A.ai?`${AI_TAG} ${t('ai.madeWith')}${A.remaining!=null?` · ${t('ai.left',{n:A.remaining})}`:''} · ${AIReport.btn('editor')}`:`ⓘ ${esc(A.note)}`}</div>`:'';
  return aiN+iss+`<label for="plName">${t('ed.name')}</label><input id="plName" data-bind="name" value="${esc(p.name)}" placeholder="${tA('ed.namePh')}">
  <label for="plNotes">${t('ed.notes')}</label><textarea id="plNotes" data-bind="notes" rows="2" placeholder="${tA('optional')}">${esc(p.notes||'')}</textarea>
  ${p._new?tplCard(p):''}
  <h3 class="sec-sm">${t('ed.days')}</h3><div class="mut">${t('ed.daysHint')}</div>
  ${p.days.map((d,i)=>`<div class="card dayrow" style="--dc:${esc(dayColor(d))}"><div class="row"><button class="grow plain" data-act="openDay" data-i="${i}">
    <h3>${esc(d.name)} ${d.rest?`<span class="tag">${t('rest')}</span>`:''}</h3>
    <span class="mut">${d.rest?t('ed.recovery'):d.exercises.length?esc(d.exercises.map(e=>I18N.exName(e.name)).join(', ')):t('ed.noEx')}</span></button>
    <div class="col"><button class="icon-btn sm" data-act="dayUp" data-i="${i}" aria-label="${tA('ed.moveUp',{name:d.name})}">▲</button><button class="icon-btn sm" data-act="dayDown" data-i="${i}" aria-label="${tA('ed.moveDown',{name:d.name})}">▼</button></div></div></div>`).join('')}
  <div class="grid2 dayadd"><button class="btn" data-act="addDay">${t('ed.addDay')}</button><button class="btn" data-act="addRest">${t('ed.addRest')}</button></div>
  ${req}${foot(`<button class="btn acc" data-act="savePlan">${t('ed.save')}</button>`)}`;
},
day({i,direct}){
  const d=draft.days[i];if(!d)return'';
  return `<label for="dName">${t('day.name')}</label><input id="dName" data-bind="day.name" value="${esc(d.name)}">
  <div class="between mt3"><span>${t('day.rest')}</span><button class="chip ${d.rest?'on':''}" data-act="toggleRest" aria-pressed="${!!d.rest}">${d.rest?t('yes'):t('no')}</button></div>
  ${d.rest?'':d.exercises.map((e,j)=>`<div class="ex">
    <div class="ac"><label for="exn${j}">${t('day.exercise')}</label><input id="exn${j}" data-bind="ex.${j}.name" data-ac="${j}" value="${esc(I18N.exName(exPrimary(e.name)))}" placeholder="${tA('day.exPh')}" autocomplete="off"><div class="aclist" id="ac${j}" hidden></div></div>
    <label for="exalt${j}">${t('day.alt')} <span class="mut">(${t('optionalLc')})</span></label><input id="exalt${j}" class="altin" data-bind="ex.${j}.alt" value="${esc(exAltPart(e.name))}" placeholder="${tA('day.altPh')}" autocomplete="off">
    <div class="grid3"><div><label for="exs${j}">${t('sets')}</label><input id="exs${j}" type="number" inputmode="numeric" min="1" data-bind="ex.${j}.sets" value="${esc(e.sets)}"></div>
    <div><label for="exa${j}">${t('day.repMin')}</label><input id="exa${j}" type="number" inputmode="numeric" data-bind="ex.${j}.repMin" value="${esc(e.repMin)}"></div>
    <div><label for="exb${j}">${t('day.repMax')}</label><input id="exb${j}" type="number" inputmode="numeric" data-bind="ex.${j}.repMax" value="${esc(e.repMax)}"></div></div>
    <div class="grid2"><div><label for="exw${j}">${t('day.startW',{u:U()})}</label><input id="exw${j}" type="number" inputmode="decimal" data-bind="ex.${j}.weight" value="${esc(e.weight===''||e.weight==null?'':fmtW(e.weight))}"></div>
    <div><label for="exr${j}">${t('day.restSec')}</label><input id="exr${j}" type="number" inputmode="numeric" data-bind="ex.${j}.rest" value="${esc(e.rest)}" placeholder="${restFor(e.name)}"></div></div>
    <label for="exo${j}">${t('day.note')}</label><input id="exo${j}" data-bind="ex.${j}.note" value="${esc(e.note)}" placeholder="${tA('optional')}">
    <div class="row mt3"><button class="btn sm" data-act="exUp" data-j="${j}" aria-label="${tA('day.exUp')}">▲</button><button class="btn sm" data-act="exDown" data-j="${j}" aria-label="${tA('day.exDown')}">▼</button><span class="grow"></span><button class="btn sm bad" data-act="exDel" data-j="${j}">${t('remove')}</button></div></div>`).join('')}
  ${d.rest?'':`<button class="btn full" data-act="exAdd">${t('day.addEx')}</button>`}
  <div class="card"><h3>${t('day.colour')}</h3><div class="chips">${COLORS.map(c=>`<button class="swatch ${dayColor(d)===c?'on':''}" style="background:${c}" data-act="setColor" data-c="${c}" aria-label="${tA('day.colourN',{c})}" aria-pressed="${dayColor(d)===c}"></button>`).join('')}
    <label class="swatch custom" title="${tA('day.custom')}" style="background:${esc(dayColor(d))}"><input type="color" id="customColor" value="${esc(dayColor(d))}" aria-label="${tA('day.custom')}"></label></div>
    <button class="btn full" data-act="colorAll">${t('day.colourAll')}</button></div>
  <div class="grid2 mt3"><button class="btn" data-act="dayDup">${t('day.dup')}</button><button class="btn bad" data-act="dayDel">${t('day.del')}</button></div>
  ${foot(direct?`<button class="btn" data-act="back">${t('cancel')}</button>`:'',`<button class="btn acc" data-act="${direct?'saveDay':'back'}">${direct?t('day.save'):t('done')}</button>`)}`;
},
ai(){
  const S=AI_STEPS,N=S.length+1,n=ai.step+1;
  const head=`<div class="between"><span class="wiz-step">${t('wiz.step',{n,N})}</span>${n<N?`<span class="mut">${S[ai.step].opt?t('optional'):''}</span>`:''}</div>${aiHasAnswers()&&!ai.busy?`<div class="right"><button class="linkbtn" data-act="flowRestart" data-f="ai">↺ ${t('wiz.startOver')}</button></div>`:''}<div class="progress" role="progressbar" aria-valuemin="1" aria-valuemax="${N}" aria-valuenow="${n}"><i style="width:${n/N*100}%"></i></div>`;
  if(ai.step>=S.length){const busy=ai.busy,locked=isPaidLocked(aiPrecheck());
    const aiB=locked?`<button class="big ghost locked" data-act="aiBuild">🔒 ✨ ${t('wiz.buildAI')}<small>${t('wiz.paidMore')}</small></button>`
      :`<button class="big acc" data-act="aiBuild">✨ ${t('wiz.buildAI')}<small>${t('wiz.tailored')}</small></button>`;
    const qB=`<button class="big ${locked?'acc':'ghost'}" data-act="aiQuick">⚡ ${t('wiz.quick')}<small>${t('wiz.instant')}</small></button>`;
    const pre=aiPrecheck()==='offline'?`<div class="card note">${esc(t('wiz.why.offline'))}</div>`:'';
    return head+`<h2>${t('wiz.ready')}</h2><div class="card recap"><div class="mut">${t('wiz.yourPlan')}</div><b>${esc(aiGoalLine(ai.a))}</b><ul class="recap-list">${aiRecap(ai.a).map(([k,v])=>`<li><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul></div>
    ${busy?`<div class="card center busy"><div class="ai-dots-wrap">${aiDots('lg')}</div><b>${t('wiz.building')}</b><div class="mut mt1">${t('wiz.takes')}</div><button class="btn full" data-act="aiCancel">${t('cancel')}</button></div>`
    :`${pre}${ai.msg?`<div class="card note">${esc(ai.msg)}</div>`:''}${locked?qB+aiB:aiB+qB}<div class="wiz-back"><button class="btn full" data-act="aiPrev">${t('back')}</button></div>`}`}
  if(S[ai.step].extras){ // one optional screen: focus, injuries, rep style, alternates
    const grp=x=>{const raw=ai.a[x.key],val=x.multi?(Array.isArray(raw)?raw:raw?[raw]:[]):raw,on=v=>x.multi?val.includes(v):val==v,hint=x.hint?t('qh.'+x.key):'';
      return `<div class="card wizextra"><h3>${esc(t('q.'+x.key))}</h3>${hint?`<div class="mut">${esc(hint)}</div>`:''}
      ${x.text?`<label for="aiText" class="sr">${esc(t('q.'+x.key))}</label><textarea id="aiText" class="mt2" rows="3" placeholder="${tA('wiz.injPh')}">${esc(val||'')}</textarea><div id="injHint" class="mut mt2" aria-live="polite">${injHint(val)}</div><div class="mut mt2">${esc(t('inj.note'))}</div>`
      :`<div class="chips mt2" role="group" aria-label="${tA('q.'+x.key)}">${x.opts.map(([v,d])=>`<button type="button" class="chip ${on(v)?'on':''}" data-act="aiPick" data-k="${x.key}" data-v="${esc(v)}" aria-pressed="${on(v)}">${esc(optLabel(x.key,v))}</button>`).join('')}</div>`}</div>`};
    return head+`<h2>${esc(t('wiz.extras'))}</h2><div class="mut">${esc(t('wiz.extrasHint'))}</div>`+S[ai.step].extras.map(grp).join('')
    +foot(`<button class="btn" data-act="aiPrev">${t('back')}</button>`,`<button class="btn acc" data-act="aiNext">${t('next')}</button>`);
  }
  const s=S[ai.step],raw=ai.a[s.key],val=s.multi?(Array.isArray(raw)?raw:raw?[raw]:[]):raw,on=v=>s.multi?val.includes(v):val==v,q=t('q.'+s.key),hint=s.hint?t('qh.'+(s.hint===1?s.key:s.hint)):'';
  const optsHTML=s.chips?`<div class="alttitle optwrap" role="group" aria-label="${tA('q.'+s.key)}">${s.opts.map(([v,d])=>`<button class="chip ${on(v)?'on':''}" data-act="aiPick" data-v="${esc(v)}" aria-pressed="${on(v)}">${esc(optLabel(s.key,v))}${d?`<small>${esc(t('od.'+s.key+'.'+v))}</small>`:''}</button>`).join('')}</div>`
    :`<div class="opts${s.grid?' g2':''}">${s.opts.map(([v,d])=>`<button class="big opt ${on(v)?'on':''}" data-act="aiPick" data-v="${esc(v)}" aria-pressed="${on(v)}">${esc(optLabel(s.key,v))}${d?`<small>${esc(t('od.'+s.key+'.'+v))}</small>`:''}</button>`).join('')}</div>`;
  const extra=s.key==='days'?aiSchedCard(ai.a):s.key==='minutes'&&ai.a.experience==='beginner'&&+val>=105?`<div class="card note mt2" role="note">${esc(t('o.minutes.start'))}</div>`:'';
  return head+`<h2>${esc(q)}</h2>${hint?`<div class="mut">${esc(hint)}</div>`:''}
  ${s.text?`<label for="aiText" class="sr">${esc(q)}</label><textarea id="aiText" class="mt3" rows="4" placeholder="${tA('wiz.injPh')}">${esc(val||'')}</textarea><div id="injHint" class="mut mt2" aria-live="polite">${injHint(val)}</div><div class="mut mt2">${esc(t('inj.note'))}</div>`:''}
  ${optsHTML}${extra}
  ${foot(`<button class="btn" data-act="aiPrev">${ai.step?t('back'):t('cancel')}</button>`,`<button class="btn acc" data-act="aiNext">${t('next')}</button>`)}`;
},

account(){const m=route.p.mode||'in',up=m==='up',a=Sync.a,em=esc(route.p.email||a.email||'');
  const note=`<div class="mut mt2" id="acNote" role="alert">${esc(route.p.note||'')}</div>`;
  const codeIn=`<label for="acCode">${t('ac.code')}</label><input id="acCode" class="codein" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456">`;
  if(m==='verify')return `<div class="card"><h3>${t('ac.checkEmail')}</h3><div>${t('ac.enterCode')}</div><div class="mut">${t('ac.sentTo',{email:esc(a.email||'')})}</div>${codeIn}
  <button class="btn acc full" data-act="acVerify">${t('ac.verify')}</button>
  <div class="row mt2"><button class="btn" data-act="acResend">${t('ac.resend')}</button><button class="btn" data-act="acOut">${t('ac.signOut')}</button></div>${note}</div>
  <div class="mut">${tw('ac.untilVerify')}</div>`;
  if(m==='forgot')return `<div class="card"><h3>${t('ac.forgot')}</h3><div class="mut">${t('ac.forgotHint')}</div>
  <label for="acEmail">${t('ac.email')}</label><input id="acEmail" type="email" autocomplete="email" placeholder="you@example.com" value="${em}">
  <button class="btn acc full" data-act="acForgot">${t('ac.sendCode')}</button>
  <button class="btn full" data-act="account" data-mode="in">${t('ac.backSignIn')}</button>${note}</div>`;
  if(m==='reset')return `<div class="card"><h3>${t('ac.setNew')}</h3><div class="mut">${t('ac.resetSent',{email:em||t('ac.thatEmail')})}</div>${codeIn}
  <label for="acPw">${t('ac.newPw')}</label><input id="acPw" type="password" autocomplete="new-password">
  <button class="btn acc full" data-act="acReset" data-email="${em}">${t('ac.saveNew')}</button>
  <div class="row mt2"><button class="btn" data-act="acForgot" data-email="${em}">${t('ac.resend')}</button><button class="btn" data-act="account" data-mode="in">${t('ac.backSignIn')}</button></div>${note}</div>
  <div class="mut">${t('ac.resetNote')}</div>`;
  return `<div class="card"><h3>${up?t('ac.createTitle'):t('ac.signIn')}</h3>
  <label for="acEmail">${t('ac.email')}</label><input id="acEmail" type="email" autocomplete="email" placeholder="you@example.com" value="${em}">
  <label for="acPw">${up?t('ac.pw8'):t('ac.pw')}</label><input id="acPw" type="password" autocomplete="${up?'new-password':'current-password'}" aria-describedby="acNote">
  <div class="auth-err" id="acNote" role="alert">${esc(route.p.note||'')}</div>
  <button class="btn acc full" data-act="acSubmit" data-mode="${up?'up':'in'}">${up?t('ac.create'):t('ac.signIn')}</button>
  ${up?'':`<div class="right"><button type="button" class="linkbtn" data-act="acForgotGo">${t('ac.forgotQ')}</button></div>`}
  <button class="btn full" data-act="account" data-mode="${up?'in':'up'}">${up?t('ac.haveAccount'):t('ac.createInstead')}</button></div>
  ${up?`<div class="mut">${t('lg.signupNote')}</div>${legalLinks()}`:''}
  <div class="mut">${t('ac.stored')}${up?' '+t('ac.storedUp'):''} ${t('privacy.geo')}</div>`},
legal(p){const k=LEGAL.docs[p.doc]?p.doc:'terms';
  return `<div class="card legal" lang="en" dir="ltr">${I18N.lang()!=='en'?`<div class="note mut" lang="${I18N.lang()}" dir="${I18N.isRTL()?'rtl':'ltr'}">${t('lg.enNote')}</div>`:''}${LEGAL.docs[k]}</div>${legalLinks(k)}`},
pair(){if(!Sync.on())return `<div class="card" id="pairNeed"><h3>${t('watch.pair')}</h3>${linkLine()}<div class="mut">${t('pair.signIn')}</div>
    <button class="btn acc full" data-act="account" data-mode="in" data-from="settings">${t('ac.signIn')}</button></div>`;
  const off=navigator.onLine===false?`<div class="card note">${t('pair.needNet')}</div>`:'';
  const type=route.p.type||'';
  if(!type)return off+`<div class="card" id="pairPick"><h3>${t('watch.pair')}</h3><div class="mut">${t('watch.choose')}</div>
    ${WATCH_TYPES.map(w=>`<button class="big opt${w.ready?'':' locked'}" data-act="pairType" data-v="${w.id}"${w.ready?'':' disabled'}>${esc(t('watch.type.'+w.id))}${w.ready?'':`<small>${esc(t('watch.soon'))}</small>`}</button>`).join('')}</div>`;
  const spec=watchType(type);
  if(!spec||!spec.ready)return off+`<div class="card" id="pairSoon"><h3>${esc(t('watch.type.'+type))}</h3><div class="mut">${t('watch.soon')}</div></div>`;
  // Galaxy Watch and Apple Watch show a 6-digit code the user types here. Garmin claims over Bluetooth and keeps this box behind the fallback link.
  if(!route.p.code&&type!=='samsung'&&type!=='apple')return off+`<div class="card" id="pairFlow"><h3>${esc(t('watch.type.'+type))}</h3><div class="mut">${t('pair.lead.'+type)}</div>
    ${typeof Live!=='undefined'&&Live.bt?`<div class="mut mt2" id="btLine">${t('bt.connected')}</div>`:typeof Live!=='undefined'&&Live.btTried?`<div class="mut mt2" id="btLine">${t('bt.looking')}</div>`:''}
    <div class="right mt2"><button type="button" class="linkbtn" data-act="pairShowCode">${t('pair.trouble')}</button></div></div>`;
  return off+`<div class="card" id="pairCode"><h3>${esc(t('watch.type.'+type))}</h3>
  <div class="mut">${t('pair.enter')}</div>
  <label for="pairIn">${t('pair.codeLbl')}</label>
  <input id="pairIn" class="pair-code" inputmode="numeric" maxlength="6" pattern="[0-9]*" autocomplete="one-time-code" aria-describedby="pairNote">
  <button class="btn acc full" data-act="pairClaim">${t('pair.confirm')}</button>
  <div class="mut mt2" id="pairNote" role="alert" aria-live="polite"></div>
  <div class="mut mt2">${t('pair.help')}</div></div>`},
watch(){const plan=Store.plan(route.p.planId)||Store.activePlan();if(!plan)return `<div class="card mut">${t('w.noPlan')}</div>`;
  const i=Math.min(route.p.i|0,plan.days.length-1),c=watchCode(plan,i);
  db().watch={planId:plan.id,dayIndex:i,title:c.title,at:Date.now()};Store.save();
  const auto=Sync.on()?t('w.autoOn'):t('w.autoOff');
  return `<div class="card"><h3>⌚ ${t('w.send',{day:esc(plan.days[i].name)})}</h3>
  <label for="watchCode" class="sr">${t('w.code')}</label><textarea id="watchCode" class="code" rows="4" readonly>${esc(c.code)}</textarea>
  <button class="btn acc full" data-act="watchCopy">📋 ${t('w.copy')}</button>
  <ol class="mut steps mt2"><li>${t('w.s1')}</li><li>${t('w.s2')}</li><li>${t('w.s3')}</li></ol>
  <div class="mut mt2">${U()==='kg'?t('w.lbKg'):t('w.lb')}${db().active?' '+t('w.inProgress'):''}</div></div>
  <div class="card"><h3>↩ ${t('w.import')}</h3><div class="mut">${t('w.importHint')}</div>
  <label for="watchRes" class="sr">${t('w.result')}</label><textarea id="watchRes" class="code mt2" rows="3" placeholder="SR1~Push~4@95/95/105/105~3@65"></textarea>
  <button class="btn full" data-act="watchImport">${t('w.importBtn')}</button></div>
  <div class="mut"><b>${t('w.backup')}</b> ${auto}</div>
  <div class="card"><div class="mut">${t('w.linkHow')}</div></div>`},
paste(){
  const w=aiPrecheck();const note=w===''?`<div class="mut ainote">${AI_TAG} ${t('p.aiOn')}</div>`:w==='offline'?`<div class="card note">${t('wiz.why.offline')}</div>`:isPaidLocked(w)?`<div class="mut ainote">✨ ${t('p.aiPaid')}</div>`:'';
  return `<div class="mut">${t('p.intro')}</div>
  <div class="grid2 mt3"><button class="btn" data-act="pickPic">🖼 ${t('p.choose')}</button><button class="btn" data-act="takePic">📷 ${t('p.take')}</button></div>
  <input type="file" id="picFile" accept="image/*" multiple hidden><input type="file" id="camFile" accept="image/*" capture="environment" hidden>
  <div id="picTray">${trayHTML()}</div>
  ${note}
  <div id="ocrBox" class="card" hidden aria-live="polite"><div class="between"><span class="ai-ocr-h"><span id="ocrDots" hidden>${aiDots('sm')}</span><b id="ocrMsg">${t('p.reading')}</b></span><span id="ocrPct" class="mut"></span></div><div class="progress"><i id="ocrBar" style="width:0"></i></div><div class="mut" id="ocrSub">${t('p.onPhone')}</div><button class="btn full" id="ocrCancel" data-act="ocrCancel" hidden>${t('cancel')}</button></div>
  <label for="pasteText">${t('p.text')}</label>
  <textarea id="pasteText" rows="14" placeholder="${tA('p.ph').replace(/\n/g,'&#10;')}">${esc(route.p.text||'')}</textarea>${(route.p.text||'').trim()?`<div class="right"><button class="linkbtn" data-act="flowRestart" data-f="paste">↺ ${t('wiz.startOver')}</button></div>`:''}
  <div class="mut mt2">${t('p.tip')}</div>
  ${foot(`<button class="btn acc" data-act="parse">${w===''?'✨ '+t('p.makeAI'):t('p.make')}</button>`)}`;
},
session(){
  const a=db().active;if(!a)return`<div class="card">${t('s.none')}</div>`;
  const mode=sessionMode();
  const done=a.exercises.reduce((s,e)=>s+e.sets.filter(x=>x.done).length,0),tot=a.exercises.reduce((s,e)=>s+e.sets.length,0);
  const checks=mode==='set',rpe=rpeOn();
  if(rpeOpen&&(!rpe||!a.exercises[rpeOpen.j]||!a.exercises[rpeOpen.j].sets[rpeOpen.k]))rpeOpen=null;
  return `<div class="between"><h2 class="m0">${esc(a.dayName)}</h2><span class="mut">${t('s.progress',{done,tot})}</span></div>
  ${linkLine()}${typeof RestAlert!=='undefined'?RestAlert.banner():''}
  <div class="progress"><i style="width:${tot?done/tot*100:0}%"></i></div>
  ${typeof warmupCardHTML==='function'?warmupCardHTML(a,done):''}
  ${typeof cardioBtn==='function'?`<div class="sess-cardio">${cardioBtn()}${typeof cdSessionHTML==='function'?`<div id="sessCardioList">${cdSessionHTML(a)}</div>`:''}</div>`:''}
  ${a.exercises.map((e,j)=>{const all=e.sets.length&&e.sets.every(x=>x.done);const name=I18N.exName(e.name);
    return `<div class="card ex-card${rpe?' rpe-on':''}" data-ex="${j}" data-mode="${mode}"><div class="between exhead${typeof altTitle==='function'&&altTitle(e,j)?' hasalt':''}">${(typeof altTitle==='function'&&altTitle(e,j))||`<h3>${esc(name)}</h3>`}<span class="exmeta"><span class="mut">${t('s.repsRest',{reps:repTxt(e),rest:restTxt(e.rest)})}</span><span class="xh-grp">${howToPill(e)}<button class="btn sm" data-act="restEdit" data-j="${j}">${t('s.editRest')}</button></span></span>${mode==='exercise'?`<button class="done exdone ${all?'on':''}" data-act="exDone" data-j="${j}" aria-pressed="${!!all}" aria-label="${tA('cm.exDone',{name:name})}">✓</button>`:''}</div>
    ${typeof altChips==='function'?altChips(e,j):''}${e.note?`<div class="mut">${esc(e.note)}</div>`:''}${e.last?`<div class="mut">${t('s.last',{v:esc(e.last)})}</div>`:''}
    <div class="set set-head${checks?'':' nock'}" aria-hidden="true"><span>${t('s.set')}</span><span>${U()}</span><span>${t('reps')}</span>${rpe?`<span class="rpe-h">${t('rpe.short')}</span>`:''}${checks?`<span>${t('done')}</span>`:''}</div>
    ${e.sets.map((s,k)=>{const L=tA('s.setN',{name,n:k+1}),sn=setNote(s);return `<div class="set${checks?'':' nock'}"><button type="button" class="setno${sn?' has':''}" data-act="setNote" data-j="${j}" data-k="${k}" aria-label="${sn?tA('sn.edit'):tA('sn.add')}, ${L}"><span>${k+1}</span><small aria-hidden="true">✎</small></button>
      <div class="step"><button data-act="stp" data-j="${j}" data-k="${k}" data-f="w" data-d="-1" aria-label="${tA('s.lessW')}, ${L}">−</button><input type="number" inputmode="none"${typeof Keypad!=='undefined'?Keypad.roAttr():''} data-bind="set.${j}.${k}.w" class="${s.ws==='s'?'sugw':''}" value="${esc(s.w===''||s.w==null?'':fmtW(s.w))}" aria-label="${L}, ${tA('s.weightIn',{u:U()})}"><button data-act="stp" data-j="${j}" data-k="${k}" data-f="w" data-d="1" aria-label="${tA('s.moreW')}, ${L}">+</button></div>
      <div class="step"><button data-act="stp" data-j="${j}" data-k="${k}" data-f="r" data-d="-1" aria-label="${tA('s.fewerR')}, ${L}">−</button><input type="number" inputmode="numeric" data-bind="set.${j}.${k}.r" value="${esc(s.r)}" aria-label="${L}, ${tA('reps')}"><button data-act="stp" data-j="${j}" data-k="${k}" data-f="r" data-d="1" aria-label="${tA('s.moreR')}, ${L}">+</button></div>
      ${rpe?rpePill(s,j,k,L):''}${checks?`<button class="done ${s.done?'on':''}" data-act="setDone" data-j="${j}" data-k="${k}" aria-label="${L}, ${tA('done')}" aria-pressed="${!!s.done}">✓</button>`:''}</div>${rpe&&rpeOpen&&rpeOpen.j===j&&rpeOpen.k===k?rpeStrip(s,j,k,L):''}${sn?`<button type="button" class="setnote" data-act="setNote" data-j="${j}" data-k="${k}" aria-label="${tA('sn.edit')}, ${L}"><span aria-hidden="true">📝</span> ${esc(sn)}</button>`:''}`}).join('')}
    <div class="row settools"><button class="btn sm" data-act="setAdd" data-j="${j}">+ ${t('s.set')}</button>${e.sets.length>1?`<button class="btn sm" data-act="setDel" data-j="${j}">− ${t('s.set')}</button>`:''}<button class="btn sm altbtn" data-act="altOpen" data-j="${j}">⇄ ${t('alt.btn')}</button>${mode==='none'||mode==='exercise'?`<button class="btn sm restgo" data-act="restGo" data-j="${j}">${t('cm.rest')}</button>`:''}</div></div>`}).join('')}
  <button type="button" class="btn full add-ex-btn" data-act="sessAddEx" aria-haspopup="dialog">${t('day.addEx')}</button>
  <div class="sessfoot"><button class="btn" data-act="sessMenu" aria-label="${tA('s.more')}">⋯</button><button class="btn acc grow" data-act="finish">${t('s.finish')}</button></div>`;
},
history(p){
  const h=db().history.slice().sort((a,b)=>b.date-a.date);
  if(!h.length)return`<div class="card empty"><div class="empty-ico" aria-hidden="true">📈</div><h3>${t('h.none')}</h3><div class="mut">${t('h.noneHint')}</div>
    ${Store.activePlan()?`<button class="btn acc full" data-act="goToday">${t('h.goToday')}</button>`:''}</div>${Store.activePlan()?`<button type="button" class="card plain pg-ai-card mt2" data-act="progressAi"><div class="between"><div class="grow"><h3>✨ ${t('pgai.card')}</h3><div class="mut">${t('pgai.cardHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>`:''}`;
  const kind=p.kind==='workouts'?'workouts':'exercises',prefs=trackPrefs();
  const S=pgStats(),dash=(kind==='exercises'&&p.ex)?'':pgSummary(S)+pgRecords(S,p)+pgTrends(S,p);
  const askAiCard=(kind==='exercises'&&p.ex)?'':`<button type="button" class="card plain pg-ai-card" data-act="progressAi"><div class="between"><div class="grow"><h3>✨ ${t('pgai.card')}</h3><div class="mut">${t('pgai.cardHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>`;
  const seg=dash+askAiCard+`<h2 class="sec">${t('pg.hist')}</h2><div class="seg modes two" role="tablist" aria-label="${tA('pg.hist')}"><button type="button" role="tab" data-act="trackKind" data-v="exercises" aria-selected="${kind==='exercises'}" aria-pressed="${kind==='exercises'}">${t('h.trackExercises')}</button><button type="button" role="tab" data-act="trackKind" data-v="workouts" aria-selected="${kind==='workouts'}" aria-pressed="${kind==='workouts'}">${t('h.trackWorkouts')}</button></div>`;
  if(kind==='exercises'&&p.ex)return seg+exerciseTrack(p.ex);
  if(kind==='exercises'){
    const cnt=prefs.exercises.length?t('h.selectedCount',{n:num(prefs.exercises.length)}):'';
    const pickBtn=`<button type="button" class="btn full h-pick-btn mt2" data-act="openExPicker"><span>${t('h.chooseExercises')}</span><span class="h-pick-meta">${cnt?`<span class="h-pick-cnt">${esc(cnt)}</span>`:''}<span aria-hidden="true">›</span></span></button>`;
    const views=prefs.exercises.map(n=>{const rows=exSeries(n),last=rows[rows.length-1];let sub=`<div class="mut">${t('h.noLogs')}</div>`;if(last){const u=U(),w=convW(last.w,last.units,u),perf=w>0?`${esc(num(fmtW(w)))} ${esc(u)} × ${esc(num(last.r))}`:(last.r>0?`${esc(num(last.r))} ${t('reps')}`:''),st=last.sets?t('n.set',{n:last.sets}):'';sub=`<div class="h-recent">${[perf,st].filter(Boolean).join(' · ')}</div><div class="mut h-recent-meta">${esc(fmtDate(last.date))} · ${t('h.exCount',{n:rows.length})}</div>`}return`<button class="card plain hrow" data-act="openTrack" data-name="${esc(n)}"><div class="between"><h3>${esc(I18N.exName(n))}</h3><span aria-hidden="true">›</span></div>${sub}</button>`}).join('');
    return seg+pickBtn+(views?`<div class="card grouped-list mt2" id="trackedExercises">${views}</div>`:`<div class="card mut mt2">${t('h.pickExercises')}</div>`)}
  const cnt=prefs.days.length?t('h.selectedCount',{n:num(prefs.days.length)}):t('h.allWorkouts');
  const pickBtn=`<button type="button" class="btn full h-pick-btn mt2" data-act="openDayPicker"><span>${t('h.chooseWorkouts')}</span><span class="h-pick-meta"><span class="h-pick-cnt">${esc(cnt)}</span><span aria-hidden="true">›</span></span></button>`;
  const list=prefs.days.length?h.filter(w=>prefs.days.some(d=>d.toLowerCase()===String(w.dayName||'').toLowerCase())):h; // nothing picked yet: show every workout
  const rows=pgRows(list,S,p);
  return seg+pickBtn+(rows||`<div class="card mut mt2">${t('h.noneHint')}</div>`);
},
hist({id}){
  const w=db().history.find(x=>x.id===id);if(!w)return`<div class="card">${t('h.notFound')}</div>`;
  if(typeof pgIsCardio==='function'&&pgIsCardio(w))return cardioHist(w); // v48
  return `<div class="mut">${fmtDate(w.date)} · ${esc(w.planName||'')}</div><h2>${esc(w.dayName)}</h2>
  ${w.exercises.map(e=>`<div class="card"><h3>${esc(I18N.exName(e.name))}</h3>${e.sets.map((s,k)=>`<div class="between"><span class="mut">${t('s.set')} ${k+1}</span><span>${esc(fmtW(s.w)||0)} ${esc(w.units)} × ${esc(s.r)}${rpeOf(s)!=null?` <span class="rpe-hist">${esc(t('rpe.hist',{v:rpeTxt(rpeOf(s))}))}</span>`:''}</span></div>${setNote(s)?`<div class="mut hnote"><span aria-hidden="true">📝</span> ${esc(setNote(s))}</div>`:''}`).join('')||`<div class="mut">${t('h.noSets')}</div>`}</div>`).join('')}
  ${typeof cdHistoryHTML==='function'?cdHistoryHTML(w):''}
  ${typeof cnHistDetail==='function'?cnHistDetail(w):''}
  <button class="btn bad full" data-act="delHist" data-id="${w.id}">${t('h.del')}</button>`;
},
settings(p){
  const sec=p&&p.sec,on=Sync.on();
  const S=(id,lab,b)=>`<section aria-labelledby="sec-${id}"><h2 class="sec" id="sec-${id}">${lab}</h2>${b}</section>`;
  const acct=accountCard()||`<div class="card mut">${t('set.noAccounts')}</div>`;
  const units=`<div class="card"><h3>${t('set.units')}</h3><div class="chips"><button class="chip ${U()==='lb'?'on':''}" data-act="units" data-v="lb" aria-pressed="${U()==='lb'}">lb</button><button class="chip ${U()==='kg'?'on':''}" data-act="units" data-v="kg" aria-pressed="${U()==='kg'}">kg</button></div>
    <div class="mut mt2">${t('set.unitsHint')}</div></div>`;
  const work=`<div class="card grouped-list" id="workoutSettings"><div class="grouped-row" id="checkModeCard"><h3>${t('cm.aria')}</h3><div class="mut">${t('cm.hint')}</div>${modePicker()}</div>
    <div class="grouped-row"><div class="between"><div><h3>${t('set.copyW')}</h3><div class="mut">${t('set.copyWHint')}</div></div><button class="chip ${db().settings.copyWeight!==false?'on':''}" data-act="copyW" aria-pressed="${db().settings.copyWeight!==false}">${db().settings.copyWeight!==false?t('on'):t('off')}</button></div></div>
    <div class="grouped-row" id="keepAwakeCard"><div class="between"><div><h3>${t('set.keepAwake')}</h3><div class="mut">${t('set.keepAwakeHint')}</div></div><button class="chip ${db().settings.keepAwake!==false?'on':''}" data-act="keepAwake" aria-pressed="${db().settings.keepAwake!==false}">${db().settings.keepAwake!==false?t('on'):t('off')}</button></div></div>
    <div class="grouped-row" id="rpeCard"><div class="between"><div><h3>${t('set.rpe')}</h3><div class="mut">${t('set.rpeHint')} ${t('rpe.help')}</div></div><button class="chip ${db().settings.rpeLogging===true?'on':''}" data-act="toggleRpeSetting" aria-pressed="${db().settings.rpeLogging===true}">${db().settings.rpeLogging===true?t('on'):t('off')}</button></div></div>
    <div class="grouped-row" id="coachCard"><div class="between"><div><h3>${t('cn.setting')}</h3><div class="mut">${t('cn.settingHint')}</div></div><button class="chip ${db().settings.coachNotes!==false?'on':''}" data-act="cnSetting" aria-pressed="${db().settings.coachNotes!==false}">${db().settings.coachNotes!==false?t('on'):t('off')}</button></div></div>
    <div class="grouped-row" id="warmupCard"><div class="between"><div><h3>${t('set.warmup')}</h3><div class="mut">${t('set.warmupHint')}</div></div><button class="chip ${db().settings.showWarmup!==false?'on':''}" data-act="toggleWarmupSetting" aria-pressed="${db().settings.showWarmup!==false}">${db().settings.showWarmup!==false?t('on'):t('off')}</button></div></div>`+alertCard()+`</div>`;
  const look=langCard()+fsCard()+Appearance.card()+units;
  const data=`<div class="card"><div class="mut">${on?t('set.dataSynced',{email:esc(Sync.a.email||'')}):t('set.dataLocal')}</div>
    <button class="btn bad full" data-act="reset">${t('set.reset')}</button></div>`;
  if(WATCH_ENABLED&&on&&Sync.watchList==null){Sync.listWatches().then(()=>{if(route.v==='settings')render()})}
  const wl=Sync.watchList||[];
  const wrows=wl.map(w=>`<div class="between mt2" data-watch="${esc(w.id)}"><div><b>${esc(w.name||w.model||t('watch.unnamed'))}</b>
    <div class="mut">${t('watch.paired')}${w.model?` · ${esc(w.model)}`:''}${w.lastSeen?` · ${t('watch.last',{d:new Date(w.lastSeen).toLocaleString(I18N.locale())})}`:''}</div></div>
    <button class="btn sm bad" data-act="watchRm" data-id="${esc(w.id)}" data-name="${esc(w.name||w.model||'')}">${t('watch.unpair')}</button></div>`).join('');
  const wsBtn=on&&wl.length?`<button class="btn full" id="watchSettingsBtn" data-act="watchSettings">${t('ws.open')}</button>`:'';
  const watch=`<div class="card" id="watchCard"><h3>${t('sec.watch')}</h3><div class="mut">${on?t('watch.hintOn'):t('pair.signIn')}</div>
    ${on?`<h3 class="mt3">${t('watch.mine')}</h3>${wrows||`<div class="mut" id="watchNone">${t('watch.none')}</div>`}${wsBtn}`:''}
    <button class="btn acc full" data-act="pair">${t('watch.pair')}</button></div>`;
  const about=`<div class="card"><h3>My Bench Pad</h3><div class="mut">${tw('set.aboutText')}</div>
    <div class="row wrap mt2">
    ${/^[^@\s]+@[^@\s]+$/.test(SUPPORT_EMAIL)?`<a class="btn sm" href="mailto:${esc(SUPPORT_EMAIL)}?subject=My%20Bench%20Pad%20support">${t('set.email')}</a>`:''}
    </div></div>
  <div class="card" id="legalCard"><h3>⚖️ ${t('lg.legal')}</h3>${legalLinks()}<div class="row wrap mt2" id="siteLinks"><a class="btn sm" href="https://mybenchpad.com/" target="_blank" rel="noopener noreferrer">mybenchpad.com</a><a class="btn sm" href="https://mybenchpad.com/privacy" target="_blank" rel="noopener noreferrer">${t('lg.privacy')}</a><a class="btn sm" href="https://mybenchpad.com/delete" target="_blank" rel="noopener noreferrer">${t('acc.del')}</a></div><div class="mut mt2" id="legalAcc"><b>${t('lg.yours')}:</b> ${legalAccText()}</div>
    </div>`;
  if(sec==='customize')return look;
  if(sec==='workout')return work;
  if(sec==='account')return acct+aihSettingsHTML();
  if(sec==='devices'&&WATCH_ENABLED)return watch;
  if(sec==='data')return S('data',t('sec.data'),data)+aihSettingsHTML()+S('about',t('sec.about'),about)+errorLogCard();
  // v50: Rate / Share My Bench Pad (tester suggestions), button only: nothing asks for a rating on its own
  // iOS: Rate is hidden until the App Store page exists; Restore purchases waits for StoreKit 2 (TODO(ios), docs/IOS-SETUP.md).
  const ios=typeof isIOSApp==='function'&&isIOSApp(),iosStore=typeof APP_STORE_URL==='string'&&!!APP_STORE_URL;
  const share=(ios&&!iosStore?'':`<button type="button" class="card plain hrow setsec" id="setRate" data-act="rateApp"><div class="between"><div class="grow"><h3>★ ${t('set.rate')}</h3><div class="mut">${ios?t('set.rateHintIOS'):t('set.rateHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>
    `)+`<button type="button" class="card plain hrow setsec" id="setManageSub" data-act="manageSub"><div class="between"><div class="grow"><h3>${t('set.manageSub')}</h3><div class="mut">${ios?t('set.manageSubHintIOS'):t('set.manageSubHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>
    `+(ios?'':`<button type="button" class="card plain hrow setsec" id="setRestore" data-act="restoreSub"><div class="between"><div class="grow"><h3>${t('set.restoreBuy')}</h3><div class="mut">${t('set.restoreBuyHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>
    `)+`<button type="button" class="card plain hrow setsec" id="setShare" data-act="shareApp"><div class="between"><div class="grow"><h3>↗ ${t('set.share')}</h3><div class="mut">${t('set.shareHint')}</div></div><span class="chev" aria-hidden="true">›</span></div></button>`;
  return `<div class="setlist"><div class="card grouped-list" id="settingsHub">${Object.entries(SET_SECS).map(([k,s])=>`<button type="button" class="card plain hrow setsec" id="setSec-${k}" data-act="setSec" data-sec="${k}"><div class="between"><div class="grow"><h3>${t(s.title)}</h3><div class="mut">${t(s.hint)}</div></div><span class="chev" aria-hidden="true">›</span></div></button>`).join('')}${share}</div></div>`;
},
watchSettings(){
  if(!Sync.on())return `<div class="card" id="wsNeed"><div class="mut">${t('pair.signIn')}</div></div>`;
  if(Sync.watchList==null){Sync.listWatches().then(()=>{if(route.v==='watchSettings')render()})}
  if(Sync.watchList&&!Sync.watchList.length)return `<div class="card" id="wsNone"><div class="mut">${t('watch.none')}</div></div>`;
  ensureWatchSettings();
  if(!watchSet||(watchSet.state==='load'&&!watchSet.settings))return `<div class="card" id="wsLoading"><div class="mut">${t('ws.loading')}</div></div>`;
  if(watchSet.state==='err'&&!watchSet.settings)return `<div class="card" id="wsErr"><div class="mut">${esc(watchSet.err||t('ws.loadFail'))}</div><button class="btn full" data-act="wsRetry">${t('ws.retry')}</button></div>`;
  return watchSettingsForm();
}};


/* ---------- Chat with AI: conversational plan creation and preview ---------- */
VIEWS.planChat=()=>{
 const c=pcState(),pre=aiPrecheck(),hasUser=c.messages.some(m=>m.role==='user');
 const loading=c.busy==='chat'?'<div class="pc-msg pc-ai pc-loading" role="status" aria-label="'+tA('pc.thinking')+'">'+aiDots('sm')+'</div>':'';
 return '<div class="pc">'+
  '<div class="pc-top"><span class="pc-coach"><span class="pc-dot" aria-hidden="true"></span>'+esc(t('pc.coach'))+'</span><span class="pc-tools">'+aihTools('plan',c)+(c.messages.length?'<button type="button" class="linkbtn pc-subtle" data-act="pcReset">'+esc(t('wiz.startOver'))+'</button>':'')+AIReport.btn('planChat')+'</span></div>'+
  '<div class="pc-log" id="pcLog" role="log" aria-live="polite" aria-label="'+tA('pc.title')+'">'+
   '<div class="pc-msg pc-ai" dir="auto">'+esc(t('pc.welcome'))+'</div>'+aihNotice('plan',c)+
   c.messages.map(m=>'<div class="pc-msg '+(m.role==='user'?'pc-user':'pc-ai')+'" dir="auto">'+esc(aihContent(m))+'</div>'+(m.role==='assistant'?'<p class="cn-disclaimer pc-disclaimer">'+esc(t("pgai.disclaimer"))+'</p>':'')).join('')+
   loading+
   (c.error?'<div class="pc-error warn-txt" role="alert">'+esc(c.error)+'</div>':'')+
   (!c.error&&pre?'<div class="pc-error warn-txt">'+esc(pcError(pre))+'</div>':'')+
   (typeof pcChipsHTML==='function'?pcChipsHTML(c):'')+
  '</div>'+
  '<div class="pc-bottom">'+
   '<div class="pc-quota" id="pcQuota">'+pcQuotaHTML(c)+'</div>'+
   (c.plan&&!c.busy&&c.planCurrent?'<button type="button" class="btn full pc-view" data-act="pcView">'+esc(t('pb.preview'))+'</button>':'')+
   ((c.ready||hasUser)&&!asChatHealth(c.messages)?'<button type="button" class="btn acc full pc-build'+(c.busy==='build'?' busy':'')+'" data-act="pcBuild"'+(c.busy||(pcQuota(c)&&pcQuota(c).build.remaining<=0)?' disabled':'')+(c.busy==='build'?' aria-busy="true" aria-label="'+tA('wiz.building')+'">'+aiDots('sm'):'>'+esc(t('pc.build')))+'</button>':'')+
   '<form class="pc-compose" id="pcForm" autocomplete="off">'+
    '<textarea id="pcInput" rows="1" maxlength="1500" autocomplete="off" enterkeyhint="'+(kbMobile()?'enter':'send')+'" dir="auto" aria-label="'+tA('pc.placeholder')+'" placeholder="'+tA('pc.placeholder')+'">\n'+esc(c.text)+'</textarea>'+
    '<button type="submit" class="btn acc pc-send"'+(c.busy||(pcQuota(c)&&pcQuota(c).chat.remaining<=0)?' disabled':'')+'>'+esc(t('pc.send'))+'</button>'+
   '</form>'+
  '</div>'+
 '</div>';
};
VIEWS.planChatPreview=()=>{
 const c=pcState(),p=c.plan;
 if(!p)return '<div class="card"><button type="button" class="btn full" data-act="back">'+esc(t('pc.title'))+'</button></div>';
 if(!p.days[c.day])c.day=Math.max(0,p.days.findIndex(d=>!d.rest));
 const d=p.days[c.day],A=c.edit;
 const tabs=p.days.map((x,j)=>'<button type="button" class="daytab'+(j===c.day?' on':'')+(x.rest?' rest':'')+'" data-act="pcDay" data-i="'+j+'" role="tab" aria-selected="'+(j===c.day)+'">'+esc(x.name)+'</button>').join('');
 const list=d.rest?'<div class="card center"><div class="mut">'+esc(t('day.rest'))+'</div></div>':
  '<div class="card pb-ex">'+d.exercises.map(e=>'<div class="between lrow"><span>'+esc(I18N.exName(e.name))+(e.note?'<small class="pc-note">'+esc(e.note)+'</small>':'')+'</span><span class="right mut">'+e.sets+' × '+repTxt(e)+'<small class="pc-note">'+esc(t('rest'))+' '+esc(restTxt(e.rest||0))+'</small></span></div>').join('')+'</div>';
 let edit;
 if(c.busy==='edit')edit='<div class="pb-ai-row"><input id="pcEditInput" type="text" value="'+esc(c.editText)+'" aria-label="'+tA('pc.edit')+'" disabled><button type="button" class="btn acc ai-busy" disabled aria-busy="true" aria-label="'+tA('working')+'">'+aiDots('sm')+'</button></div>';
 else if(A)edit='<div class="pb-prev"><div class="between"><b class="acc-txt">'+esc(t('pc.editPreview'))+'</b>'+AIReport.btn('planChatEdit')+'</div>'+
   (A.note?'<div class="mut">'+esc(A.note)+'</div>':'')+
   (A.lines.length?'<ul class="pb-diff-list">'+A.lines.map(l=>'<li>'+l+'</li>').join('')+'</ul>':'<div class="mut">'+esc(t('pc.noChange'))+'</div>')+
   '<div class="pb-nav"><button type="button" class="btn acc" data-act="pcEditApply">'+esc(t('cr.apply'))+'</button><button type="button" class="btn" data-act="pcEditDiscard">'+esc(t('cancel'))+'</button></div></div>';
 else edit='<div class="pb-ai-row"><input id="pcEditInput" type="text" maxlength="300" autocomplete="off" enterkeyhint="send" aria-label="'+tA('pc.edit')+'" placeholder="'+tA('pc.editPh')+'" value="'+esc(c.editText)+'"><button type="button" class="btn acc" data-act="pcEdit">'+esc(t('pc.send'))+'</button></div>';
 return '<div class="pb"><div class="between"><div class="acc-txt pb-kicker">💬 '+esc(t('pc.title'))+'</div>'+AIReport.btn('planChatPreview')+'</div>'+
  '<h2 class="pb-h" dir="auto">'+esc(p.name)+'</h2>'+
  (p.notes?'<div class="mut pc-plan-notes" dir="auto">'+esc(p.notes)+'</div>':'')+
  '<div class="daytabs pb-days mt3" role="tablist">'+tabs+'</div>'+list+
  '<div class="card pb-ai"><b>✨ '+esc(t('pc.edit'))+'</b>'+edit+(c.editError?'<div class="warn-txt mt2" role="alert">'+esc(c.editError)+'</div>':'')+'</div>'+
  cnDisclaimer()+
  '<div class="pb-start"><button type="button" class="btn acc full" data-act="pcStart"'+(c.busy||A?' disabled':'')+'>'+esc(t('pc.start'))+'</button>'+
   '<button type="button" class="linkbtn" data-act="pcHand"'+(c.busy||A?' disabled':'')+'>✎ '+esc(t('pc.hand'))+'</button></div></div>';
};
VIEWS.progressAi=()=>{
 const c=pgAiState(),pre=aiPrecheck(),hasPlan=!!Store.activePlan(),fewLogs=(db().history||[]).length<2;
 const loading=c.busy==='chat'?'<div class="pc-msg pc-ai pc-loading" role="status" aria-label="'+tA('pc.thinking')+'">'+aiDots('sm')+'</div>':'';
 const welcome=fewLogs?t('pgai.welcomeFew'):t('pgai.welcome');
 let preview='';
 if(c.preview){
  preview='<div class="card pb-prev pgai-prev"><div class="between"><b class="acc-txt">'+esc(t('pgai.previewTitle'))+'</b>'+AIReport.btn('progressAi')+'</div>'+
   (c.preview.note?'<div class="mut mt1">'+esc(c.preview.note)+'</div>':'')+
   (c.preview.lines.length?'<ul class="pb-diff-list">'+c.preview.lines.map(l=>'<li>'+l+'</li>').join('')+'</ul>':'<div class="mut mt1">'+esc(t('pc.noChange'))+'</div>')+
   '<div class="pb-nav"><button type="button" class="btn acc" data-act="pgAiApply">'+esc(t('cr.apply'))+'</button><button type="button" class="btn" data-act="pgAiDiscard">'+esc(t('cancel'))+'</button></div></div>';
 }
 const undoBar=c.undoPlan&&!c.preview?'<div class="pgai-undo"><span>'+esc(t('pgai.applied'))+'</span><button type="button" class="btn sm" data-act="pgAiUndo">'+esc(t('pgai.undo'))+'</button></div>':'';
 return '<div class="pc">'+
  '<div class="pc-top"><span class="pc-coach"><span class="pc-dot" aria-hidden="true"></span>'+esc(t('pgai.title'))+'</span><span class="pc-tools">'+aihTools('progress',c)+(c.messages.length?'<button type="button" class="linkbtn pc-subtle" data-act="pgAiReset">'+esc(t('wiz.startOver'))+'</button>':'')+AIReport.btn('progressAi')+'</span></div>'+
  '<div class="pgai-disc" role="note">'+esc(t('pgai.disclaimer'))+'</div>'+
  '<div class="pc-log" id="pcLog" role="log" aria-live="polite" aria-label="'+tA('pgai.title')+'">'+
   '<div class="pc-msg pc-ai" dir="auto">'+esc(welcome)+'</div>'+aihNotice('progress',c)+
   c.messages.map(m=>'<div class="pc-msg '+(m.role==='user'?'pc-user':'pc-ai')+'" dir="auto">'+esc(aihContent(m))+'</div>'+(m.role==='assistant'?'<p class="cn-disclaimer pc-disclaimer">'+esc(t("pgai.disclaimer"))+'</p>':'')).join('')+
   loading+
   preview+
   undoBar+
   (c.error?'<div class="pc-error warn-txt" role="alert">'+esc(c.error)+'</div>':'')+
   (!c.error&&pre?'<div class="pc-error warn-txt">'+esc(pcError(pre))+'</div>':'')+
   (typeof pgAiChipsHTML==='function'?pgAiChipsHTML(c):'')+
  '</div>'+
  '<div class="pc-bottom">'+
   '<div class="pc-quota" id="pcQuota">'+pcQuotaHTML(c)+'</div>'+
   (hasPlan&&!c.preview&&!c.applied&&(c.canAdjust||c.messages.some(m=>m.role==='user'))?'<button type="button" class="btn acc full pc-build'+(c.busy==='adjust'?' busy':'')+'" data-act="pgAiAdjust"'+(c.busy||(pcQuota(c)&&pcQuota(c).build.remaining<=0)?' disabled':'')+(c.busy==='adjust'?' aria-busy="true" aria-label="'+tA('wiz.building')+'">'+aiDots('sm'):'>'+esc(t('pgai.previewBtn')))+'</button>':'')+
   '<form class="pc-compose" id="pgAiForm" autocomplete="off">'+
    '<textarea id="pgAiInput" rows="1" maxlength="1500" autocomplete="off" enterkeyhint="'+(kbMobile()?'enter':'send')+'" dir="auto" aria-label="'+tA('pgai.placeholder')+'" placeholder="'+tA('pgai.placeholder')+'">\n'+esc(c.text)+'</textarea>'+
    '<button type="submit" class="btn acc pc-send"'+(c.busy||(pcQuota(c)&&pcQuota(c).chat.remaining<=0)?' disabled':'')+'>'+esc(t('pc.send'))+'</button>'+
   '</form>'+
  '</div>'+
 '</div>';
};
TITLES.planChat='pc.title';TITLES.planChatPreview='pb.preview';TITLES.progressAi='pgai.title';
ROOT.planChat='plans';ROOT.planChatPreview='plans';ROOT.progressAi='history';
