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
const PPL=JSON.parse(fs.readFileSync(process.env.PPL_PLAN||'/workspace/marketing-ppl-work/alex-ppl-plan.json','utf8'));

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

 // weight sheet
 await page.click('[data-act="cnWeight"]');await sleep(300);
 s=await text('.sheet');
 check(/Ready to add a little weight\?/.test(s)&&/you've hit 4×8 at 155 lb three times\. Try 160 lb next time\./.test(s)&&/Dismiss/.test(s)&&/Apply/.test(s),'weight sheet matches the approved wording');
 check(await page.evaluate(()=>Store.plan('p1').days[0].exercises[0].weight===155),'opening the suggestion changes nothing');
 await shot('weight.png');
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
 await page.reload({waitUntil:'networkidle0'});await sleep(500);
 check(await page.evaluate(()=>cnCanon('Bench Press')==='Barbell Bench Press'&&cnNote('today1').weight.status==='applied'),'merge and applied state persist after reload');
 const calls=await page.evaluate(()=>window.__reviews.length);
 check(calls===0&&await page.evaluate(()=>cnNote('today1').source==='ai'),'reopening does not request the review again ('+calls+')');

 // offline queue: finish another workout offline, then come back online
 await page.evaluate(()=>{window.__offline=true;
   const plan=Store.plan('p1'),i=plan.days.findIndex(d=>/^Push A/.test(d.name)),day=plan.days[i];
   db().active={id:'today2',planId:'p1',planName:plan.name,dayIndex:i,dayName:day.name,started:Date.now()-50*60e3,focus:0,checkMode:'set',rev:0,order:[0],
     exercises:[{id:day.exercises[1].id,name:day.exercises[1].name,repMin:10,repMax:12,sets:[{w:55,r:12,done:true}]}]};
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

 check(errors.length===0,'no page errors '+errors.join(' | '));
}finally{await browser.close();server.close();}
console.log(failed?failed+' failed':'all passed');
process.exit(failed?1:0);
