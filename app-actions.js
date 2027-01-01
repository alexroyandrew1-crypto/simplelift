// Button handlers and the input listeners.
'use strict';
const ACT={
 legalDoc:b=>{if($('#gateChk')){gateRemember();gate.open=true}go('legal',{doc:b.dataset.doc})},
 gateBack:()=>{gate.doc=null;if(stack.length)back();else{route={v:'home',p:{}};afterNav()}},
 gateYes:()=>{if(!gateBoth()){gateRemember();gate.msg=t('lg.tick');render();return}
   localStorage.setItem(TERMS_KEY,JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));gate={doc:null,msg:'',chk:false,age:false,open:false};render()},
 gateNo:()=>{gate.msg=t('lg.declined');render()},
 resume:()=>go('session'),start:b=>startWorkout(+b.dataset.i),
 goPlans:()=>tab('plans'),goToday:()=>tab('home'),goHistory:()=>tab('history'),goSettings:()=>tab('settings'),
 newPlan:()=>{openDraft(blankPlan());draft._new=1;go('editor')},
 edit:b=>{openDraft(clone(Store.plan(b.dataset.id)));go('editor')},
 dup:b=>{const p=clone(Store.plan(b.dataset.id));p.id=Store.uid();p.name=t('plans.copyName',{name:p.name});p.days.forEach(d=>{d.id=Store.uid()});
   const save=discarded=>{Store.upsertPlan(p);toast(t('plans.copied'));if(discarded){stack=[];go('home',{},false)}else render()};
   return db().activePlanId?save(false):withPlanSwitchConfirm(p.id,save)},
 activate:b=>{const id=b.dataset.id;if(!Store.plan(id))return;
   return withPlanSwitchConfirm(id,discarded=>{if(!Store.plan(id))return;Store.setActive(id);toast(t('plans.following'));
    if(discarded){stack=[];go('home',{},false)}else render()})},
 delPlan:async b=>{const id=b.dataset.id,p=Store.plan(id);if(await ask(t('plans.delQ'),t('plans.delMsg',{name:p?p.name:''}),t('plans.del'),'bad')){
   const deletingActive=db().activePlanId===id,a=db().active;
   const next=deletingActive?(db().plans.find(x=>x.id!==id)?.id||null):db().activePlanId;
   let discarded=false;
   if(a&&(deletingActive||a.planId===id)&&a.planId!==next){if(!await confirmSwitchPlan(next))return;discarded=true}
   Store.deletePlan(id);toast(t('plans.deleted'));if(discarded){stack=[];go('home',{},false)}else render()}},
 openDay:b=>go('day',{i:+b.dataset.i}),
 dayUp:b=>{swap(draft.days,+b.dataset.i,+b.dataset.i-1);render()},dayDown:b=>{swap(draft.days,+b.dataset.i,+b.dataset.i+1);render()},
 addDay:()=>{draft.days.push({id:Store.uid(),name:t('dayN',{n:draft.days.filter(d=>!d.rest).length+1}),rest:false,exercises:[newEx()]});go('day',{i:draft.days.length-1})},
 addRest:()=>{draft.days.push({id:Store.uid(),name:t('rest'),rest:true,exercises:[]});render()},
 // v48 builder
 tplSet:b=>{const k=b.dataset.k,v=b.dataset.v,T=tplOf(draft);
   if(k==='split'&&TPL_SPLITS.includes(v))T.split=v;else if(k==='days')T.days=Math.max(2,Math.min(7,+v||3));
   else if(k==='schedule'&&(v==='week'||v==='rotate'))T.schedule=v;else return;draft._tpl=T;draft._tplOpen=1;render()},
 tplFill:async()=>{const T=tplOf(draft);
   if(draft.days.some(d=>d.exercises.some(e=>e.name.trim()))&&!await ask(t('tpl.replaceQ'),t('tpl.replaceMsg'),t('tpl.fill'),'acc'))return;
   const pl=rulePlan({goal:'muscle',experience:liftExperience(),split:T.split,days:T.days,schedule:T.schedule,minutes:45,equipment:['full'],intensity:T.style||'auto',focus:[],injuries:''});
   draft.days=pl.days;draft.schedule=pl.schedule;draft._tplDone=1;draft._tplOpen=0;
   if(!draft.name.trim()||draft.name===t('ed.namePh'))draft.name=t('o.split.'+T.split)+' · '+t('sum.lift',{n:T.days});
   render();toast(t('tpl.filled'))},
 repAll:b=>{const v=b.dataset.v,r=REP_STYLES[v];if(!r)return;let n=0;
   draft.days.forEach(d=>{if(d.rest)return;d.exercises.forEach(e=>{if(/plank/i.test(e.name))return;e.repMin=r[0];e.repMax=r[1];n++})});
   draft._tpl=Object.assign(tplOf(draft),{style:v});draft._tplOpen=1;render();toast(t('tpl.repsDone',{n}))},
 savePlan:()=>{if(typeof Paywall!=='undefined'&&Paywall&&Paywall.gateSave())return;if(!draft.name.trim())draft.name=t('ed.namePh');tidyDays(draft);draft.schedule=autoSchedule(draft);draft.days.forEach(d=>d.exercises=d.exercises.filter(e=>e.name.trim()));autoRests(draft);
   if(!draft.days.length){toast(t('ed.oneDay'));return}
   const d=draft,commit=()=>{
   const isNew=draft._new;if(draft._flow){flowSet(draft._flow==='ai'?{ai:null,at:null}:{paste:null,at:null});if(draft._flow==='ai')ai=null}delete draft._flow;delete draft._new;delete draft._issues;delete draft._cr;delete draft._ai;delete draft._tpl;delete draft._tplDone;delete draft._tplOpen;if(draft._planChat){delete draft._planChat;if(planChat&&draft._aihId&&planChat.chatId===draft._aihId){aihFeedback(planChat,'applied');planChat=aihFresh('plan',planChat)}else if(planChat&&!draft._aihId)planChat=null}Store.upsertPlan(draft);if(isNew)Store.setActive(draft.id);draftSnap=snap(draft);
   toast(t('ed.saved'));stack=[];go(isNew?'home':'plans',{},false)
   };
   if(!d._new&&db().activePlanId)return commit();
   return withPlanSwitchConfirm(d.id,()=>{if(draft!==d)return;commit()});
 },
 toggleRest:()=>{const d=draft.days[route.p.i];d.rest=!d.rest;if(!d.rest) if(!d.exercises.length)d.exercises.push(newEx());render()},
 exAdd:()=>{draft.days[route.p.i].exercises.push(newEx());render();const ins=document.querySelectorAll('[data-ac]');ins[ins.length-1]?.focus()},
 exDel:b=>{draft.days[route.p.i].exercises.splice(+b.dataset.j,1);render()},
 exUp:b=>{swap(draft.days[route.p.i].exercises,+b.dataset.j,+b.dataset.j-1);render()},exDown:b=>{swap(draft.days[route.p.i].exercises,+b.dataset.j,+b.dataset.j+1);render()},
 // In "Edit day" opened from Today, duplicate/delete save straight away (the same as Save day), so nothing is lost.
 dayDup:()=>{const i=route.p.i,d=clone(draft.days[i]);d.id=Store.uid();d.name=t('day.copyName',{name:d.name});d.exercises.forEach(e=>e.id=Store.uid());draft.days.splice(i+1,0,d);
   if(route.p.direct){commitDay(i+1);toast(t('day.duped'))}else pop()},
 dayDel:async()=>{const i=route.p.i;if(route.p.direct&&draft.days.length===1){toast(t('day.needOne'));return}
   if(!await ask(t('day.delQ'),t('day.delMsg',{name:draft.days[i].name}),t('day.del'),'bad'))return;
   draft.days.splice(i,1);if(route.p.direct){commitDay(Math.max(0,i-1));toast(t('day.deleted'))}else pop()},
 back:()=>back(),
 selDay:b=>selectHomeDay(+b.dataset.i),
 editDay:b=>{openDraft(clone(Store.activePlan()));go('day',{i:+b.dataset.i,direct:1})},
 setColor:b=>{draft.days[route.p.i].color=b.dataset.c;render()},
 colorAll:()=>{const c=dayColor(draft.days[route.p.i]);draft.days.forEach(d=>d.color=c);toast(t('day.colourAllDone'))},
 saveDay:()=>{commitDay(route.p.i);toast(t('day.saved'))},
 rateApp:()=>rateApp(),
 shareApp:()=>shareApp(),
 setSec:b=>{if(!SET_SECS[b.dataset.sec])return;go('settings',{sec:b.dataset.sec})},
 bgBlue:()=>{setBg({kind:'blue'});render()},
 bgNone:()=>{setBg({kind:'none'});render()},
 bgPreset:b=>{setBg({kind:'preset',id:b.dataset.id});render()},
 bgPhoto:()=>{const f=$('#bgFile');f.value='';f.onchange=async()=>{try{const u=await loadBgFile(f.files[0]);try{localStorage.setItem(BG_KEY,u)}catch(e){throw new Error(t('err.noSpace'))}setBg({kind:'custom'});toast(t('set.bgSet'));render()}catch(e){toast(errMsg(e),'err')}};f.click()},
 paste:()=>go('paste',{text:flowGet().paste||''}),
 sessMenu:async()=>{const a=db().active;if(!a)return;const v=await sheet({title:t('s.options'),actions:[...(WATCH_ENABLED?[{v:'pair',label:t('watch.pair')}]:[]),{v:'discard',label:t('s.discard'),cls:'bad'},{v:null,label:t('close')}]});
   if(v==='pair'&&WATCH_ENABLED)go('pair');
   else if(v==='discard'&&await ask(t('s.discardQ'),t('s.discardMsg'),t('s.discard'),'bad',t('fin.keep'))){if(typeof Live!=='undefined')Live.drop();endSession();toast(t('s.discarded'));tab('home')}},
 finish:()=>finishFlow(),
 sessAddEx:()=>sessAddExFlow(),
 // Save to plan: flip the chip in place (no redraw, so nothing flashes)
 sxSaveT:b=>{sxSavePlan=!sxSavePlan;b.classList.toggle('on',sxSavePlan);b.setAttribute('aria-pressed',String(sxSavePlan));b.textContent=sxSavePlan?t('on'):t('off')},
 // v22: Today's empty screen also opens sign-in / sign-up; after signing in we return to Today (sync pulls the account's data)
 account:b=>{if(route.v!=='account')authFrom=b.dataset.from||'';go('account',{mode:b.dataset.mode||'in'},route.v!=='account')},
 acSubmit:async b=>{const e=$('#acEmail').value.trim(),p=$('#acPw').value,n=$('#acNote'),pw=$('#acPw');
   const fail=msg=>{if(n)n.textContent=msg;if(pw)pw.setAttribute('aria-invalid','true')};
   if(!e||!p){fail(t('ac.needBoth'));return}
   b.disabled=true;b.textContent=t('working');try{const j=await Sync.signIn(b.dataset.mode,e,p);
     if(j.verified===false){go('account',{mode:'verify',note:j.mailError?Sync.msg({error:j.mailError}):''},false);return}
     toast(t('ac.signedIn'));stack=[];tab(authFrom==='home'?'home':'settings')}catch(x){fail(errMsg(x));b.disabled=false;b.textContent=b.dataset.mode==='up'?t('ac.create'):t('ac.signIn')}},
 acVerify:async b=>{const c=($('#acCode').value||'').replace(/\D/g,'');if(c.length!==6){$('#acNote').textContent=t('ac.need6');return}
   b.disabled=true;b.textContent=t('ac.checking');try{await Sync.verify(c);toast(t('ac.verified'));stack=[];tab(authFrom==='home'?'home':'settings')}catch(x){$('#acNote').textContent=x.message;b.disabled=false;b.textContent=t('ac.verify')}},
 acResend:async b=>{b.disabled=true;try{await Sync.resend();$('#acNote').textContent=t('ac.newCode')}catch(x){$('#acNote').textContent=x.status===429?t('ac.wait5'):x.message}setTimeout(()=>{b.disabled=false},60000)},
 acForgotGo:b=>{const e=$('#acEmail');go('account',{mode:'forgot',email:e?e.value.trim():''},false)},
 acForgot:async b=>{const el=$('#acEmail'),e=(el?el.value:b.dataset.email||'').trim();if(!e){$('#acNote').textContent=t('ac.needEmail');return}
   b.disabled=true;try{await Sync.forgot(e);go('account',{mode:'reset',email:e,note:route.p.mode==='reset'?t('ac.newCodeIf'):''},false)}catch(x){const n=$('#acNote');if(n)n.textContent=x.status===429?t('ac.wait'):x.message;b.disabled=false}},
 acReset:async b=>{const c=($('#acCode').value||'').replace(/\D/g,''),p=$('#acPw').value,n=$('#acNote');if(c.length!==6){n.textContent=t('ac.need6');return}
   if(p.length<8){n.textContent=t('ac.pwShort');return}
   b.disabled=true;b.textContent=t('saving');try{await Sync.reset(b.dataset.email,c,p);toast(t('ac.pwChanged'));stack=[];tab('settings')}catch(x){n.textContent=x.message;b.disabled=false;b.textContent=t('ac.saveNew')}},
 acOut:async()=>{if(!await ask(t('ac.outQ'),t('ac.outMsg'),t('ac.signOut')))return;await Sync.signOut();stack=[];tab('home')},
 delAcct:async()=>{
   const noPw=Sync.a.hasPassword===false; // Google-only account: no password to ask for
   const v=await sheet({title:t('del.title'),msg:t('del.msg'),
     html:`<div class="del-sub-warn"><div class="del-sub-txt">${t('del.subWarn')}</div><button type="button" class="btn sm mt2" data-act="manageSub">${t('set.manageSub')}</button></div>`+(noPw?'':`<label for="dPw">${t('del.pw')}</label><input id="dPw" name="pw" type="password" autocomplete="current-password">`)+`
       <label for="dCf">${t('del.type')}</label><input id="dCf" name="cf" autocomplete="off" autocapitalize="characters" spellcheck="false">`,
     actions:[{v:'del',label:t('del.btn'),cls:'bad',run:async o=>{const pw=noPw?'':o.querySelector('#dPw').value,cf=o.querySelector('#dCf').value;
       if(cf.trim().toUpperCase()!=='DELETE')return t('del.typeErr');if(!noPw&&!pw)return t('del.pwErr');
       try{await Sync.deleteAccount(pw,'DELETE');return true}catch(x){return errMsg(x)}}},{v:null,label:t('cancel')}]});
   if(v!=='del')return;await wipeLocalAppData();stack=[];route={v:'settings',p:{}};render();
   toast(t('del.doneWipe'))},
 pair:()=>go('pair'),
 pairType:b=>{const spec=watchType(b.dataset.v);if(!spec||!spec.ready)return;go('pair',{type:spec.id})},
 pairShowCode:()=>{go('pair',{type:route.p.type,code:1});const i=$('#pairIn');if(i)i.focus()},
 pairClaim:async b=>{const c=(($('#pairIn')||{}).value||'').replace(/\D/g,'');const n=$('#pairNote');
   if(navigator.onLine===false){if(n)n.textContent=t('pair.needNet');return}
   if(c.length!==6){if(n)n.textContent=t('pair.need6');return}
   b.disabled=true;try{await Sync.pairClaim(c);toast(t('pair.ok'));Sync.watchList=null;pop()}catch(x){if(n)n.textContent=pairErr(x);b.disabled=false}},
 watchSettings:()=>{watchSet=null;go('watchSettings')},
 wsRetry:()=>{watchSet=null;render()},
 wsToggle:b=>{if(!watchSet||watchSet.state==='save'||!watchSet.settings)return;const k=b.dataset.k;if(!WS_KEYS.includes(k))return;
   pushWatchSettings(Object.assign({},watchSet.settings,{[k]:!watchSet.settings[k]}))},
 wsAlert:b=>{if(!watchSet||watchSet.state==='save'||!watchSet.settings)return;const n=+b.dataset.v;if(n!==0&&n!==1&&n!==2||watchSet.settings.restAlert===n)return;
   pushWatchSettings(Object.assign({},watchSet.settings,{restAlert:n}))},
 watchRm:async b=>{if(!await ask(t('watch.rmQ'),t('watch.rmMsg',{name:b.dataset.name||t('watch.unnamed')}),t('watch.remove'),'bad'))return;
   try{await Sync.removeWatch(b.dataset.id);toast(t('watch.removed'));Sync.watchList=null;render()}catch(x){toast(x.message,'err')}},
 watch:b=>go('watch',{i:+b.dataset.i,planId:Store.activePlan()?.id}),
 watchCopy:async()=>{const ta=$('#watchCode');ta.focus();ta.select();let ok=false;try{await navigator.clipboard.writeText(ta.value);ok=true}catch(e){try{ok=document.execCommand('copy')}catch(_){}}toast(ok?t('w.copied'):t('w.selected'))},
 watchImport:async()=>{const r=parseResult($('#watchRes').value);if(!r){toast(t('w.badCode'),'err');return}
   try{const o=applyResult(r);await info(t('w.imported'),o.msg);stack=[];if(o.mode==='live')go('session',{},false);else go('history',{},false)}catch(e){info(t('w.importFail'),errMsg(e))}},
 chooser:()=>go('chooser'),
 ocrCancel:()=>{if(picCtl)picCtl.abort()},
 pickPic:()=>{const f=$('#picFile');f.value='';f.onchange=()=>f.files.length&&addPics(f.files);f.click()},
 takePic:()=>{const f=$('#camFile');f.value='';f.onchange=()=>f.files[0]&&addPics(f.files);f.click()},
 rmPic:b=>{const p=picTray.splice(+b.dataset.i,1)[0];if(p)URL.revokeObjectURL(p.url);refreshTray()},
 readPics:()=>{if(!picTray.length)return;const fs=picTray.map(p=>p.file);clearTray();runOCR(fs)},
 applyCR:async()=>{const t=$('#crText').value;if(!t.trim()){toast(window.t('cr.typeFirst'));return}const r=await applyChangeRequest(draft,t);
   const keep={_new:draft._new,_issues:draft._issues,_ai:draft._ai};draft=Object.assign(r.plan,keep);draft._cr={changes:r.changes,notUnderstood:r.notUnderstood};render();
   setTimeout(()=>document.querySelector('#crText')?.closest('details').scrollIntoView({block:'start'}),30)},
 parse:async b=>{const t=$('#pasteText').value;if(!t.trim()){toast(window.t('p.first'));return}route.p.text=t;
   const prev=b.innerHTML;b.disabled=true;b.classList.add('ai-busy');b.setAttribute('aria-busy','true');b.setAttribute('aria-label',window.t('working'));b.innerHTML=aiDots('sm');const r=await parseTextPlan(t);b.disabled=false;b.innerHTML=prev;b.classList.remove('ai-busy');b.removeAttribute('aria-busy');b.removeAttribute('aria-label');if(!r.plan.days.length){info(window.t('p.noneTitle'),window.t('p.noneMsg'));return}
   openDraft(r.plan);draft._new=1;draft._ai=lastAI;draft._issues=issuesOf(r);draft._flow='paste';go('editor')},
 ai:()=>{const f=flowGet();ai=f.ai&&f.ai.a?{step:Math.min(+f.ai.step||0,AI_STEPS.length),a:f.ai.a}:freshAI();go('ai')},
 flowRestart:async b=>{const isAI=b.dataset.f==='ai';if(!await ask(t('wiz.startOver'),t('wiz.startOverMsg'),t('wiz.startOver'),'bad',t('cancel')))return;
   if(isAI){if(ai&&ai.ctl)ai.ctl.abort();ai=freshAI();flowSet({ai:null})}else{route.p.text='';clearTray();flowSet({paste:null})}render();scrollTo(0,0)},
 aiPick:async b=>{const st0=AI_STEPS[ai.step],s=st0.extras&&b.dataset.k?st0.extras.find(x=>x.key===b.dataset.k):st0;let v=b.dataset.v;if(typeof s.opts[0][0]==='number')v=+v;
   if(s.multi){let arr=ai.a[s.key];if(!Array.isArray(arr))arr=arr?[arr]:[];if(v==='none')arr=[];else{arr=arr.includes(v)?arr.filter(x=>x!==v):[...arr,v];if(s.key==='focus'&&arr.length>3)arr.shift()}
     // v48 equipment: Full gym already covers the rest, so it is either/or with the single kits
     if(s.key==='equipment'&&arr.length>1)arr=v==='full'&&arr.includes('full')?['full']:arr.filter(x=>x!=='full');
     ai.a[s.key]=arr;render();return}
   if(s.custom){ai.a[s.key]=v;if(s.key==='days'&&Array.isArray(ai.a.weekdays)&&ai.a.weekdays.length>v)ai.a.weekdays=ai.a.weekdays.slice(-v);render();return}
   ai.a[s.key]=v;render()}, // v50: a tap only selects; Next is the only thing that advances
 // v48: extra controls on the days step (weekdays / rotate).
 aiSet:b=>{const k=b.dataset.k,v=b.dataset.v,a=ai.a;
   if(k==='schedule'&&(v==='week'||v==='rotate'))a.schedule=v;
   else if(k==='weekday'){const i=+v,n=+a.days||7;let w=Array.isArray(a.weekdays)?a.weekdays.slice():[];w=w.includes(i)?w.filter(x=>x!==i):[...w,i];if(w.length>n)w.shift();a.weekdays=w}
   else return;
   render()},
 aiPrev:async b=>{if(ai.busy)return;const tx=$('#aiText');if(tx&&AI_STEPS[ai.step])ai.a[AI_STEPS[ai.step].extras?'injuries':AI_STEPS[ai.step].key]=tx.value;ai.msg='';
   if(!ai.step){ // the Cancel button on step 1 leaves the whole flow: ask only if something was entered
     if(b&&aiHasAnswers()){if(!await ask(t('guard.title'),t('wiz.leaveMsg'),t('guard.discard'),'bad',t('guard.keep')))return;ai=freshAI();flowSet({ai:null})}
     else if(b){flowSet({ai:null})}
     pop();return}
   ai.step--;render();scrollTo(0,0)},
 aiNext:()=>{const S=AI_STEPS,st=S[ai.step];if(!st)return;const tx=$('#aiText');if(tx)ai.a[st.extras?'injuries':st.key]=tx.value;
   if(!st.opt&&!st.multi&&!st.text&&ai.a[st.key]==null){toast(t('wiz.pick'));return}
   if(st.key==='equipment'&&!aiEquip(ai.a).length){toast(t('wiz.pickEq'));return}
   if(st.key==='days'&&ai.a.schedule!=='rotate'&&Array.isArray(ai.a.weekdays)&&ai.a.weekdays.length&&ai.a.weekdays.length!==+ai.a.days){toast(t('wiz.pickN',{n:+ai.a.days}));return}
   ai.step++;ai.msg='';render();scrollTo(0,0)},
 aiQuick:()=>{if(ai.busy)return;ai.msg='';rememberExperience();openDraft(rulePlan(ai.a));draft._new=1;draft._flow='ai';go('editor');toast(t('wiz.readyQuick'))},
 aiBuild:async()=>{if(ai.busy)return;
   const why=aiPrecheck();if(why){ai.msg=t('wiz.why.'+(['paid','none','offline','verify'].includes(why)?why:'signin'));render();return}
   rememberExperience();const ctl=new AbortController();ai.ctl=ctl;ai.busy=true;ai.msg='';render();
   const p=await generatePlan(ai.a,{signal:ctl.signal});if(ai.ctl!==ctl||ctl.signal.aborted)return; // cancelled
   ai.busy=false;ai.ctl=null;openDraft(p);draft._new=1;draft._ai=lastAI;draft._flow='ai';go('editor');
   toast(lastAI&&lastAI.ai?t('wiz.readyAI'):lastAI&&lastAI.note?lastAI.note:t('wiz.readyBuiltin'))},
 aiCancel:()=>{if(ai.ctl)ai.ctl.abort();ai.ctl=null;ai.busy=false;ai.msg='';render();toast(t('cancelled'))},
 stp:(b,e,mult=1)=>{if(e&&e.type==='click'&&holdUntil>Date.now())return; // pointer already handled it
   noteFocus(+b.dataset.j);const s=db().active.exercises[+b.dataset.j].sets[+b.dataset.k],f=b.dataset.f,d=+b.dataset.d;
   const inc=(f==='w'?(U()==='kg'?2.5:5):1)*mult;const cur=f==='w'?fmtW(+s[f]||0):(+s[f]||0);s[f]=Math.max(0,Math.round((cur+d*inc)*10)/10);Store.save();
   b.parentNode.querySelector('input').value=s[f];if(f==='w'){s.ws='m';b.parentNode.querySelector('input').classList.remove('sugw');cascadeW(+b.dataset.j,+b.dataset.k);Store.save()}if(typeof Live!=='undefined')Live.schedule()},
 setDone:b=>{noteFocus(+b.dataset.j);const e=db().active.exercises[+b.dataset.j],s=e.sets[+b.dataset.k];s.done=!s.done;if(s.done&&s.ws==='s')s.ws='m';Store.save();render();if(s.done)startTimer(e.rest,+b.dataset.j);if(s.done&&e.sets.every(x=>x.done))setTimeout(()=>autoNext(+b.dataset.j),AUTO_NEXT_MS);if(typeof Live!=='undefined')Live.push()},
 exDone:b=>{const j=+b.dataset.j,a=db().active;if(!a)return;const ae=document.activeElement;if(ae&&ae.dataset&&ae.dataset.bind)ae.dispatchEvent(new Event('input',{bubbles:true}));
   noteFocus(j);const e=a.exercises[j];if(!e)return;const all=e.sets.every(s=>s.done);
   if(all){e.sets.forEach(s=>{s.done=false});stopTimer();Store.save();render();if(typeof Live!=='undefined')Live.push();return}
   e.sets.forEach(s=>{if(s.w===''||s.w==null)s.w=0;if(s.r===''||s.r==null)s.r=+e.repMin||8;s.done=true;if(s.ws==='s')s.ws='m'});
   Store.save();render();setTimeout(()=>autoNext(j),AUTO_NEXT_MS);if(typeof Live!=='undefined')Live.push()},
 restGo:b=>{const e=db().active&&db().active.exercises[+b.dataset.j];if(!e)return;startTimer(+e.rest|| (typeof DEFAULT_REST_SEC==='number'?DEFAULT_REST_SEC:120),+b.dataset.j);if(typeof Live!=='undefined')Live.push()},
 exHowTo:(b,e)=>{if(!e||e.defaultPrevented||e.button>0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
   if(typeof isNativeApp==='function'&&isNativeApp()){e.preventDefault();location.href=b.href}}, // app: hand the search to the phone browser, keep the workout
 restEdit:async b=>{const a=db().active,e=a&&a.exercises[+b.dataset.j];if(!e)return;
   const cur=Math.max(0,Math.round(+e.rest||0)),min=Math.floor(cur/60),sec=cur%60;
   const v=await sheet({title:t('s.editRest'),msg:t('s.repsRest',{reps:repTxt(e),rest:restTxt(e.rest)}),
     html:`<div class="timepick"><div><label for="restMin">${t('s.restMin')}</label><input id="restMin" name="min" type="number" inputmode="numeric" min="0" max="${REST_MAX_MIN}" value="${min}"></div><div class="colon" aria-hidden="true">:</div><div><label for="restSec">${t('s.restSecPart')}</label><input id="restSec" name="sec" type="number" inputmode="numeric" min="0" max="59" value="${String(sec).padStart(2,'0')}"></div></div>`,
     actions:[{v:'save',label:t('s.restSave'),cls:'acc',run:o=>{const p=parseRestTime(o.querySelector('#restMin').value,o.querySelector('#restSec').value);if(!p.ok)return t('s.restBad');saveExerciseRest(a,e,p.sec);return true}},{v:null,label:t('cancel')}]});
   if(v==='save'){toast(t('s.restSaved'));render();if(typeof Live!=='undefined')Live.push()}},
 checkMode:b=>setCheckMode(b.dataset.v),
 setAdd:b=>{const e=db().active.exercises[+b.dataset.j],l=e.sets[e.sets.length-1];e.sets.push({w:l.w,r:l.r,done:false,ws:l.ws==='s'?'s':'c'});Store.save();render();if(typeof Live!=='undefined')Live.push()},
 setDel:b=>{db().active.exercises[+b.dataset.j].sets.pop();Store.save();render();if(typeof Live!=='undefined')Live.push()},
 t15:b=>{const row=timerRow(b&&b.dataset&&b.dataset.j!==''&&b.dataset.j!=null?+b.dataset.j:null);if(!row)return;row.end+=15000;row.total=(+row.total||0)+15000;saveRest();renderTimer();if(typeof Live!=='undefined')Live.push()},tskip:b=>{const row=timerRow(b&&b.dataset&&b.dataset.j!==''&&b.dataset.j!=null?+b.dataset.j:null);if(!row)return;skipTimer(row);if(typeof Live!=='undefined')Live.push()},
 trackKind:b=>{route.p={kind:b.dataset.v==='workouts'?'workouts':'exercises'};render()},
 openDayPicker:()=>{const act=activePlanDayNames(),days=activePlanFirst(planDayNames(),act),p=trackPrefs();
   const rows=days.map(n=>{const on=p.days.some(d=>d.toLowerCase()===n.toLowerCase()),inp=inActivePlan(n,act);
     return `<button type="button" class="h-pick-row ${on?'on':''}" data-act="trackDay" data-name="${esc(n)}" aria-pressed="${on}"><span class="h-pick-name"><span>${esc(n)}</span>${inp?`<span class="h-pick-active">${esc(t('h.activeInPlan'))}</span>`:''}</span><span class="h-pick-chk" aria-hidden="true">${on?'✓':''}</span></button>`}).join('');
   sheet({title:t('h.chooseWorkouts'),msg:t('h.pickDays'),html:`<div class="h-pick-list">${rows||`<div class="mut">${t('h.noPlanEx')}</div>`}</div>`,actions:[{v:'done',label:t('done'),cls:'acc'}]})},
 openExPicker:()=>{const act=activePlanExerciseNames(),all=activePlanFirst(planExerciseNames(),act),p=trackPrefs();
   const rows=all.map(n=>{const on=p.exercises.some(x=>x.toLowerCase()===n.toLowerCase()),inp=inActivePlan(n,act);
     return `<button type="button" class="h-pick-row ${on?'on':''}" data-act="trackEx" data-name="${esc(n)}" aria-pressed="${on}"><span class="h-pick-name"><span>${esc(I18N.exName(n))}</span>${inp?`<span class="h-pick-active">${esc(t('h.activeInPlan'))}</span>`:''}</span><span class="h-pick-chk" aria-hidden="true">${on?'✓':''}</span></button>`}).join('');
   sheet({title:t('h.chooseExercises'),msg:t('h.pickExercises'),html:`<div class="h-pick-list">${rows||`<div class="mut">${t('h.noPlanEx')}</div>`}</div>`,actions:[{v:'done',label:t('done'),cls:'acc'}]})},
 trackDay:b=>{const name=b.dataset.name||'',p=trackPrefs(),on=p.days.some(d=>d.toLowerCase()===name.toLowerCase()),next=!on;
   saveTrack({days:on?p.days.filter(d=>d.toLowerCase()!==name.toLowerCase()):p.days.concat(name),exercises:p.exercises});
   b.classList.toggle('on',next);b.setAttribute('aria-pressed',String(next));const c=b.querySelector('.h-pick-chk');if(c)c.textContent=next?'✓':'';render()},
 trackEx:b=>{const name=b.dataset.name||'',p=trackPrefs(),on=p.exercises.some(d=>d.toLowerCase()===name.toLowerCase()),next=!on;
   saveTrack({days:p.days,exercises:on?p.exercises.filter(d=>d.toLowerCase()!==name.toLowerCase()):p.exercises.concat(name)});
   b.classList.toggle('on',next);b.setAttribute('aria-pressed',String(next));const c=b.querySelector('.h-pick-chk');if(c)c.textContent=next?'✓':'';render()},
 openTrack:b=>go('history',{kind:'exercises',ex:b.dataset.name||''}),
 openHist:b=>go('hist',{id:b.dataset.id}),
 delHist:async b=>{if(await ask(t('h.delQ'),t('h.delMsg'),t('h.delBtn'),'bad')){Store.deleteHistory(b.dataset.id);toast(t('h.deleted'));pop()}},
 copyW:()=>{db().settings.copyWeight=db().settings.copyWeight===false;Store.save();render()},
 keepAwake:()=>{db().settings.keepAwake=db().settings.keepAwake===false;Store.save();KeepAwake.sync(true);render()},
 units:b=>{const to=b.dataset.v,from=U();if(to&&to!==from){try{convertAllUnits(from,to)}catch(e){toast(errMsg(e),'err');return}db().settings.units=to;db().settings.unitsChosen=true;Store.save()}else if(to){db().settings.units=to;db().settings.unitsChosen=true;Store.save()}render()},
 syncNow:async b=>{if(navigator.onLine===false){toast(t('sy.offline'));updateNet();return}
   if(Sync.wifiBlocked()){toast(t('sy.wifiWait'));updateNet();return}
   b.disabled=true;b.textContent=t('acc.syncing');try{await Sync.now()}catch(e){}render()},
 wifiOnly:()=>{db().settings.syncWifiOnly=!db().settings.syncWifiOnly;Store.save();if(!db().settings.syncWifiOnly)Sync.soon(300);updateNet();render()},
 nagLater:()=>{db().settings.nagAt=Date.now();Store.save();render();toast(t('nag.ok'))},
 manageSub:()=>{if(typeof Paywall!=='undefined'&&Paywall&&Paywall.manage)Paywall.manage();else window.open('https://play.google.com/store/account/subscriptions?package=app.simplelift','_blank','noopener')},
 restoreSub:()=>{if(typeof Paywall!=='undefined'&&Paywall&&Paywall.restorePurchases)Paywall.restorePurchases()},
 errExport:()=>{const blob=new Blob([Errors.exportJSON()],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`simplelift-errors-${new Date().toISOString().slice(0,10)}.json`;a.click()},
 errClear:()=>{Errors.clear();toast(t('errlog.cleared'));render()},
 export:()=>{const blob=new Blob([Store.exportJSON()],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`simplelift-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();
   db().settings.backupAt=Date.now();Store.save();if(route.v==='home')render();toast(t('set.exported'))},
 import:async()=>{if(!await ask(t('rs.q'),t('rs.msg')+(Sync.on()?' '+t('rs.merge'):'')+' '+t('rs.first'),t('rs.choose'),'acc'))return;
   const f=$('#file');f.value='';f.onchange=()=>{if(!f.files[0])return;const r=new FileReader();r.onload=()=>{try{stopTimer();Store.importJSON(r.result);if(db().active)clearSessionMarker();else markSessionCleared();applyBg();toast(t('rs.done'));I18N.applyDoc();tab('home')}catch(e){info(t('rs.fail'),errMsg(e))}};r.readAsText(f.files[0])};f.click()},
 reset:async()=>{
   if(!Sync.on()){if(await ask(t('rst.q'),t('rst.msg'),t('rst.erase'),'bad')){localReset();tab('home');toast(t('rst.done'))}return}
   const v=await sheet({title:t('rst.q'),msg:t('rst.cloudMsg',{email:Sync.a.email||t('rst.yourAcct')}),
     actions:[{v:'all',label:t('rst.all'),cls:'bad'},{v:'local',label:t('rst.local')},{v:null,label:t('cancel')}]});
   if(v==='all'){endSession();Store.wipeEverywhere();localStorage.removeItem(BG_KEY);applyBg();draft=null;await Sync.now();tab('home');toast(Sync.a.err?t('rst.later'):t('rst.allDone'))}
   else if(v==='local'){await Sync.signOut();localReset();tab('home');toast(t('rst.localDone'))}}
};
function commitDay(sel){tidyDays(draft);draft.schedule=autoSchedule(draft);draft.days.forEach(d=>d.exercises=d.exercises.filter(e=>e.name.trim()));autoRests(draft);Store.upsertPlan(draft);draftSnap=snap(draft);
  pop();if(route.v==='home'){route.p.sel=Math.min(sel,draft.days.length-1);render();scrollTo(0,0)}}
// Press-and-hold on +/- : one step on press, repeat after 350ms every 120ms, faster over time, double step after 3s.
let holdUntil=0,holdT=null;
function holdStop(){if(holdT){clearTimeout(holdT);holdT=null}}
document.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-act="stp"]');if(!b||e.button>0)return;
  e.preventDefault();holdStop();const t0=Date.now();ACT.stp(b,null);holdUntil=Date.now()+1e9;
  const tick=()=>{const el=Date.now()-t0;ACT.stp(b,null,el>3000?2:1);holdT=setTimeout(tick,Math.max(60,120-Math.floor((el-350)/1000)*25))};
  holdT=setTimeout(tick,350)});
['pointerup','pointercancel','pointerleave'].forEach(t=>document.addEventListener(t,e=>{if(holdT||holdUntil>Date.now()){holdStop();holdUntil=Date.now()+400}},true));
document.addEventListener('contextmenu',e=>{if(e.target.closest('[data-act="stp"]'))e.preventDefault()});

/* ---------- v52: swipe between workout days on Today ---------- */
const homeReducedMotion=()=>!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function selectHomeDay(i){
  const plan=Store.activePlan();
  if(route.v!=='home'||!plan||!plan.days[i]){
    route.p.sel=i;render();document.querySelector('.daytab.on')?.scrollIntoView({inline:'center',block:'nearest'});return;
  }
  const before=homeSelectedDay(plan),changed=before!==i;
  route.p.sel=i;render();
  const reduced=homeReducedMotion();
  const pill=document.querySelector('#view .daytab.on');
  if(pill){
    const strip=pill.parentElement,p=pill.getBoundingClientRect(),r=strip.getBoundingClientRect();
    // Scroll only the pill strip, keeping the page where the user was reading.
    strip.scrollBy({left:(p.left+p.width/2)-(r.left+r.width/2),behavior:reduced?'auto':'smooth'});
  }
  if(changed&&!reduced){
    const card=document.querySelector('#view .daycard');
    if(card){
      const rtl=document.documentElement.getAttribute('dir')==='rtl';
      const offset=(i>before?1:-1)*(rtl?-1:1)*28;
      card.style.setProperty('--home-slide',offset+'px');
      card.classList.add('home-day-in');
      card.addEventListener('animationend',e=>{if(e.target===card){card.classList.remove('home-day-in');card.style.removeProperty('--home-slide')}},{once:false});
    }
  }
}
(function(){
  let g=null,suppressClickUntil=0;
  const visible=el=>!!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
  function available(){
    if(route.v!=='home'||!legalOK()||signInNeeded())return false;
    if(document.body.matches('.gated,.paywalled,.need-ack,.need-signin,.kp-open'))return false;
    if([...document.querySelectorAll('.sheet-bg,.sheet,[aria-modal="true"],dialog[open]')].some(visible))return false;
    if(window.visualViewport&&window.visualViewport.scale>1.01)return false;
    const plan=Store.activePlan();
    return !!plan&&plan.days.length>1&&!!$('#view .daycard');
  }
  function begin(target,x,y,id,kind){
    g=null;suppressClickUntil=0;
    if(!available()||!target)return;
    const el=target.nodeType===1?target:target.parentElement;
    if(!el)return;
    const view=$('#view');
    const inView=view.contains(el);
    if(!inView){
      if(el!==document.body&&el!==document.documentElement)return;
      const top=$('#top');if(top&&y<top.getBoundingClientRect().bottom)return;
    }
    if(el.closest('.daytabs,input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="textbox"],[draggable="true"],canvas,#slkp,#top,#tabs'))return;
    for(let n=el;n&&n!==view&&view.contains(n);n=n.parentElement){
      if(n.scrollWidth>n.clientWidth+1){
        const ox=getComputedStyle(n).overflowX;
        if(ox==='auto'||ox==='scroll')return;
      }
    }
    const plan=Store.activePlan();
    g={x,y,id,kind,route,plan:plan.id,sel:homeSelectedDay(plan),scroll:window.scrollY,vertical:false,time:Date.now()};
  }
  function move(x,y){
    if(!g)return;
    const dx=x-g.x,dy=y-g.y;
    // Once the gesture becomes a vertical scroll, leave it to the browser.
    if(Math.abs(dy)>16&&Math.abs(dy)>Math.abs(dx))g.vertical=true;
  }
  function end(x,y){
    const start=g;g=null;
    if(!start||start.vertical||!available())return;
    const plan=Store.activePlan();
    if(route!==start.route||plan.id!==start.plan||homeSelectedDay(plan)!==start.sel)return;
    const dx=x-start.x,dy=y-start.y;
    if(Math.abs(dx)<48||Math.abs(dx)<=Math.abs(dy)*1.4)return;
    if(Math.abs(window.scrollY-start.scroll)>16)return;
    const selection=window.getSelection&&window.getSelection();
    if(selection&&!selection.isCollapsed&&selection.toString().trim())return;
    suppressClickUntil=Date.now()+500;
    const rtl=document.documentElement.getAttribute('dir')==='rtl';
    const forward=rtl?dx>0:dx<0;
    const next=start.sel+(forward?1:-1);
    if(next>=0&&next<plan.days.length)selectHomeDay(next);
  }
  document.addEventListener('touchstart',e=>{
    if(e.touches.length!==1){g=null;return}
    const p=e.touches[0];begin(e.target,p.clientX,p.clientY,p.identifier,'touch');
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!g||g.kind!=='touch')return;
    if(e.touches.length!==1){g=null;return}
    const p=e.touches[0];move(p.clientX,p.clientY);
  },{passive:true});
  document.addEventListener('touchend',e=>{
    if(!g||g.kind!=='touch')return;
    const p=[...e.changedTouches].find(p=>p.identifier===g.id);
    if(p)end(p.clientX,p.clientY);
  },{passive:true});
  document.addEventListener('touchcancel',()=>{if(g&&g.kind==='touch')g=null},{passive:true});
  document.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch')return;
    if(!e.isPrimary||e.button!==0){g=null;return}
    begin(e.target,e.clientX,e.clientY,e.pointerId,'pointer');
  },{passive:true});
  document.addEventListener('pointermove',e=>{
    if(g&&g.kind==='pointer'&&e.pointerId===g.id)move(e.clientX,e.clientY);
  },{passive:true});
  document.addEventListener('pointerup',e=>{
    if(g&&g.kind==='pointer'&&e.pointerId===g.id)end(e.clientX,e.clientY);
  },{passive:true});
  document.addEventListener('pointercancel',e=>{
    if(g&&g.kind==='pointer'&&e.pointerId===g.id)g=null;
  },{passive:true});
  window.addEventListener('click',e=>{
    if(suppressClickUntil&&Date.now()<suppressClickUntil&&e.detail!==0){
      suppressClickUntil=0;e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
})();

document.addEventListener('click',e=>{
  const pick=e.target.closest('[data-pick]');
  if(pick){const j=+pick.dataset.pick,ex=draft.days[route.p.i].exercises[j],L=libFind(pick.dataset.name);ex.name=exJoin(L.name,exAltPart(ex.name)); // v48: keep the alternate
    if(!hasRest(ex.rest)||ex.restAuto){ex.rest=L.rest;ex.restAuto=true}render();return}
  if(!e.target.closest('.ac'))document.querySelectorAll('.aclist').forEach(x=>x.hidden=true);
  const b=e.target.closest('[data-act]');if(b&&!b.disabled&&ACT[b.dataset.act])ACT[b.dataset.act](b,e)});
// v45: remember whether "Review terms and privacy" is open across re-renders (toggle does not bubble, so capture it).
document.addEventListener('toggle',e=>{if(e.target&&e.target.id==='legalBox')gate.open=e.target.open},true);
document.addEventListener('change',e=>{if(e.target.id==='gateChk'||e.target.id==='gateAge'){gateRemember();return}if(e.target.id==='customColor'){draft.days[route.p.i].color=e.target.value;render()}
  if(e.target.id==='langSel')ACT.setLang(e.target);
  const kb=e.target.dataset&&e.target.dataset.bind;if(kb){const p=kb.split('.');if(p[0]==='ex'&&(p[2]==='name'||p[2]==='alt')&&draft&&draft.days[route.p.i]){const ex=draft.days[route.p.i].exercises[+p[1]];if(ex)ex.name=p[2]==='name'?exJoin(I18N.exKey(e.target.value),exAltPart(ex.name)):exJoin(exPrimary(ex.name),e.target.value.trim()?I18N.exKey(e.target.value.trim()):'')}}});
document.addEventListener('input',e=>{
  if(e.target.id==='gateChk'||e.target.id==='gateAge'){gateRemember();if(gateBoth()){gate.msg='';const m=$('#gateMsg');if(m)m.textContent=''}return}
  if(e.target.id==='dim'){const v=+e.target.value;$('#dimv').textContent=v+'%';setBg({dim:v/100});return}
  if(e.target.id==='aiText'){$('#injHint').innerHTML=injHint(e.target.value);if(ai&&AI_STEPS[ai.step])ai.a[AI_STEPS[ai.step].extras?'injuries':AI_STEPS[ai.step].key]=e.target.value;saveFlow();return}
  if(e.target.id==='pasteText'&&route.v==='paste'){route.p.text=e.target.value;saveFlow();return}
  const k=e.target.dataset.bind;if(!k)return;const v=e.target.value,parts=k.split('.');
  if(parts[0]==='name')draft.name=v;
  else if(parts[0]==='notes')draft.notes=v;
  else if(parts[0]==='day')draft.days[route.p.i].name=v;
  else if(parts[0]==='ex'&&(parts[2]==='name'||parts[2]==='alt')){const ex=draft.days[route.p.i].exercises[+parts[1]]; // v48: name + alternate = "A or B"
    ex.name=parts[2]==='name'?exJoin(v,exAltPart(ex.name)):exJoin(exPrimary(ex.name),v);if(parts[2]==='name')showAC(+parts[1],v)}
  else if(parts[0]==='ex'){const ex=draft.days[route.p.i].exercises[+parts[1]],f=parts[2];ex[f]=['sets','repMin','repMax','rest'].includes(f)?(v===''?'':+v):f==='weight'?(v===''?'':+v):v;if(f==='rest')delete ex.restAuto; // user typed it: never auto-replace
    if(f==='name')showAC(+parts[1],v)}
  else if(parts[0]==='set'){noteFocus(+parts[1]);const s=db().active.exercises[+parts[1]].sets[+parts[2]],old=s.w;s[parts[3]]=v===''?'':+v;if(parts[3]==='w'){s.ws='m';e.target.classList.remove('sugw');if(v!=='')cascadeW(+parts[1],+parts[2])}Store.save();if(typeof Live!=='undefined')Live.schedule()}
});
// Set weight state ws: 's' suggested (gray), 'c' copied from an edit (white, can be overwritten), 'm' set by the user (white, protected).
// Copy a set's weight to all LATER sets of the same exercise that aren't marked done or set by the user (Settings toggle, default on).
// v27: when the sets below still hold their own per-set suggestions (a warm-up ramp), shift them by the same change
// instead of flattening them; equal suggestions behave exactly like the old copy-down.
// sw = the set's own suggestion from last time (kept on the set, so this works keystroke by keystroke).
function cascadeW(j,k){if(db().settings.copyWeight===false)return;const ex=db().active.exercises[j],src=ex.sets[k],w=src.w;
  const num=x=>x!==''&&x!=null&&isFinite(+x)&&+x>0,base=num(src.sw)?+src.sw:null;
  const ramp=base!=null&&ex.sets.some(t=>num(t.sw)&&+t.sw!==base);
  for(let i=k+1;i<ex.sets.length;i++){const t=ex.sets[i];if(t.done||t.ws==='m')continue;const nw=ramp&&num(t.sw)?Math.max(0,Math.round((+t.sw+w-base)*100)/100):w;t.w=nw;t.ws='c';const inp=document.querySelector(`[data-bind="set.${j}.${i}.w"]`);if(inp){inp.value=nw;inp.classList.remove('sugw')}}}
function showAC(j,q){const box=$('#ac'+j);q=q.trim().toLowerCase();
  if(!q){box.hidden=true;return}
  const words=q.split(/\s+/);
  const m=LIBRARY.filter(x=>{const loc=I18N.exName(x.name);const s=(x.name+' '+loc+' '+x.muscle+' '+x.equip).toLowerCase();return words.every(w=>s.includes(w))}).slice(0,8);
  if(!m.length||(m.length===1&&(m[0].name.toLowerCase()===q||I18N.exName(m[0].name).toLowerCase()===q))){box.hidden=true;return}
  box.innerHTML=m.map(x=>`<div data-pick="${j}" data-name="${esc(x.name)}">${esc(I18N.exName(x.name))} <small>· ${esc(x.muscle)} · ${esc(x.equip)}</small></div>`).join('');box.hidden=false}


/* ---------- Chat with AI ---------- */
// Saved to the signed-in account; the local copy is cleared when the account changes.
let planChat=null;
const pcOwner=()=>{const a=typeof Sync!=='undefined'&&Sync.a;return a?(a.email||a.token||''):''};
function pcDefaultOptions(){return[t('pc.opt.muscle'),t('pc.opt.strength'),t('pc.opt.fatloss'),t('pc.opt.general')]}
function pcFresh(){return{owner:pcOwner(),messages:[],known:{},text:'',ready:false,busy:'',ctl:null,error:'',plan:null,planCurrent:false,day:0,edit:null,editText:'',editError:'',quota:null,quotaSeq:0,options:pcDefaultOptions(),multiSelect:false,selected:[]}}
function pcChipsHTML(c){
 if(c.busy||!c.options||!c.options.length)return '';
 const sel=new Set(c.selected||[]);
 const pills=c.options.map((o,i)=>{
  const on=c.multiSelect&&sel.has(o);
  return '<button type="button" class="pc-chip'+(on?' on':'')+'" data-act="'+(c.multiSelect?'pcToggleChip':'pcPickChip')+'" data-i="'+i+'"'+(c.multiSelect?' aria-pressed="'+on+'"':'')+'>'+esc(o)+'</button>';
 }).join('');
 const sendBtn=c.multiSelect&&c.selected&&c.selected.length?'<button type="button" class="btn sm acc pc-send-sel" data-act="pcSendSelected">'+esc(t('pc.sendSel',{n:c.selected.length}))+'</button>':'';
 return '<div class="pc-chips" role="group" aria-label="'+tA('pc.options')+'">'+pills+sendBtn+'</div>';
}
function pcState(){if(!planChat||planChat.owner!==pcOwner()){if(planChat&&planChat.ctl)planChat.ctl.abort();planChat=pcFresh()}return planChat}
function pcError(why){
 if(['signin','verify'].includes(why))return t('ai.'+why);
 if(why==='limit')return t('pc.limit');
 if(why==='offline')return t('pc.offline');
 if(why==='none')return t('wiz.why.none');
 return t('pc.fail');
}
function pcTranscript(c){
 const all=[{role:'assistant',content:t('pc.welcome')},...c.messages];
 if(all.length<=40&&all.reduce((n,m)=>n+m.content.length,0)<=6000)return all;
 const first=c.messages.find(m=>m.role==='user');
 const head={role:'user',content:first.content.slice(0,1000)};
 let budget=6000-head.content.length;const tail=[];
 for(let i=c.messages.length-1;i>c.messages.indexOf(first)&&tail.length<39&&budget>0;i--){
  const m=c.messages[i];
  if(m.content.length>budget){if(!tail.length)tail.unshift({role:m.role,content:m.content.slice(0,budget)});break}
  tail.unshift(m);budget-=m.content.length;
 }
 return[head,...tail];
}
function pcDedupe(p){
 p.days=(p.days||[]).filter(d=>{
  const seen=new Set();
  d.exercises=(d.exercises||[]).filter(e=>{const k=String(e.name||'').trim().replace(/\s+/g,' ').toLowerCase();if(!k||seen.has(k))return false;seen.add(k);e.weight='';return true});
  return d.rest||d.exercises.length;
 });
 return p;
}
function pcLayout(){
 const pc=document.querySelector('.pc');if(!pc)return;
 const main=document.getElementById('view'),header=document.getElementById('top'),nav=document.getElementById('tabs');
 const top=(header?header.getBoundingClientRect().height:0)+parseFloat(getComputedStyle(main).paddingTop||0);
 let bottom=window.innerHeight;
 const kb=document.body.classList.contains('kb-open');
 if(kb&&window.visualViewport)bottom=Math.min(bottom,window.visualViewport.height+window.visualViewport.offsetTop);
 if(nav&&getComputedStyle(nav).display!=='none')bottom=nav.getBoundingClientRect().top;
 if(document.body.classList.contains('resting'))bottom-=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rest-panel'))||160;
 pc.style.height=Math.max(kb?0:300,Math.floor(bottom-top-(kb?8:12)))+'px';
}
function pcFitInput(){
 const el=document.getElementById('pcInput')||document.getElementById('pgAiInput');if(!el)return;
 if(!el.value){el.style.height='';el.style.overflowY='hidden';el.scrollTop=0;return}
 const cs=getComputedStyle(el),scroll=el.scrollTop;
 const min=parseFloat(cs.minHeight)||42,max=parseFloat(cs.maxHeight)||112;
 const borders=(parseFloat(cs.borderTopWidth)||0)+(parseFloat(cs.borderBottomWidth)||0);
 el.style.height='auto';
 const full=el.scrollHeight+borders;
 el.style.height=Math.max(min,Math.min(max,full))+'px';
 el.style.overflowY=full>max?'auto':'hidden';
 el.scrollTop=full>max?scroll:0;
}
function pcAfterRender(){
 pcFitInput();
 pcLayout();
 const log=document.getElementById('pcLog');if(log)log.scrollTop=log.scrollHeight;
 if(window.scrollY&&document.querySelector('.pc'))window.scrollTo(0,0);
}
window.addEventListener('resize',()=>{if(route.v==='planChat'||route.v==='progressAi')pcAfterRender()});
if(window.visualViewport)window.visualViewport.addEventListener('resize',()=>{if(route.v==='planChat'||route.v==='progressAi')pcAfterRender()});
function pcRender(focus){
 const active=document.activeElement,id=active&&active.id;
 const keep=focus||((id==='pcInput'||id==='pcEditInput')?id:'');
 const pos=active&&typeof active.selectionStart==='number'?active.selectionStart:null;
 if(route.v==='planChat'||route.v==='planChatPreview'){
  render();
  if(keep){const el=document.getElementById(keep);if(el&&!el.disabled){el.focus({preventScroll:true});if(pos!=null&&el.value)try{el.setSelectionRange(Math.min(pos,el.value.length),Math.min(pos,el.value.length))}catch(e){}}}
 }
}
function pcQuota(c){
 const q=c.quota;
 if(q&&q.resetsAt&&Date.parse(q.resetsAt)<=Date.now()){c.quota=null;return null}
 return q;
}
function pcLimitText(c,action,type){
 if(type==='global')return t('pc.limit');
 if(action==='chat')return t('pc.chatLimit',{cap:c.quota&&c.quota.chat?c.quota.chat.limit:25});
 return t('pc.buildLimit',{cap:c.quota&&c.quota.build?c.quota.build.limit:5});
}
function pcQuotaHTML(c){
 const q=pcQuota(c);if(!q)return '';
 let h='<div class="pc-quota-counts"><span>'+esc(t('pc.quotaCompact',{n:q.chat.remaining,cap:q.chat.limit,b:q.build.remaining,bc:q.build.limit}))+'</span></div>';
 if(q.chat.remaining<=0)h+='<div class="pc-quota-limit" role="status">'+esc(pcLimitText(c,'chat'))+'</div>';
 if(q.build.remaining<=0)h+='<div class="pc-quota-limit" role="status">'+esc(pcLimitText(c,'build'))+'</div>';
 return h;
}
function pcPaintQuota(c){
 if(planChat!==c||route.v!=='planChat')return;
 const box=document.getElementById('pcQuota');if(box)box.innerHTML=pcQuotaHTML(c);
 const q=pcQuota(c);
 const send=document.querySelector('.pc-send'),build=document.querySelector('.pc-build');
 if(send)send.disabled=!!c.busy||!!(q&&q.chat.remaining<=0);
 if(build)build.disabled=!!c.busy||!!(q&&q.build.remaining<=0);
}
function pcValidQuota(q){return q&&q.chat&&q.build&&Number.isFinite(q.chat.remaining)&&Number.isFinite(q.build.remaining)}
async function pcLoadQuota(){
 const c=pcState();if(aiPrecheck())return;
 const seq=++c.quotaSeq;
 try{
  const r=await fetch(API_URL.replace(/\/+$/,'')+'/ai/plan-chat',{method:'GET',headers:{Authorization:'Bearer '+Sync.a.token}});
  const j=await r.json().catch(()=>null);
  if(planChat!==c||c.owner!==pcOwner()||seq!==c.quotaSeq)return;
  if(r.ok&&j&&pcValidQuota(j.quota)){c.quota=j.quota;pcPaintQuota(c)}
 }catch(e){}
}
function pcTakeQuota(c,r,action){
 c.quotaSeq++;
 if(r&&r.j&&pcValidQuota(r.j.quota))c.quota=r.j.quota;
 else pcLoadQuota();
 if(r&&!r.ok&&r.j&&r.j.error==='limit')return pcLimitText(c,action,r.j.limitType||'global');
 return '';
}
// v52 test7: anything the user highlighted (multi-select chips) or typed but has not sent yet.
function pcPendingText(c,inputId){
 const input=document.getElementById(inputId);if(input)c.text=input.value;
 const picked=(c.multiSelect&&Array.isArray(c.selected))?c.selected.filter(x=>typeof x==='string'&&x.trim()):[];
 const typed=String(c.text||'').trim();
 return [picked.join(', '),typed].filter(Boolean).join(', ').slice(0,1500);
}
async function pcSend(overrideText){
  if(typeof aihWait==='function'&&aihWait('plan')){
   const before=aihCurrent('plan');await before.aihLoading;
   if(before.owner!==pcOwner())return;
   return pcSend(overrideText);
  }
 const c=pcState();if(c.busy)return;
 const input=document.getElementById('pcInput');
 const raw=typeof overrideText==='string'?overrideText:(input?input.value:c.text);
 const text=String(raw||'').trim().slice(0,1500);if(!text)return;
 const pre=aiPrecheck();if(pre){c.error=pcError(pre);pcRender();return}
 const q=pcQuota(c);if(q&&q.chat.remaining<=0){c.text=text;c.error='';pcPaintQuota(c);return}
 const prevOpts=c.options,prevMulti=c.multiSelect;
 const msg={role:'user',content:text};
 c.messages.push(msg);c.text='';c.error='';c.planCurrent=false;c.options=[];c.multiSelect=false;c.selected=[];
 if(input&&typeof overrideText!=='string'){input.value='';pcFitInput()}
 const ctl=new AbortController();c.ctl=ctl;c.busy='chat';pcRender();
 let r;
 try{r=await aiChatRequest('/ai/plan-chat',aihRequest(c,{action:'chat',messages:pcTranscript(c),known:c.known||{}},true),ctl.signal)}catch(e){r={ok:false}}
 if(planChat!==c||c.ctl!==ctl||c.owner!==pcOwner())return;
 c.busy='';c.ctl=null;
   if(!aihSaved('plan',c,r,text))return;
 const limitMsg=pcTakeQuota(c,r,'chat');
 if(r&&r.ok&&r.j&&typeof r.j.reply==='string'&&r.j.reply.trim()){
  c.messages.push({role:'assistant',content:r.j.reply.trim().slice(0,1500)});
  c.ready=r.j.ready===true;
  if(r.j.known&&typeof r.j.known==='object'&&!Array.isArray(r.j.known))c.known=r.j.known;
  c.options=Array.isArray(r.j.options)?r.j.options.filter(x=>typeof x==='string'&&x.trim()).slice(0,6):[];
  c.multiSelect=r.j.multiSelect===true&&c.options.length>0;
  c.selected=[];
 }else{
  c.error=limitMsg?'':pcError(lastAI&&lastAI.why);
  c.options=prevOpts;c.multiSelect=prevMulti;
  if(!c.text){c.messages.splice(c.messages.indexOf(msg),1);c.text=typeof overrideText==='string'?'':text}
 }
 pcRender();
}
Object.assign(ACT,{
 planChat:()=>{aihReopen('plan');go('planChat');scrollTo(0,0);pcLoadQuota()},
 pcSend:()=>pcSend(),
 pcReset:async()=>{
  const c=pcState();
  if(!await ask(t('wiz.startOver'),t('aih.newMsg'),t('wiz.startOver'),'bad',t('cancel')))return;
  if(planChat!==c)return;
  planChat=aihFresh('plan',c);pcRender();pcLoadQuota();
 },
 pcCancel:()=>{const c=pcState();if(c.ctl)c.ctl.abort();c.ctl=null;c.busy='';pcRender()},
 pcBuild:async()=>{
  if(typeof aihWait==='function'&&aihWait('plan')){
   const before=aihCurrent('plan');await before.aihLoading;
   if(before.owner!==pcOwner())return;
   return ACT.pcBuild();
  }
  const c=pcState();if(c.busy)return;
  const pending=pcPendingText(c,'pcInput');
  if(!pending&&!c.messages.some(m=>m.role==='user'))return;
  const pre=aiPrecheck();if(pre){c.error=pcError(pre);pcRender();return}
  const q=pcQuota(c);if(q&&q.build.remaining<=0){c.error='';pcPaintQuota(c);return}
  if(pending){c.messages.push({role:'user',content:pending});c.text='';c.planCurrent=false;c.selected=[];c.options=[];c.multiSelect=false;
   const inp=document.getElementById('pcInput');if(inp){inp.value='';pcFitInput()}}
  const ctl=new AbortController();c.ctl=ctl;c.busy='build';c.error='';pcRender();
  let r;
  try{r=await aiChatRequest('/ai/plan-chat',aihRequest(c,{action:'build',messages:pcTranscript(c),known:c.known||{}},!!pending),ctl.signal)}catch(e){r={ok:false}}
  if(planChat!==c||c.ctl!==ctl||c.owner!==pcOwner())return;
  c.busy='';c.ctl=null;
   if(!aihSaved('plan',c,r,pending))return;
  const limitMsg=pcTakeQuota(c,r,'build');
  let p=null;
  try{if(r&&r.ok)p=pcDedupe(aiToPlan(r.j.plan))}catch(e){p=null}
  if(!p||!p.days.some(d=>!d.rest&&d.exercises.length)){c.error=limitMsg?'':pcError(lastAI&&lastAI.why);pcRender();return}
  p.schedule=p.days.length===7?'week':'rotate';
  p.next=Math.max(0,p.days.findIndex(d=>!d.rest));
  c.plan=p;c.planCurrent=true;c.day=p.next;c.edit=null;c.editText='';c.editError='';
  aihPlanSaved('plan',c,r,'build');
  if(route.v==='planChat'){go('planChatPreview');scrollTo(0,0)}
 },
 pcView:()=>{const c=pcState();if(c.plan){go('planChatPreview');scrollTo(0,0)}},
 pcDay:b=>{const c=pcState();c.day=+b.dataset.i||0;pcRender()},
 pcEdit:async()=>{
  const c=pcState();if(!c.plan||c.busy||c.edit)return;
  const input=document.getElementById('pcEditInput');if(input)c.editText=input.value;
  const text=c.editText.trim();
  if(!text){c.editError=t('pc.editFirst');pcRender();return}
  if(PB.aiLeft()<=0){c.editError=t('pc.limit');pcRender();return}
  c.busy='edit';c.editError='';pcRender();
  try{
   const before=clone(c.plan.days);
   const r=await PB.runEdit({name:c.plan.name,days:clone(c.plan.days)},text);
   if(planChat!==c)return;
   const p=pcDedupe(r.plan);
   const lines=PB.diffLines(before,p.days);
   c.edit={plan:p,lines,note:r.note||'',before,text,ai:!!r.ai};
   if(lines.length)PB.aiUse();
  }catch(e){if(planChat===c)c.editError=t('pc.fail')}
  if(planChat!==c)return;
  c.busy='';pcRender();
 },
 pcEditApply:()=>{
  const c=pcState(),A=c.edit;if(!A||!c.plan)return;
  c.plan.days=A.plan.days;if(A.plan.name)c.plan.name=A.plan.name;
  c.plan.schedule=c.plan.days.length===7?'week':'rotate';
  c.plan.next=Math.max(0,c.plan.days.findIndex(d=>!d.rest));
  if(!c.plan.days[c.day])c.day=c.plan.next;
  c.edit=null;c.editText='';pcRender();
 },
 pcEditDiscard:()=>{pcState().edit=null;pcRender()},
 pcStart:()=>{
  const c=pcState();if(!c.plan||c.busy||c.edit)return;
  const p=clone(c.plan);tidyDays(p);autoRests(p);
  const started=pbStartPlan(p);
  const done=ok=>{if(ok)aihFeedback(c,'applied');if(ok&&planChat===c){planChat=aihFresh('plan',c)}return ok};
  return started&&typeof started.then==='function'?started.then(done):done(started);
 },
 pcHand:()=>{
  const c=pcState();if(!c.plan||c.busy||c.edit)return;
  openDraft(clone(c.plan));draft._new=1;draft._ai={ai:true,remaining:null};draft._planChat=1;if(c.chatId)draft._aihId=c.chatId;go('editor');
 }
});
Object.assign(ACT,{
 pcPickChip:b=>{const c=pcState();const opt=c.options&&c.options[+b.dataset.i];if(opt)pcSend(opt)},
 pcToggleChip:b=>{const c=pcState();const opt=c.options&&c.options[+b.dataset.i];if(!opt)return;const s=new Set(c.selected||[]);if(s.has(opt))s.delete(opt);else s.add(opt);c.selected=[...s];pcRender()},
 pcSendSelected:()=>{const c=pcState();if(!c.selected||!c.selected.length)return;pcSend(c.selected.join(', '))}
});

/* ---------- Pre-workout warm-up reminder ---------- */
// v52: a subtle one-line tip under the progress bar, shown only until the first set is checked off.
function warmupCardHTML(a,done){
 if(!a||!a.exercises||!a.exercises.length)return '';
 if(db().settings&&db().settings.showWarmup===false)return '';
 if(done>0)return '';
 return '<div class="wu-tip" id="wuTip">'+esc(t('wu.tip'))+'</div>';
}
Object.assign(ACT,{
 toggleWarmupSetting:()=>{db().settings.showWarmup=db().settings.showWarmup===false;Store.save();render()}
});
/* v52: optional RPE logging */
function rpePill(s,j,k,L){const v=rpeOf(s),open=!!(rpeOpen&&rpeOpen.j===j&&rpeOpen.k===k);
  return `<button type="button" class="rpe-pill${v!=null?' filled':''}${open?' open':''}" data-act="rpeToggle" data-j="${j}" data-k="${k}" aria-expanded="${open}" aria-label="${tA('rpe.aria',{n:k+1})}${v!=null?', '+tA('rpe.hist',{v:rpeTxt(v)}):''}">${v!=null?`${esc(t('rpe.short'))} <b>${esc(rpeTxt(v))}</b>`:esc(t('rpe.short'))}</button>`}
function rpeStrip(s,j,k,L){const v=rpeOf(s);
  return `<div class="rpe-strip" role="group" aria-label="${tA('rpe.pick')}, ${L}">${RPE_VALUES.map(x=>`<button type="button" class="rpe-opt${v===x?' on':''}" data-act="rpePick" data-j="${j}" data-k="${k}" data-v="${x}" aria-pressed="${v===x}" aria-label="${tA('rpe.hist',{v:rpeTxt(x)})}">${esc(rpeTxt(x))}</button>`).join('')}</div>`}
Object.assign(ACT,{
 toggleRpeSetting:()=>{db().settings.rpeLogging=db().settings.rpeLogging!==true;rpeOpen=null;Store.save();render()},
 rpeToggle:b=>{const j=+b.dataset.j,k=+b.dataset.k;rpeOpen=rpeOpen&&rpeOpen.j===j&&rpeOpen.k===k?null:{j,k};render();
   const st=document.querySelector('.ex-card[data-ex="'+j+'"] .rpe-strip');if(st){const r=st.getBoundingClientRect();if(r.bottom>innerHeight-96)st.scrollIntoView({block:'center',behavior:'smooth'})}},
 rpePick:b=>{const a=db().active;if(!a)return;const j=+b.dataset.j,k=+b.dataset.k,v=+b.dataset.v,s=a.exercises[j]&&a.exercises[j].sets[k];if(!s||!RPE_VALUES.includes(v))return;
   if(rpeOf(s)===v)delete s.rpe;else s.rpe=v;rpeOpen=null;Store.save();render();if(typeof Live!=='undefined')Live.push()}
});


/* ---------- Progress Page: Ask AI Coach ---------- */
let pgAi=null;
function pgAiDefaultOptions(){return[t('pgai.opt.progress'),t('pgai.opt.change'),t('pgai.opt.deload'),t('pgai.opt.volume')]}
function pgAiFresh(){return{owner:pcOwner(),messages:[],text:'',canAdjust:false,busy:'',ctl:null,error:'',preview:null,undoPlan:null,applied:false,quota:planChat?planChat.quota:null,quotaSeq:0,options:pgAiDefaultOptions(),multiSelect:false}}
function pgAiState(){if(!pgAi||pgAi.owner!==pcOwner()){if(pgAi&&pgAi.ctl)pgAi.ctl.abort();pgAi=pgAiFresh()}return pgAi}
function pgAiRender(focus){
 const active=document.activeElement,id=active&&active.id;
 const keep=focus||(id==='pgAiInput'?id:'');
 const pos=active&&typeof active.selectionStart==='number'?active.selectionStart:null;
 if(route.v==='progressAi'){
  render();
  if(keep){const el=document.getElementById(keep);if(el){el.focus();if(pos!=null&&el.setSelectionRange)try{el.setSelectionRange(pos,pos)}catch(e){}}}
 }
}
function pgAiChipsHTML(c){
 if(c.busy||c.preview||!c.options||!c.options.length)return '';
 return '<div class="pc-chips" role="group" aria-label="'+tA('pc.options')+'">'+
  c.options.map((o,i)=>'<button type="button" class="pc-chip" data-act="pgAiPickChip" data-i="'+i+'">'+esc(o)+'</button>').join('')+
 '</div>';
}
async function pgAiLoadQuota(){
 const c=pgAiState();if(aiPrecheck())return;
 const seq=++c.quotaSeq;
 try{
  const r=await fetch(API_URL.replace(/\/+$/,'')+'/ai/plan-chat',{method:'GET',headers:{Authorization:'Bearer '+Sync.a.token}});
  const j=await r.json().catch(()=>null);
  if(pgAi!==c||c.owner!==pcOwner()||seq!==c.quotaSeq)return;
  if(r.ok&&j&&pcValidQuota(j.quota)){c.quota=j.quota;if(planChat)planChat.quota=j.quota;if(route.v==='progressAi'){const box=document.getElementById('pcQuota');if(box)box.innerHTML=pcQuotaHTML(c)}}
 }catch(e){}
}
function pgAiGuessMuscle(name){
 const s=String(name||'').toLowerCase();
 if(/tricep|pushdown|skull|kickback/.test(s))return 'triceps';
 if(/bicep|curl/.test(s)&&!/leg\s*curl|hamstring\s*curl/.test(s))return 'biceps';
 if(/calf|calves/.test(s))return 'calves';
 if(/plank|crunch|sit.?up|ab\s*wheel|leg\s*raise/.test(s))return 'core';
 if(/deadlift|rdl|hip\s*thrust|leg\s*curl|hamstring|glute/.test(s))return 'hamstrings_glutes';
 if(/squat|leg\s*press|lunge|leg\s*extension|split\s*squat/.test(s))return 'quads';
 if(/overhead|shoulder\s*press|lateral\s*raise|rear\s*delt|face\s*pull|arnold/.test(s))return 'shoulders';
 if(/bench|chest|fly|pec|dip|push.?up/.test(s))return 'chest';
 if(/row|pull.?up|chin.?up|pulldown|lat/.test(s))return 'back';
 return '';
}
// Builds a strictly anonymized workout summary (zero name, email, friend codes, or other accounts).
function pgAiSummary(){
 const u=U(),ap=Store.activePlan(),nowMs=Date.now(),dayMs=864e5;
 const hist=(db().history||[]).filter(w=>!(typeof pgIsCardio==='function'&&pgIsCardio(w))).slice().sort((a,b)=>(b.date||0)-(a.date||0));
 const w4=hist.filter(w=>nowMs-(w.date||0)<=28*dayMs);
 const w8=hist.filter(w=>nowMs-(w.date||0)<=56*dayMs);
 const durs=w8.map(w=>+w.durationMin||0).filter(x=>x>0);
 const avgDur=durs.length?Math.round(durs.reduce((a,b)=>a+b,0)/durs.length):0;
 const st=typeof pgStats==='function'?pgStats():null;
 const activePlan=ap?{
  name:String(ap.name||'').slice(0,50),
  schedule:ap.schedule==='rotate'?'rotate':'week',
  days:(ap.days||[]).slice(0,14).map(d=>({
   name:String(d.name||'').slice(0,40),rest:!!d.rest,estMinutes:+d.estMinutes||45,
   exercises:d.rest?[]:(d.exercises||[]).slice(0,14).map(e=>({name:String(e.name||'').slice(0,80),sets:+e.sets||3,repMin:+e.repMin||8,repMax:+e.repMax||12,rest:+e.rest||90,note:String(e.note||'').slice(0,80)}))
  }))
 }:null;
 const recentSessions=w8.slice(0,16).map(w=>({
  daysAgo:Math.max(0,Math.round((nowMs-(w.date||nowMs))/dayMs)),
  dayName:String(w.dayName||'Workout').slice(0,40),
  sets:(w.exercises||[]).reduce((s,e)=>s+(e.sets||[]).length,0),
  durationMin:+w.durationMin||0,
  topSets:(w.exercises||[]).slice(0,8).map(e=>{
   const best=(e.sets||[]).reduce((b,x)=>{const wv=typeof convW==='function'?convW(+x.w||0,w.units||u,u):((w.units||u)===u?(+x.w||0):u==='kg'?(+x.w||0)/2.20462:(+x.w||0)*2.20462);return wv>(b.w||0)?{w:wv,r:+x.r||0}:b},{w:0,r:0});
   const rpes=(e.sets||[]).map(rpeOf).filter(v=>v!=null);
   return Object.assign({exercise:String(e.name||'').slice(0,60),weight:Math.round(best.w*10)/10,reps:best.r},rpes.length?{rpe:rpes.slice(0,10)}:{});
  })
 }));
 const byEx=new Map();
 for(const w of w8.slice().reverse()){
  for(const e of (w.exercises||[])){
   const k=String(e.name||'').trim().toLowerCase();if(!k)continue;
   const top=(e.sets||[]).reduce((b,x)=>{const wv=typeof convW==='function'?convW(+x.w||0,w.units||u,u):((w.units||u)===u?(+x.w||0):u==='kg'?(+x.w||0)/2.20462:(+x.w||0)*2.20462);return wv>(b.w||0)?{w:wv,r:+x.r||0}:b},{w:0,r:0});
   if(!byEx.has(k))byEx.set(k,{name:e.name,points:[]});
   byEx.get(k).points.push(top);
  }
 }
 const exerciseTrends=[...byEx.values()].sort((a,b)=>b.points.length-a.points.length).slice(0,16).map(x=>{
  const first=x.points[0],last=x.points[x.points.length-1];
  const best=x.points.reduce((b,p)=>p.w>b.w?p:b,{w:0,r:0});
  const trend=x.points.length<2?'new':last.w>first.w?'up':last.w<first.w?'down':'flat';
  return{name:String(x.name||'').slice(0,60),sessions:x.points.length,firstTopWeight:Math.round(first.w*10)/10,latestTopWeight:Math.round(last.w*10)/10,latestTopReps:last.r,bestWeight:Math.round(best.w*10)/10,bestReps:best.r,trend};
 });
 const vol={};
 for(const w of w4){
  for(const e of (w.exercises||[])){
   const g=pgAiGuessMuscle(e.name);if(!g)continue;
   vol[g]=(vol[g]||0)+(e.sets||[]).length;
  }
 }
 const weeklyVolumeByMuscle={};
 for(const [k,v] of Object.entries(vol))weeklyVolumeByMuscle[k]=Math.round((v/4)*10)/10;
 return{
  units:u,
  activePlan,
  stats:{totalWorkouts:hist.length,workoutsLast4Weeks:w4.length,workoutsLast8Weeks:w8.length,avgPerWeek:Math.round((w4.length/4)*10)/10,currentStreakDays:(st&&st.streak)||0,avgDurationMin:avgDur},
  recentSessions,
  exerciseTrends,
  weeklyVolumeByMuscle
 };
}
async function pgAiSend(overrideText){
  if(typeof aihWait==='function'&&aihWait('progress')){
   const before=aihCurrent('progress');await before.aihLoading;
   if(before.owner!==pcOwner())return;
   return pgAiSend(overrideText);
  }
 const c=pgAiState();if(c.busy)return;
 const input=document.getElementById('pgAiInput');
 const raw=typeof overrideText==='string'?overrideText:(input?input.value:c.text);
 const text=String(raw||'').trim().slice(0,1500);if(!text)return;
 const pre=aiPrecheck();if(pre){c.error=pcError(pre);pgAiRender();return}
 const q=pcQuota(c);if(q&&q.chat.remaining<=0){c.text=text;c.error='';pgAiRender();return}
 const prevOpts=c.options;
 const msg={role:'user',content:text};
 c.messages.push(msg);c.text='';c.error='';c.options=[];c.undoPlan=null;
 if(input&&typeof overrideText!=='string'){input.value='';pcFitInput()}
 const ctl=new AbortController();c.ctl=ctl;c.busy='chat';pgAiRender();
 let r;
 try{r=await aiChatRequest('/ai/progress-chat',aihRequest(c,{action:'chat',messages:c.messages.slice(-24).map(m=>({role:m.role,content:m.content})),summary:pgAiSummary()},true),ctl.signal)}catch(e){r={ok:false}}
 if(pgAi!==c||c.ctl!==ctl||c.owner!==pcOwner())return;
 c.busy='';c.ctl=null;
   if(!aihSaved('progress',c,r,text))return;
 const limitMsg=pcTakeQuota(c,r,'chat');
 if(planChat&&c.quota)planChat.quota=c.quota;
 if(r&&r.ok&&r.j&&typeof r.j.reply==='string'&&r.j.reply.trim()){
  c.messages.push({role:'assistant',content:r.j.reply.trim().slice(0,1400)});
  c.canAdjust=r.j.canAdjust===true;c.applied=false;
  c.options=Array.isArray(r.j.options)?r.j.options.filter(x=>typeof x==='string'&&x.trim()).slice(0,4):[];
 }else{
  c.error=limitMsg?'':pcError(lastAI&&lastAI.why);
  c.options=prevOpts;
  if(!c.text){c.messages.splice(c.messages.indexOf(msg),1);c.text=typeof overrideText==='string'?'':text}
 }
 pgAiRender();
}
Object.assign(ACT,{
 progressAi:()=>{aihReopen('progress');go('progressAi');scrollTo(0,0);pgAiLoadQuota()},
 pgAiPickChip:b=>{const c=pgAiState();const opt=c.options&&c.options[+b.dataset.i];if(opt)pgAiSend(opt)},
 pgAiReset:async()=>{
  const c=pgAiState();
  if(!await ask(t('wiz.startOver'),t('aih.newMsg'),t('wiz.startOver'),'bad',t('cancel')))return;
  if(pgAi!==c)return;
  pgAi=aihFresh('progress',c);pgAiRender();pgAiLoadQuota();
 },
 pgAiAdjust:async()=>{
  if(typeof aihWait==='function'&&aihWait('progress')){
   const before=aihCurrent('progress');await before.aihLoading;
   if(before.owner!==pcOwner())return;
   return ACT.pgAiAdjust();
  }
  const c=pgAiState(),ap=Store.activePlan();if(!ap||c.busy)return;
  const pending=pcPendingText(c,'pgAiInput');
  const pre=aiPrecheck();if(pre){c.error=pcError(pre);pgAiRender();return}
  const q=pcQuota(c);if(q&&q.build.remaining<=0){c.error='';pgAiRender();return}
  if(pending){c.messages.push({role:'user',content:pending});c.text='';c.selected=[];c.options=[];c.multiSelect=false;
   const inp=document.getElementById('pgAiInput');if(inp){inp.value='';pcFitInput()}}
  const ctl=new AbortController();c.ctl=ctl;c.busy='adjust';c.error='';pgAiRender();
  let r;
  try{r=await aiChatRequest('/ai/progress-chat',aihRequest(c,{action:'adjust',messages:c.messages.slice(-24).map(m=>({role:m.role,content:m.content})),summary:pgAiSummary()},!!pending),ctl.signal)}catch(e){r={ok:false}}
  if(pgAi!==c||c.ctl!==ctl||c.owner!==pcOwner())return;
  c.busy='';c.ctl=null;
   if(!aihSaved('progress',c,r,pending))return;
  const limitMsg=pcTakeQuota(c,r,'build');
  if(planChat&&c.quota)planChat.quota=c.quota;
  let p=null;
  try{if(r&&r.ok)p=pcDedupe(aiToPlan(r.j.plan))}catch(e){p=null}
  if(!p||!p.days.some(d=>!d.rest&&d.exercises.length)){c.error=limitMsg?'':pcError(lastAI&&lastAI.why);pgAiRender();return}
  const before=clone(ap.days);
  const lines=typeof PB!=='undefined'&&PB.diffLines?PB.diffLines(before,p.days):[];
  c.preview={plan:p,lines,note:p.notes||''};
  aihPlanSaved('progress',c,r,'adjust');
  pgAiRender();
 },
 pgAiApply:()=>{
  const c=pgAiState(),ap=Store.activePlan();if(!c.preview||!ap)return;
  c.undoPlan=clone(ap);
  const updated=clone(ap);
  updated.days=clone(c.preview.plan.days);
  if(c.preview.plan.name)updated.name=c.preview.plan.name;
  if(c.preview.plan.notes)updated.notes=c.preview.plan.notes;
  updated.schedule=updated.days.length===7?'week':'rotate';
  tidyDays(updated);autoRests(updated);
  Store.upsertPlan(updated);
  aihFeedback(c,'applied');
  c.preview=null;c.canAdjust=false;c.applied=true;
  toast(t('pgai.applied'));
  pgAiRender();
 },
 pgAiDiscard:()=>{const c=pgAiState();if(c.preview)aihFeedback(c,'dismissed');c.preview=null;pgAiRender()},
 pgAiUndo:()=>{
  const c=pgAiState();if(!c.undoPlan)return;
  Store.upsertPlan(clone(c.undoPlan));
  aihFeedback(c,'dismissed');c.applied=false;
  c.undoPlan=null;
  toast(t('pgai.undone'));
  pgAiRender();
 }
});

document.addEventListener('submit',e=>{
 if(!e.target)return;
 if(e.target.id==='pcForm'){e.preventDefault();pcSend()}
 if(e.target.id==='pgAiForm'){e.preventDefault();pgAiSend()}
});
document.addEventListener('input',e=>{
 if(!e.target)return;
 if(e.target.id==='pcInput'){pcState().text=e.target.value;pcFitInput()}
 if(e.target.id==='pgAiInput'){pgAiState().text=e.target.value;pcFitInput()}
 if(e.target.id==='pcEditInput')pcState().editText=e.target.value;
});
document.addEventListener('keydown',e=>{
 if(!e.target)return;
 if((e.target.id==='pcInput'||e.target.id==='pgAiInput')&&e.key==='Enter'){
  if(e.isComposing||e.keyCode===229)return;
  if(e.shiftKey||e.altKey)return;
  // Soft keyboards insert a new line; the Send button sends the message.
  if(kbMobile()&&!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();
  if(e.repeat)return;
  if(e.target.id==='pgAiInput')pgAiSend(); else pcSend();
 }else if(e.target.id==='pcEditInput'&&e.key==='Enter'){
  e.preventDefault();if(!e.isComposing&&e.keyCode!==229&&!e.repeat)ACT.pcEdit();
 }
});

/* ---------- On-screen keyboard: tuck the bottom navigation away while typing ---------- */
function kbMobile(){
 try{return isNativeApp()||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||matchMedia('(pointer: coarse)').matches}catch(e){return false}
}
function kbEditable(el){
 if(!el||el.nodeType!==1||el.disabled||el.readOnly||el.getAttribute('inputmode')==='none')return false;
 if(el.tagName==='TEXTAREA')return true;
 if(el.tagName==='INPUT')return ['text','search','email','url','tel','password','number'].includes((el.getAttribute('type')||'text').toLowerCase());
 return !!el.isContentEditable;
}
const kbState={base:0,orient:'',shrunk:false,dismissed:false,timer:0,lastId:''};
function kbHeight(){
 const vv=window.visualViewport;
 return Math.round(vv?Math.min(window.innerHeight,vv.height):window.innerHeight);
}
function kbOrientation(){
 try{if(window.screen&&screen.orientation&&screen.orientation.type)return screen.orientation.type.split('-')[0]}catch(e){}
 return window.innerWidth>window.innerHeight?'landscape':'portrait';
}
function kbSync(resized=false,rendering=false){
 if(!document.body)return;
 const s=kbState,h=kbHeight(),orient=kbOrientation(),vv=window.visualViewport;
 const focused=kbEditable(document.activeElement),mobile=kbMobile();
 const wasOpen=document.body.classList.contains('kb-open');
 if(!s.base){s.base=h;s.orient=orient}
 if(orient!==s.orient){
   s.orient=orient;
   const sw=window.screen&&screen.width||0,sh=window.screen&&screen.height||0;
   const full=orient==='landscape'?Math.min(sw,sh):Math.max(sw,sh);
   s.base=wasOpen&&focused?Math.max(h,full):h;
   s.shrunk=false;
 }
 const zoomed=!!(vv&&vv.scale>1.05);
 if(!zoomed){
   if(h>s.base)s.base=h;
   const threshold=Math.min(120,Math.max(80,s.base*.18));
   const reduced=mobile&&s.base-h>=threshold;
   if(reduced&&(focused||wasOpen||s.shrunk)){
     s.shrunk=true;s.dismissed=false;
   }else{
     if(s.shrunk){
       // Android Back hides the keyboard but can leave the text field focused.
       s.shrunk=false;
       if(focused)s.dismissed=true;
     }
     if(!focused)s.base=h;
   }
 }
 const open=mobile&&(s.shrunk||(focused&&!s.dismissed)||(rendering&&wasOpen&&!s.dismissed));
 document.body.classList.toggle('kb-open',!!open);
 if(rendering){
   clearTimeout(s.timer);
   s.timer=setTimeout(()=>kbSync(),0);
 }
 if(wasOpen!==!!open&&!rendering){
   if(typeof route!=='undefined'&&route&&(route.v==='planChat'||route.v==='progressAi')&&typeof pcAfterRender==='function')pcAfterRender();
 }
}
document.addEventListener('focusin',e=>{
 if(kbEditable(e.target)){
   const id=e.target.id||'';
   if(id!==kbState.lastId||!kbState.lastId)kbState.dismissed=false;
   kbState.lastId=id;
 }
 kbSync();
});
document.addEventListener('focusout',e=>{
 // Let a re-render or a move to another text field restore focus before showing the navigation.
 clearTimeout(kbState.timer);
 if(kbEditable(e.relatedTarget)){kbSync();return}
 kbState.timer=setTimeout(()=>{
   if(!kbEditable(document.activeElement))kbState.lastId='';
   kbSync();
 },0);
});
document.addEventListener('click',e=>{
 if(kbEditable(e.target)&&kbState.dismissed){kbState.dismissed=false;kbSync()}
});
document.addEventListener('input',e=>{
 if(kbEditable(e.target)&&kbState.dismissed){kbState.dismissed=false;kbSync()}
});
// Keep the composer focused when a chat button is pressed, so the layout does not shift under the tap.
document.addEventListener('mousedown',e=>{
 if(e.target&&e.target.closest&&e.target.closest('.pc button')){
   const a=document.activeElement;
   if(a&&a.id==='pcInput')e.preventDefault();
 }
});
window.addEventListener('resize',()=>kbSync(true));
if(window.visualViewport){
 window.visualViewport.addEventListener('resize',()=>kbSync(true));
 window.visualViewport.addEventListener('scroll',()=>kbSync(true));
}
window.addEventListener('pageshow',()=>kbSync(true));
kbSync();
