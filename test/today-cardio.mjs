// v52: separate Cardio card on Today, showing cardio logged during the current local calendar day.
// Run: node test/today-cardio.mjs (CARDIO_SHOTS=<dir> saves the two phone screenshots)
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
const {chromium}=loadPlaywright();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ex=(id,name)=>({id,name,sets:3,repMin:8,repMax:8,weight:100,rest:90,note:''});
const PLAN={id:'p1',name:'Upper / Lower 4-Day',created:1,next:1,schedule:'rotate',days:[
 {id:'d0',name:'Upper A',rest:false,exercises:[ex('e0','Barbell Bench Press')]},
 {id:'d1',name:'Lower A',rest:false,exercises:[ex('e1','Barbell Back Squat'),ex('e2','Romanian Deadlift')]},
 {id:'d2',name:'Rest',rest:true,exercises:[]},
 {id:'d3',name:'Upper B',rest:false,exercises:[ex('e3','Overhead Press')]},
 {id:'d4',name:'Rest',rest:true,exercises:[]},
 {id:'d5',name:'Lower B',rest:false,exercises:[]},
 {id:'d6',name:'Rest',rest:true,exercises:[]}
]};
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
function check(c,m){assert.ok(c,m);checks++;console.log('ok:',m)}

try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 if(server.address().port===8766){await new Promise(r=>server.close(r));await new Promise(r=>server.listen(0,'127.0.0.1',r))}
 browser=await chromium.launch({executablePath:chromePath(),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,
  colorScheme:'dark',timezoneId:'America/Edmonton',serviceWorkers:'block'});
 await context.addInitScript(()=>{
  const seed=()=>{try{if(!localStorage.getItem('simplelift_auth')){
   localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'tester@example.test',verified:true,plan:'paid'}));
   localStorage.setItem('simplelift_owner','tester@example.test');
  }}catch(e){}};
  const clear=Storage.prototype.clear;
  Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed()};
  seed();
  window.fetch=async()=>new Response('{}',{status:200});

  // A movable clock that survives reloads. Start in the evening, when UTC is already the next day.
  const RealDate=Date,realNow=RealDate.now.bind(RealDate);
  if(!sessionStorage.getItem('testClockOffset')){
   const initial=RealDate.parse('2026-12-29T02:00:00Z');
   sessionStorage.setItem('testClockOffset',String(initial-realNow()));
  }
  const now=()=>realNow()+Number(sessionStorage.getItem('testClockOffset')||0);
  class TestDate extends RealDate{
   constructor(...args){if(args.length)super(...args);else super(now())}
   static now(){return now()}
  }
  window.Date=TestDate;
 });
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.route('**/*',route=>{
  const u=route.request().url();
  if(u.startsWith('http://127.0.0.1:')||u.startsWith('data:')||u.startsWith('blob:'))return route.continue();
  return route.abort();
 });
 const base='http://127.0.0.1:'+server.address().port+'/?dev=1';
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.evaluate(plan=>{
  localStorage.clear();
  localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
  localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');localStorage.setItem('simplelift_bgalert_asked','1');
  const cardio=(id,date,type,notes)=>({id,date,kind:'cardio',planId:'p1',planName:plan.name,dayName:'Cardio',units:'lb',minutes:10,cardio:{sec:600,type,notes},exercises:[]});
  const history=[
   cardio('yesterday',new Date(2026,11,27,23,59,59).getTime(),'swim','Yesterday swim'),
   cardio('tomorrow',new Date(2026,11,29,0,0,0).getTime(),'row','Future row')
  ];
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46},plans:[plan],activePlanId:'p1',history,active:null,updatedAt:1}));
 },PLAN);
 async function reload(){
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForSelector('.daycard');
  await sleep(350);
 }
 await reload();
 const shots=process.env.CARDIO_SHOTS||artifactDir('today-cardio');
 fs.mkdirSync(shots,{recursive:true});
 async function shot(name){
  await page.evaluate(()=>{scrollTo(0,0);const t=document.querySelector('#toast');if(t)t.className='';if(document.activeElement)document.activeElement.blur()});
  await sleep(450);
  await page.screenshot({path:path.join(shots,name)});
 }
 const entries=()=>page.locator('#todayCardio .cd-entry').evaluateAll(els=>els.map(e=>({id:e.dataset.cd,text:e.innerText})));
 async function placement(label){
  const r=await page.evaluate(()=>{
   const day=document.querySelector('#view .daycard'),cd=document.querySelector('#todayCardio');
   if(!day||!cd)return {ok:false};
   return {ok:day.nextElementSibling===cd&&!day.contains(cd)&&cd.getBoundingClientRect().top>=day.getBoundingClientRect().bottom&&
    !day.querySelector('[data-act="cardioOpen"],.cd-entry')&&cd.querySelectorAll('[data-act="cardioOpen"]').length===1&&
    document.querySelectorAll('#view [data-act="cardioOpen"]').length===1&&document.querySelectorAll('#todayCardio').length===1&&
    document.documentElement.scrollWidth<=innerWidth+1};
  });
  check(r.ok,label+': one separate Cardio card below the day card, with one Add cardio button');
 }
 async function add(selector,type,min,notes='',sec='0'){
  await page.locator(selector+' [data-act="cardioOpen"]').click();
  await page.waitForSelector('.sheet.cardio-sheet #cardioLog');
  await page.fill('#cdMin',String(min));
  await page.fill('#cdSec',String(sec));
  if(type)await page.locator('.cardio-sheet [data-act="cardioType"][data-v="'+type+'"]').click();
  await page.fill('#cdNotes',notes);
  await page.locator('.cardio-sheet [data-sv="0"]').click();
  await page.waitForSelector('.sheet.cardio-sheet',{state:'detached'});
 }
 async function home(sel=1){
  await page.evaluate(sel=>{stack=[];route={v:'home',p:{sel}};afterNav();scrollTo(0,0)},sel);
  await sleep(300);
 }
 async function setTime(y,m,d,h,mi,s=0){
  await page.evaluate(args=>{
   const target=new Date(...args).getTime();
   const offset=Number(sessionStorage.getItem('testClockOffset')||0);
   sessionStorage.setItem('testClockOffset',String(offset+target-Date.now()));
  },[y,m,d,h,mi,s]);
 }

 await placement('Workout day');
 check((await entries()).length===0,'Yesterday and future cardio do not appear in Today');
 check(await page.evaluate(()=>new Date().toISOString().slice(0,10)==='2026-12-29'&&document.querySelector('#todayCardio').dataset.day==='2026-12-28'),
  'Today uses the local calendar date even when UTC is already tomorrow');
 await shot('today-cardio-empty.png');

 await page.locator('#todayCardio [data-act="cardioOpen"]').click();
 await page.locator('.cardio-sheet [data-sv="1"]').click();
 await page.waitForSelector('.sheet.cardio-sheet',{state:'detached'});
 check((await entries()).length===0,'Canceling the cardio logger adds nothing');

 await add('#todayCardio','run',20,'Easy 3 km');
 let list=await entries();
 check(list.length===1&&/Run/.test(list[0].text)&&/20 min/.test(list[0].text)&&/Easy 3 km/.test(list[0].text),
  'Saved cardio appears immediately with activity, duration and notes');
 check(await page.locator('#todayCardio .cd-remove').count()===1,'Logged cardio has a remove control');
 await placement('After saving');
 await shot('today-cardio-logged.png');

 await reload();
 list=await entries();
 check(list.length===1&&/Easy 3 km/.test(list[0].text),'Cardio persists after reloading on the same day');
 await page.locator('#tabs [data-tab="plans"]').click();
 await page.waitForFunction(()=>route.v==='plans');
 await page.locator('#tabs [data-tab="home"]').click();
 await page.waitForSelector('#todayCardio');
 check((await entries()).length===1,'Cardio persists after navigating away and back');

 const cdp=await context.newCDPSession(page);
 async function swipe(selector,direction='left'){
  await page.locator(selector).scrollIntoViewIfNeeded();
  const y=await page.locator(selector).evaluate(el=>{const r=el.getBoundingClientRect();return r.top+Math.min(r.height/2,30)});
  const x=direction==='left'?310:80,dx=direction==='left'?-230:230;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  for(let i=1;i<=8;i++){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+2,id:1}]});
   await sleep(16);
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await sleep(400);
 }
 await home(1);
 await swipe('#todayCardio h3');
 check(await page.evaluate(()=>!!document.querySelector('.daycard .restbox')),'Swiping across the Cardio card opens the next day');
 await placement('Rest day');
 check((await entries()).length===1,'Rest day shows the same cardio logged today');
 await add('#todayCardio','walk',15,'Rest day walk');
 check((await entries()).length===2,'Adding cardio on a rest day shows both entries');
 await swipe('.daycard .restbox','right');
 check(await page.evaluate(()=>document.querySelector('.daytab.on').dataset.i==='1')&&(await entries()).length===2,
  'Swiping back to the workout keeps today\'s cardio');
 await home(5);
 await placement('Day without exercises');
 await home(0);
 await placement('Another workout day');
 check((await entries()).length===2,'Browsing another workout day still shows cardio logged today');

 // Delete with the existing confirmation.
 await page.locator('#todayCardio .cd-entry').filter({hasText:'Rest day walk'}).locator('.cd-remove').click();
 await page.locator('.sheet [data-sv="1"]').click();
 await page.waitForSelector('.sheet',{state:'detached'});
 check((await entries()).length===2,'Canceling deletion keeps the cardio entry');
 await page.locator('#todayCardio .cd-entry').filter({hasText:'Rest day walk'}).locator('.cd-remove').click();
 await page.locator('.sheet [data-sv="0"]').click();
 await page.waitForFunction(()=>document.querySelectorAll('#todayCardio .cd-entry').length===1);
 check(await page.evaluate(()=>!db().history.some(w=>w.cardio&&w.cardio.notes==='Rest day walk')),'Confirming deletion removes the cardio entry');

 // Active workout keeps its own cardio controls.
 await home(1);
 await page.locator('.daycard [data-act="start"]').click();
 await page.waitForSelector('.sess-cardio');
 check(await page.locator('#todayCardio').count()===0&&await page.locator('.sess-cardio [data-act="cardioOpen"]').count()===1,
  'Active workout retains its own Add cardio button');
 await add('.sess-cardio','bike',12,'During workout',5);
 check(/12 min 5s/.test(await page.locator('#sessCardioList').innerText())&&await page.evaluate(()=>route.v==='session'&&!!db().active),
  'Cardio logged during an active workout appears in that workout');
 await home(1);
 list=await entries();
 check(list.length===2&&list.some(e=>/Bike|Cycling/.test(e.text)&&/During workout/.test(e.text)&&/12 min 5s/.test(e.text)),
  'Cardio from the active workout also appears in Today\'s Cardio card');
 await page.evaluate(()=>{db().active=null;Store.save()});

 // Notes-only entries remain visible and escaped.
 await home(1);
 await add('#todayCardio','',0,'<b>Stretch walk</b>');
 check(await page.locator('#todayCardio').innerText().then(t=>t.includes('<b>Stretch walk</b>'))&&await page.locator('#todayCardio b b').count()===0,
  'Notes-only cardio is displayed as escaped text');

 for(const width of [360,1280]){
  await page.setViewportSize({width,height:844});
  const bad=await page.evaluate(async()=>{
   const out=[];
   for(const l of I18N.CODES){
    await I18N.use(l);render();
    const c=document.querySelector('#todayCardio'),r=c.getBoundingClientRect();
    const overflow=[...c.querySelectorAll('*')].some(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.left<r.left-1||b.right>r.right+1)});
    if(overflow||document.documentElement.scrollWidth>innerWidth+1||!c.querySelector('h3').textContent.trim())out.push(l);
   }
   await I18N.use('en');render();
   return out;
  });
  check(bad.length===0,'Cardio card fits all 16 languages at '+width+'px: '+JSON.stringify(bad));
 }
 await page.setViewportSize({width:390,height:844});

 // Remove the seeded future entry so the next day starts empty.
 await page.evaluate(()=>{db().history=db().history.filter(w=>w.id!=='tomorrow');Store.save();render()});
 await setTime(2026,11,28,23,59,57);
 await page.evaluate(()=>cdDaySync());
 check((await entries()).length===3,'All of today\'s cardio remains visible just before local midnight');
 const saved=await page.evaluate(()=>db().history.length);
 await page.waitForFunction(()=>document.querySelector('#todayCardio')?.dataset.day==='2026-12-29',null,{timeout:10000});
 check((await entries()).length===0,'The Cardio card clears automatically at local midnight');
 check(await page.evaluate(()=>db().history.length)===saved,'Midnight only hides previous cardio; history is preserved');

 await add('#todayCardio','swim',10,'New day swim');
 check((await entries()).length===1,'New cardio can be logged on the new day');
 await setTime(2026,11,30,8,0,0);
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 check((await entries()).length===0,'Returning to the app on a later day clears the previous day\'s cardio');
 await reload();
 check((await entries()).length===0,'Previous days\' cardio stays hidden after reloading');

 check(errors.length===0,'No console or page errors: '+JSON.stringify(errors));
 console.log(checks+' checks passed');
}finally{
 if(browser)await browser.close();
 await new Promise(r=>server.close(r));
}
