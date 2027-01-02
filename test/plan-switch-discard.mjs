// v52: switching plans warns before discarding an unfinished workout.
// Run: node test/plan-switch-discard.mjs
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import {fileURLToPath} from 'url';
import {chromePath, artifactDir} from './browser-env.mjs';

const require=createRequire(import.meta.url);
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
function loadPlaywright(){
 const candidates=[process.env.PLAYWRIGHT_MODULE,'playwright','playwright-core',
  '/usr/local/lib/pnpm/5/.pnpm/node_modules/playwright',
  '/workspace/simplelift-mockups/swipe-hints/tools/node_modules/playwright'].filter(Boolean);
 for(const c of candidates){try{return require(c)}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e}}
 throw new Error('Playwright is required to run this test');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const {chromium}=loadPlaywright();

const makePlan=(id,name,day)=>({id,name,created:1,next:0,days:[0,1].map(i=>({
 id:id+'-d'+i,name:i===0?day:day+' B',rest:false,exercises:[{
 id:id+'-e'+i,name:i===0?'Barbell Bench Press':'Squat',sets:3,repMin:8,repMax:10,weight:100,rest:90,note:''}]
}))});
const P1=makePlan('p1','Original plan','Original push');
const P2=makePlan('p2','Second plan','Second workout');
const server=http.createServer((req,res)=>{
 let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';
 if(u==='/favicon.ico'){res.writeHead(204);res.end();return}
 const file=path.join(ROOT,u);
 if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return}
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
let browser,checks=0;
function check(c,m){assert.ok(c,m);checks++;console.log('ok:',m.split(' — ')[0])}
const shots=process.env.SHOTS||'';

try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 while(server.address().port===8766){await new Promise(r=>server.close(r));await new Promise(r=>server.listen(0,'127.0.0.1',r))}
 browser=await chromium.launch({executablePath:chromePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});
 await context.addInitScript(()=>{
  const seed=()=>{try{if(!localStorage.getItem('simplelift_auth')){
   localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'tester@example.test',verified:true,plan:'paid'}));
   localStorage.setItem('simplelift_owner','tester@example.test');
  }}catch(e){}};
  const clear=Storage.prototype.clear;
  Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed()};
  seed();
  window.fetch=async()=>new Response('{}',{status:200});
 });
 const page=await context.newPage();
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.route('**/*',route=>{
  const u=route.request().url();
  if(u.startsWith('http://127.0.0.1:')||u.startsWith('data:')||u.startsWith('blob:'))return route.continue();
  return route.abort();
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/?dev=1',{waitUntil:'domcontentloaded'});
 await page.evaluate(plans=>{
  localStorage.clear();
  localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
  localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');localStorage.setItem('simplelift_bgalert_asked','1');
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46},plans,activePlanId:'p1',history:[],active:null,updatedAt:1}));
 },[P1,P2]);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('.daycard');
 await sleep(300);

 const state=()=>page.evaluate(()=>({
  plan:db().activePlanId,plans:db().plans.length,active:db().active?db().active.id:null,
  stored:JSON.parse(localStorage.getItem('simplelift_v1')).active,
  history:db().history.length,view:route.v,timer:!!timer,
  dialog:document.querySelector('.sheet-bg')?.innerText||'',
  title:document.querySelector('#title').textContent,
  day:document.querySelector('#view .daycard .dayname')?.textContent.trim()||''
 }));
 async function reset(workout=true){
  await page.evaluate(async({plans,workout})=>{
   document.querySelectorAll('.sheet-bg').forEach(x=>x.remove());
   stopTimer();db().active=null;db().plans=structuredClone(plans);db().activePlanId='p1';db().history=[];
   draft=null;planChat=null;ai=null;Store.save();stack=[];route={v:'home',p:{}};afterNav();
   if(workout){
    await startWorkout(0);db().active.exercises[0].sets[0].done=true;Store.save();
    runTimer(Date.now()+90000,90000,0);
   }
   stack=[];route={v:'plans',p:{}};afterNav();
  },{plans:[P1,P2],workout});
 }
 async function click(sel){await page.locator(sel).first().evaluate(el=>el.click());await sleep(80)}
 async function warning(label){
  const s=await state();
  check(s.dialog.includes('Unfinished workout')&&s.dialog.includes('Original push')&&s.dialog.includes('Discard & switch')&&s.dialog.includes('Keep workout'),
   label+' shows the warning — '+JSON.stringify(s.dialog));
  return s;
 }
 async function choose(confirm){await click('.sheet-bg [data-sv="'+(confirm?'0':'1')+'"]')}
 async function fresh(label,expected){
  let s=await state();
  if(expected)check(s.plan===expected,label+' activates the selected plan');
  else check(s.plan!=='p1',label+' activates a new plan');
  check(!s.active&&!s.stored&&!s.timer&&s.history===0&&!s.dialog,label+' discards the unsaved workout and stops the timer — '+JSON.stringify({...s,stored:s.stored?s.stored.id:null}));
  await page.locator('#tabs [data-tab="plans"]').tap();await sleep(80);
  await page.locator('#tabs [data-tab="home"]').tap();await sleep(80);
  s=await state();
  const expectedDay=await page.evaluate(()=>{const p=Store.activePlan();return p.days[homeCurrentDay(p)].name});
  const resumed=await page.locator('[data-act="resume"]').count();
  check(s.view==='home'&&!resumed&&s.day.includes(expectedDay)&&s.title.startsWith('Today'),label+' opens the new plan on a fresh Today screen — '+JSON.stringify({...s,stored:s.stored?s.stored.id:null}));
 }
 async function unchanged(label,before){
  const s=await state();
  check(s.plan===before.plan&&s.active===before.active&&s.plans===before.plans&&s.timer&&!s.dialog,
   label+' cancel keeps the old plan and unfinished workout — '+JSON.stringify({...s,stored:s.stored?s.stored.id:null}));
 }

 await reset();
 let before=await state();
 await click('[data-act="activate"][data-id="p2"]');
 await warning('Plans -> Use');
 if(shots)await page.screenshot({path:path.join(shots,'after-mobile.png')});
 await choose(false);await unchanged('Plans -> Use',before);
 await click('[data-act="activate"][data-id="p2"]');
 await warning('Plans -> Use retry');
 await page.keyboard.press('Escape');await sleep(80);
 await unchanged('Plans -> Use Escape',before);
 await click('[data-act="activate"][data-id="p2"]');
 await warning('Plans -> Use confirm');
 await choose(true);
 await fresh('Plans -> Use','p2');

 await page.reload({waitUntil:'domcontentloaded'});await sleep(300);
 let s=await state();
 check(s.plan==='p2'&&!s.active&&s.view==='home','Discarded workout stays discarded after reloading');

 async function openPrebuilt(){
  await page.evaluate(()=>{
   PB.S.a={goal:'muscle',equip:'body',days:3,level:'beginner',mins:30};
   ACT.pbOpen({dataset:{id:Prebuilt.library()[0].id}});
  });
 }
 await reset();before=await state();
 await openPrebuilt();
 await click('[data-act="pbStart"]');await warning('Pre-built plan');
 await choose(false);await unchanged('Pre-built plan',before);
 await click('[data-act="pbStart"]');await warning('Pre-built plan retry');
 await choose(true);
 s=await state();check(s.view==='home','Confirmed pre-built plan lands directly on Today');
 await fresh('Pre-built plan');

 await reset(false);
 await click('[data-act="activate"][data-id="p2"]');
 s=await state();check(!s.dialog&&s.plan==='p2','Switching plans without an unfinished workout does not warn');
 await reset(false);await openPrebuilt();
 await click('[data-act="pbStart"]');
 s=await state();check(!s.dialog&&s.plan!=='p1'&&s.view==='home','Starting a pre-built plan without an unfinished workout does not warn');

 await reset();before=await state();
 await click('[data-act="edit"][data-id="p1"]');
 await page.evaluate(()=>{draft.name='Original plan edited'});
 await click('[data-act="savePlan"]');
 s=await state();
 check(!s.dialog&&s.plan==='p1'&&s.active===before.active&&s.timer,'Editing and saving the same active plan keeps its workout without warning');
 check(await page.evaluate(()=>Store.plan('p1').name==='Original plan edited'),'Same-plan edit is saved');

 const flows={
  'Plan editor':async()=>page.evaluate(()=>{const p=clone(Store.plan('p2'));p.id=Store.uid();openDraft(p);draft._new=1;go('editor')}),
  'AI plan builder':async()=>page.evaluate(()=>{
   const p=clone(Store.plan('p2'));p.id=Store.uid();openDraft(p);draft._new=1;draft._flow='ai';ai={step:0};flowSet({ai:{step:0},at:'ai'});go('editor');
  }),
  'Plan chat':async()=>page.evaluate(()=>{const c=pcState();const p=clone(Store.plan('p2'));p.id=Store.uid();c.plan=p;go('planChatPreview')})
 };
 for(const [name,open] of Object.entries(flows)){
  const action=name==='Plan chat'?'[data-act="pcStart"]':'[data-act="savePlan"]';
  await reset();before=await state();await open();
  await click(action);await warning(name);
  await choose(false);await unchanged(name,before);
  if(name==='AI plan builder')check(await page.evaluate(()=>route.v==='editor'&&!!draft._new&&draft._flow==='ai'&&!!ai),'Cancel keeps the AI draft in the editor');
  if(name==='Plan chat')check(await page.evaluate(()=>!!planChat&&!!planChat.plan),'Cancel keeps the plan chat');
  await click(action);await warning(name+' retry');await choose(true);
  s=await state();check(s.view==='home',name+' lands directly on Today after confirming');
  await fresh(name);
 }

 // Importing a shared plan only adds it to the list; using it is the switch.
 await reset();before=await state();
 await page.evaluate(()=>{
  Object.assign(PlanShare.R,{id:'abcdefgh',state:'ready',err:'',plan:{name:'Shared plan',days:[{name:'Shared workout',rest:false,exercises:[{name:'Squat',sets:3,repMin:5,repMax:5}]}]}});
  stack=[];go('shared',{},false);
 });
 await click('[data-act="psAdd"]');
 s=await state();
 check(!s.dialog&&s.plan==='p1'&&s.active===before.active&&s.plans===3,'Adding a shared plan to the list keeps the current workout');
 const shared=await page.evaluate(()=>db().plans.find(p=>p.name==='Shared plan').id);
 await click('[data-act="activate"][data-id="'+shared+'"]');await warning('Shared plan -> Use');
 await choose(false);before.plans=3;await unchanged('Shared plan -> Use',before);
 await click('[data-act="activate"][data-id="'+shared+'"]');await warning('Shared plan -> Use retry');await choose(true);
 await fresh('Shared plan -> Use',shared);

 // With no active plan left, importing a shared plan activates it automatically.
 await reset();
 await page.evaluate(()=>{
  db().activePlanId=null;Store.save();
  Object.assign(PlanShare.R,{id:'abcdefgh',state:'ready',err:'',plan:{name:'Shared fallback',days:[{name:'Shared workout',rest:false,exercises:[{name:'Squat',sets:3,repMin:5,repMax:5}]}]}});
  stack=[];go('shared',{},false);
 });
 before=await state();
 await click('[data-act="psAdd"]');await warning('Shared plan auto-activation');
 await choose(false);await unchanged('Shared plan auto-activation',before);
 await click('[data-act="psAdd"]');await warning('Shared plan auto-activation retry');await choose(true);
 await fresh('Shared plan auto-activation');

 await reset();
 await click('[data-act="delPlan"][data-id="p1"]');await choose(true);
 await warning('Deleting the active plan');
 await choose(false);
 s=await state();check(s.plan==='p1'&&!!s.active&&s.plans===2,'Canceling keeps the plan and its unfinished workout');
 await click('[data-act="delPlan"][data-id="p1"]');await choose(true);
 await warning('Deleting the active plan retry');await choose(true);
 await fresh('Deleting the active plan','p2');

 await reset();
 const langs=['en','es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id'];
 const translations=await page.evaluate(async langs=>{
  const out=[];
  for(const l of langs){
   await I18N.use(l);
   out.push({l,values:['plans.switchQ','plans.switchMsg','plans.switchDiscard','plans.switchKeep'].map(k=>t(k,{day:'Original push'}))});
  }
  return out;
 },langs);
 for(const x of translations){
  check(x.values.every(v=>v&&!v.startsWith('plans.switch'))&&x.values[1].includes('Original push')&&!x.values[1].includes('{day}'),'Translation '+x.l);
  if(x.l!=='en')check(x.values[0]!==translations[0].values[0],'Translation '+x.l+' is not English');
 }
 await page.evaluate(async()=>{await I18N.use('ar');stack=[];route={v:'plans',p:{}};afterNav()});
 await click('[data-act="activate"][data-id="p2"]');
 check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Arabic warning fits a 360px screen');
 if(shots)await page.screenshot({path:path.join(shots,'after-arabic.png')});
 await choose(false);
 await page.evaluate(async()=>{await I18N.use('en')});
 if(shots){
  await page.setViewportSize({width:1280,height:800});
  await click('[data-act="activate"][data-id="p2"]');
  await page.screenshot({path:path.join(shots,'after-desktop.png')});
  await choose(false);
 }

 check(errors.length===0,'No console or page errors: '+JSON.stringify(errors));
 console.log(checks+' checks passed');
}finally{
 if(browser)await browser.close();
 await new Promise(r=>server.close(r));
}
