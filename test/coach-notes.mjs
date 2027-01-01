// Coach notes: summary after finishing, weight Apply/Undo, merge/undo, History lines, offline queue.
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';
const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.COACH_SHOTS || '';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
const server = http.createServer((req,res)=>{
  let u=decodeURIComponent(req.url.split('?')[0]); if(u==='/')u='/index.html';
  const f=path.join(ROOT,u);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(f).pipe(res);
});
let failed=0;
const check=(c,m)=>{if(!c){failed++;console.error('FAIL:',m);}else console.log('ok:',m);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PPL_PATH=process.env.PPL_PLAN||'/workspace/marketing-ppl-work/alex-ppl-plan.json';
const PPL=fs.existsSync(PPL_PATH)?JSON.parse(fs.readFileSync(PPL_PATH,'utf8')):{
  name:'Advanced PPL',
  days:[
    {id:'pushA',name:'Push A',exercises:[
      {id:'e1',name:'Barbell Bench Press',sets:4,repMin:8,repMax:8,weight:155,rest:150},
      {id:'e2',name:'Incline Dumbbell Press',sets:3,repMin:8,repMax:10,weight:55,rest:120},
      {id:'e3',name:'Cable Flyes',sets:3,repMin:10,repMax:12,weight:30,rest:90},
      {id:'e4',name:'Barbell Overhead Press',sets:3,repMin:6,repMax:8,weight:95,rest:150},
      {id:'e5',name:'Dumbbell Lateral Raise',sets:4,repMin:10,repMax:12,weight:20,rest:60}
    ]},
    {id:'pullA',name:'Pull A',exercises:[
      {id:'e6',name:'Dumbbell Row',sets:3,repMin:8,repMax:10,weight:70,rest:120}
    ]}
  ]
};

await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-coach-')),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
try{
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.evaluateOnNewDocument(()=>{
   const seed=()=>{try{ if(!localStorage.getItem('simplelift_auth')){
     localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'demo@example.test',verified:true,plan:'paid'}));
     localStorage.setItem('simplelift_owner','demo@example.test');}}catch(e){}};
   const clear=Storage.prototype.clear;Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed()};seed();
   window.__reviews=[];window.__offline=false;window.__status=200;
   window.fetch=async(url,opts={})=>{
     const u=String(url);
     if(u.endsWith('/ai/workout-review')){
       if(window.__offline)throw new TypeError('Failed to fetch');
       const b=JSON.parse(opts.body||'{}');window.__reviews.push(b);
       if(window.__status!==200)return new Response(JSON.stringify({error:'ai_failed'}),{status:window.__status});
       return new Response(JSON.stringify({review:{compliments:['AI says: strong push day.'],highlights:[{type:'other',text:'AI highlight.'}],
         suggestions:[{type:'weight',id:'wt:fake',exercise:'Squat',from:1,to:999},{type:'tip',text:'AI tip.'}],merges:[]},quota:{chat:{remaining:24,limit:25}}}),{status:200});
     }
     return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});
   };
 });
 const url='http://127.0.0.1:'+server.address().port+'/?dev=1';
 await page.goto(url,{waitUntil:'networkidle0'});
 // Seed: Advanced PPL, three earlier Push A sessions at 155x8 for bench, one older "Bench Press" entry, a Pull day with "DB Row" and "Dumbbell Row".
 await page.evaluate((PPL)=>{
   const DAY=864e5,now=Date.now();
   const W={'Barbell Bench Press':155,'Incline Dumbbell Press':55,'Cable Flyes':30,'Barbell Overhead Press':95,'Dumbbell Lateral Raise':20};
   const plan=JSON.parse(JSON.stringify(PPL));plan.id='p1';plan.next=0;plan.created=now-56*DAY;plan.notes='';
   for(const d of plan.days)for(const e of d.exercises)if(W[e.name]!==undefined)e.weight=W[e.name];
   const push=plan.days.findIndex(d=>/^Push A/.test(d.name));
   const mk=(id,daysAgo,benchName='Barbell Bench Press',bw=155,missLast=false)=>{const d=new Date(now-daysAgo*DAY);d.setHours(6,30,0,0);
     const day=plan.days[push];
     return {id,date:d.getTime()+55*60e3,started:d.getTime(),planId:'p1',planName:plan.name,dayName:day.name,units:'lb',minutes:55,
       exercises:day.exercises.slice(0,5).map(e=>{const wt=e.name==='Barbell Bench Press'?bw:(e.name==='Incline Dumbbell Press'&&daysAgo>0?50:(typeof e.weight==='number'?e.weight:0));
         const n=e.sets-(missLast&&e.name==='Dumbbell Lateral Raise'?1:0);
         return {name:e.name==='Barbell Bench Press'?benchName:e.name,sets:Array.from({length:n},()=>({w:wt,r:e.repMax}))};})};};
   const hist=[mk('old',11,'Bench Press',150),mk('p3',7),mk('p2',4)];
   const pull=plan.days.findIndex(d=>/^Pull A/.test(d.name));
   const pd=plan.days[pull];const d1=new Date(now-6*DAY);
   hist.push({id:'pull1',date:d1.getTime(),planId:'p1',planName:plan.name,dayName:pd.name,units:'lb',minutes:50,exercises:[{name:'Dumbbell Row',sets:[{w:70,r:10},{w:70,r:10}]},{name:'DB Row',sets:[{w:65,r:10}]}]});
   hist.sort((a,b)=>a.date-b.date);
   // active Push A today: all sets done at top of range, except one missed lateral raise set
   const day=plan.days[push];
   const active={id:'today1',planId:'p1',planName:plan.name,dayIndex:push,dayName:day.name,started:now-55*60e3,focus:0,checkMode:'set',rev:0,
     exercises:day.exercises.slice(0,5).map((e,j)=>({id:e.id,name:e.name,repMin:e.repMin,repMax:e.repMax,rest:e.rest,sets:Array.from({length:e.sets},(_,k)=>({w:typeof e.weight==='number'?e.weight:0,r:e.repMax,done:!(e.name==='Dumbbell Lateral Raise'&&k===e.sets-1)}))}))};
   active.order=active.exercises.map((_,i)=>i);
   localStorage.clear();
   localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
   localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');localStorage.setItem('simplelift_bgalert_asked','1');
   localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46,checkMode:'set',showWarmup:true,copyWeight:true,restTimer:true},plans:[plan],activePlanId:'p1',history:hist,active,updatedAt:now}));
 },PPL);
 await page.reload({waitUntil:'networkidle0'});
 await sleep(400);
 const shot=async n=>{if(SHOTS){fs.mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:path.join(SHOTS,n)});}};
 const text=sel=>page.evaluate(s=>{const e=document.querySelector(s);return e?e.innerText:''},sel);
 const clickText=async(txt,scope='.sheet')=>page.evaluate((txt,scope)=>{const b=[...document.querySelectorAll(scope+' button')].find(x=>x.textContent.trim()===txt);if(b)b.click();return !!b},txt,scope);

 check(await page.evaluate(()=>route.v==='session'),'starts in the active workout');
 await page.evaluate(()=>{finishFlow();});
 await sleep(300);
 // unfinished set -> choose "save ticked"
 const picked=await page.evaluate(()=>{const b=[...document.querySelectorAll('.sheet button')].find(x=>/only|ticked/i.test(x.textContent)&&!/mark it done/i.test(x.textContent));if(b){b.click();return b.textContent}return [...document.querySelectorAll('.sheet button')].map(x=>x.textContent).join('|')});
 await sleep(1200);
 const rv=await page.evaluate(()=>route.v);
 check(rv==='summary','finishing opens the workout summary (got '+rv+', sheet: '+picked+')');
 let s=await text('#view');
 check(/Workout saved to your history/.test(s)&&/Coach notes/.test(s),'summary shows saved banner and Coach notes');
 check(/AI says: strong push day\./.test(s),'AI compliment replaces the local one');
 check(/New PR: Incline Dumbbell Press/.test(s),'deterministic PR highlight kept when the AI left it out');
 check(/1 set missed: Dumbbell Lateral Raise, 3 of 4/.test(s),'missed set is reported from the snapshot');
 check(/Try 160 lb on Barbell Bench Press/.test(s)&&!/999/.test(s),'weight suggestion comes from the deterministic check, invented AI weight ignored');
 check(/Bench Press → Barbell Bench Press/.test(s),'duplicate-name suggestion shown');
 const req=await page.evaluate(()=>window.__reviews[0]);
 check(req&&req.workoutId==='today1'&&req.weightCandidates.some(c=>c.exercise==='Barbell Bench Press'&&c.sessions===3&&c.to===160)&&req.weightCandidates[0].to===160,'request carries the deterministic candidates '+JSON.stringify(req&&req.weightCandidates));
 check(req&&req.mergeCandidates.some(m=>m.keep==='Barbell Bench Press'&&m.merge==='Bench Press'),'request carries the merge candidate with the plan name kept');
 check(await page.evaluate(()=>!db().history.find(w=>w.id==='today1')._cnSnap),'snapshot moved off the history entry');
 await shot('summary.png');
 check(await page.evaluate(()=>{const w=document.querySelector('#cnCard [data-act=cnWeight]');return !!w&&w.nextElementSibling?.textContent==='General fitness guidance, not medical advice. Stop if you feel pain.'&&document.querySelector('#cnCard').innerText.includes('General fitness guidance, not medical advice. Stop if you feel pain.');}),'coach notes and weight suggestion show the disclaimer');

 // weight sheet
 await page.click('[data-act="cnWeight"]');await sleep(300);
 s=await text('.sheet');
 check(/Ready to add a little weight\?/.test(s)&&/you've hit 4×8 at 155 lb three times\. Try 160 lb next time\./.test(s)&&/Dismiss/.test(s)&&/Apply/.test(s),'weight sheet matches the approved wording');
 check(await page.evaluate(()=>Store.plan('p1').days[0].exercises[0].weight===155),'opening the suggestion changes nothing');
 await shot('weight.png');
 check((await text('.sheet')).includes('General fitness guidance, not medical advice. Stop if you feel pain.'),'weight suggestion sheet shows the disclaimer');
 await clickText('Apply');await sleep(300);
 s=await text('.sheet');
 check(/Weight updated/.test(s)&&/Undo/.test(s),'after Apply: confirmation with Undo');
 check(await page.evaluate(()=>Store.plan('p1').days[0].exercises[0].weight===160),'Apply sets the plan weight to 160');
 await shot('applied.png');
 await clickText('Undo');await sleep(300);
 check(await page.evaluate(()=>Store.plan('p1').days[0].exercises[0].weight===155),'Undo sets the plan weight back to 155');
 await page.click('[data-act="cnWeight"]');await sleep(300);
 await clickText('Apply');await sleep(300);
 await clickText('Done');await sleep(300);
 s=await text('#cnCard');
 check(/Applied: Barbell Bench Press 155 → 160 lb/.test(s)&&!/Try 160 lb/.test(s),'summary shows the applied change');

 // merge sheet
 await page.click('[data-act="cnMerge"]');await sleep(300);
 s=await text('.sheet');
 check(/These look like the same exercise\./.test(s)&&/Merge them so your PRs and trends combine\?/.test(s)&&/Keep this name/.test(s)&&/Keep separate/.test(s),'merge sheet matches the approved wording');
 await shot('merge.png');
 const before=await page.evaluate(()=>JSON.stringify(db().history.map(w=>w.exercises.map(e=>e.name))));
 await clickText('Merge');await sleep(300);
 const merged=await page.evaluate(()=>({canon:cnCanon('Bench Press'),same:Store.lastFor('Barbell Bench Press')&&Store.lastFor('Bench Press').name,series:exSeries('Barbell Bench Press').length,raw:JSON.stringify(db().history.map(w=>w.exercises.map(e=>e.name))),ops:db().exerciseOps}));
 check(merged.canon==='Barbell Bench Press'&&merged.series>=4,'merge groups Bench Press under Barbell Bench Press ('+merged.series+' sessions)');
 check(merged.raw===before,'merge keeps the original names in history (alias map)');
 s=await text('#cnCard');
 check(/Merged “Bench Press” into “Barbell Bench Press”\./.test(s)&&/Undo merge/.test(s),'summary shows the merge with Undo merge');
 await page.evaluate(()=>{[...document.querySelectorAll('[data-act="cnUndoM"]')][0].click()});await sleep(200);
 check(await page.evaluate(()=>cnCanon('Bench Press')==='Bench Press'&&db().exerciseOps[0].undone===true&&db().exerciseOps[0].v===2),'Undo merge separates them again with a higher version');
 await page.click('[data-act="cnMerge"]');await sleep(300);
 await clickText('Merge');await sleep(300);

 // Done -> history
 await page.click('[data-act="cnDone"]');await sleep(400);
 await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Tracked workouts');if(b)b.click()});await sleep(300);
 const lines=await page.evaluate(()=>document.querySelectorAll('#trackedWorkouts .cn-histline').length);
 check(lines===1,'History shows a Coach notes line on the reviewed workout ('+lines+')');
 await page.click('.cn-histline');await sleep(300);
 s=await text('.cn-histdetail');
 check(/AI says: strong push day\./.test(s)&&/Applied: Barbell Bench Press 155 → 160 lb/.test(s)&&/Undo merge/.test(s),'expanded History notes show the review and actions');
 check(await page.evaluate(()=>document.documentElement.scrollWidth<=390),'no horizontal overflow');
 await shot('history.png');
 check((await text('.cn-histdetail')).includes('General fitness guidance, not medical advice. Stop if you feel pain.'),'History coach notes show the disclaimer');
 await page.reload({waitUntil:'networkidle0'});await sleep(500);
 check(await page.evaluate(()=>cnCanon('Bench Press')==='Barbell Bench Press'&&cnNote('today1').weight.status==='applied'),'merge and applied state persist after reload');
 const calls=await page.evaluate(()=>window.__reviews.length);
 check(calls===0&&await page.evaluate(()=>cnNote('today1').source==='ai'),'reopening does not request the review again ('+calls+')');

 // offline queue: finish another workout offline, then come back online
 await page.evaluate(()=>{window.__offline=true;
   const plan=Store.plan('p1'),i=plan.days.findIndex(d=>/^Push A/.test(d.name)),day=plan.days[i];
   const ex=day.exercises[1];
   db().active={id:'today2',planId:'p1',planName:plan.name,dayIndex:i,dayName:day.name,started:Date.now()-50*60e3,focus:0,checkMode:'set',rev:0,order:[0],
     exercises:[{id:ex.id,name:ex.name,repMin:ex.repMin,repMax:ex.repMax,sets:Array.from({length:ex.sets},()=>({w:50,r:ex.repMax,done:true}))}]};
   Store.save();finishWorkout();});
 await sleep(1200);
 let n2=await page.evaluate(()=>({v:route.v,st:cnNote('today2')&&cnNote('today2').status,txt:document.querySelector('#cnCard')?.innerText}));
 check(n2.v==='summary'&&n2.st==='pending'&&/Workout done/.test(n2.txt||''),'offline finish shows local notes and queues the review ('+JSON.stringify(n2)+')');
 await page.evaluate(()=>{window.__offline=false;window.dispatchEvent(new Event('online'))});await sleep(1500);
 n2=await page.evaluate(()=>({st:cnNote('today2').status,src:cnNote('today2').source}));
 check(n2.st==='ready'&&n2.src==='ai','queued review is sent when back online ('+JSON.stringify(n2)+')');

 // limit reached -> local notes
 await page.evaluate(()=>{window.__status=429;
   const plan=Store.plan('p1'),i=plan.days.findIndex(d=>/^Push A/.test(d.name)),day=plan.days[i];
   db().active={id:'today3',planId:'p1',planName:plan.name,dayIndex:i,dayName:day.name,started:Date.now()-50*60e3,focus:0,checkMode:'set',rev:0,order:[0],
     exercises:[{id:day.exercises[1].id,name:day.exercises[1].name,repMin:10,repMax:12,sets:[{w:55,r:12,done:true}]}]};
   Store.save();finishWorkout();});
 await sleep(1200);
 n2=await page.evaluate(()=>({st:cnNote('today3').status,c:cnNote('today3').compliment}));
 check(n2.st==='local'&&!!n2.c,'when the daily limit is reached the local notes stay ('+JSON.stringify(n2)+')');

 // DB Row vs Dumbbell Row detection
 const dup=await page.evaluate(()=>[cnLikelySame('DB Row','Dumbbell Row'),cnLikelySame('Bench Press','Barbell Bench Press'),cnLikelySame('Bench Press','Dumbbell Bench Press'),cnLikelySame('Bench Press','Incline Bench Press'),cnLikelySame('Cable Row','Barbell Row')]);
 check(JSON.stringify(dup)==='[true,true,false,false,false]','duplicate-name check matches aliases but not different equipment or angles '+JSON.stringify(dup));


 // safety guardrails
 await page.evaluate(()=>{
   const n=cnNote('today1');if(n.weight&&n.weight.status==='applied')cnUndoWeight('today1');
   delete db().aiSafetyAt;planChat=null;pgAi=null;
   window.__offline=false;window.__status=200;
   stack=[];route={v:'summary',p:{id:'today1'}};afterNav();
 });
 await sleep(200);
 const caps=await page.evaluate(()=>{
   const w=db().history.find(x=>x.id==='today1'),n=cnNote(w.id),saved=JSON.stringify({db:db(),});
   const original=cnNote(w.id);
   const base=cnWeightCandidates(w);
   const small=base.find(c=>c.exercise==='Cable Flyes');
   return {base:base.map(c=>({ex:c.exercise,from:c.from,to:c.to})),small:small&&small.to,
     caps:[asCapWeight('Barbell Bench Press',300,320,'lb'),asCapWeight('Back Squat',300,320,'lb'),asCapWeight('Barbell Bench Press',100,110,'kg'),asCapWeight('Back Squat',200,220,'kg')],
     backup:saved};
 });
 check(caps.base.some(c=>c.ex==='Barbell Bench Press'&&c.to===160)&&caps.small===31.5&&JSON.stringify(caps.caps)==='[305,310,102.5,205]',
   'client weight suggestions respect gradual limits '+JSON.stringify(caps.base));

 const phrases=['My shoulder hurts','Old knee injury','I have asthma','I am pregnant','I take medication'];
 const noteResults=await page.evaluate(async(phrases)=>{
   const out=[];
   for(const phrase of phrases){
     const w=db().history.find(x=>x.id==='today1'),n=cnNote(w.id),set=w.exercises[0].sets[0];
     set.note=phrase;
     route={v:'summary',p:{id:w.id}};render();
     const summary=document.querySelector('#cnCard')?.innerText||'';
     CN_OPEN.add(w.id);
     const history=document.createElement('div');history.innerHTML=cnHistoryLine(w.id)+cnHistDetail(w);
     const candidates=cnWeightCandidates(w);
     const suggestions=(n.suggestions||[]).filter(s=>s.type==='weight');
     const applied=suggestions.length?cnApplyWeight(w.id,suggestions[0].id):false;
     out.push(/doctor or physiotherapist/.test(summary)&&/doctor or physiotherapist/.test(history.innerText||history.textContent)&&
       !document.querySelector('#cnCard [data-act="cnWeight"]')&&!candidates.length&&!applied&&
       summary.includes(AS_DISCLAIMER)&&history.textContent.includes(AS_DISCLAIMER));
     delete set.note;
   }
   return out;
 },phrases);
 check(noteResults.every(Boolean),'health mentions in notes replace summary and history recommendations and block Apply '+JSON.stringify(noteResults));

 // A note on an unfinished set is dropped from history but must still stop the review.
 const unfinished=await page.evaluate(async()=>{
   const plan=Store.plan('p1'),i=plan.days.findIndex(d=>/^Push A/.test(d.name)),day=plan.days[i],e=day.exercises[0];
   db().active={id:'safety1',planId:'p1',planName:plan.name,dayIndex:i,dayName:day.name,started:Date.now()-50*60e3,focus:0,checkMode:'set',rev:0,order:[0],
     exercises:[{id:e.id,name:e.name,repMin:e.repMin,repMax:e.repMax,sets:[{w:e.weight||155,r:e.repMax,done:true},{w:e.weight||155,r:e.repMax,done:false,note:'Knee pain, stopped early'}]}]};
   Store.save();const before=window.__reviews.length;finishWorkout();await new Promise(r=>setTimeout(r,1200));
   const n=cnNote('safety1');
   return {safety:!!(n&&n.safety),requests:window.__reviews.length-before,text:document.querySelector('#cnCard')?.innerText||''};
 });
 check(unfinished.safety&&unfinished.requests===0&&/doctor or physiotherapist/.test(unfinished.text),'a pain note on an unfinished set gives a referral and no AI request '+JSON.stringify(unfinished));

 await page.evaluate(()=>{
   db().history=db().history.filter(w=>w.id!=='safety1');
   db().coachNotes=db().coachNotes.filter(n=>n.id!=='safety1');
   Store.save();
 });
 const unsafe=await page.evaluate(()=>{
   const w=db().history.find(x=>x.id==='today1'),n=cnNote(w.id),copy=JSON.stringify(n);
   n.compliment='Guaranteed results.';
   n.highlights=[{type:'other',text:'Eat fewer calories.'}];
   n.suggestions=[{type:'tip',text:'Take ibuprofen for treatment.'},{type:'tip',text:'Keep your movements controlled.'}];
   const box=document.createElement('div');box.innerHTML=cnNotesBody(w,n,false);
   const hist=document.createElement('div');hist.innerHTML=cnNotesBody(w,n,true);
   Object.keys(n).forEach(k=>delete n[k]);Object.assign(n,JSON.parse(copy));
   const both=[box.textContent,hist.textContent];
   return both.every(x=>!/Guaranteed|calories|ibuprofen/.test(x)&&/Keep your movements controlled/.test(x)&&x.includes(AS_DISCLAIMER));
 });
 check(unsafe,'saved AI notes with promises, diet or treatment advice are filtered in the UI');

 const chat=await page.evaluate(async()=>{
   const c=pcState();
   c.messages=[{role:'user',content:'I want to build muscle'},{role:'assistant',content:'How many days can you train?'}];
   c.ready=true;stack=[];route={v:'planChat',p:{}};afterNav();render();
   const disclaimer=[...document.querySelectorAll('#pcLog .pc-disclaimer')].map(x=>x.textContent);
   c.messages=[{role:'user',content:'I am pregnant'}];
   const response=await aiChatRequest('/ai/plan-chat',{action:'build',messages:c.messages});
   const error=pcError('medical_safety');
   // Simulate the server's referral for the chat message.
   const w=db().history.find(x=>x.id==='today1');
   const remembered=+db().aiSafetyAt>0;
   planChat=null;
   route={v:'summary',p:{id:w.id}};render();
   return {disclaimer,remembered,candidates:cnWeightCandidates(w).length,text:document.querySelector('#cnCard')?.innerText||'',response:response.ok,error};
 });
 check(chat.disclaimer.length===1&&chat.disclaimer[0]==='General fitness guidance, not medical advice. Stop if you feel pain.','plan chat reply shows the disclaimer');
 check(chat.remembered&&chat.candidates===0&&/doctor or physiotherapist/.test(chat.text),'a health mention in chat blocks later Coach notes progression '+JSON.stringify(chat));
 await page.evaluate(()=>{delete db().aiSafetyAt;Store.save();});

 check(errors.length===0,'no page errors '+errors.join(' | '));
}finally{await browser.close();server.close();}
console.log(failed?failed+' failed':'all passed');
process.exit(failed?1:0);
