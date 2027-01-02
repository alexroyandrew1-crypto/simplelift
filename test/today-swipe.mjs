// v52: full-page swiping between workout days on Today, with a rotation-aware header.
// Run: node test/today-swipe.mjs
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
const names=['Push A · Chest & Shoulders','Pull A · Back & Biceps','Legs A · Quads','Push B · Chest & Shoulders','Pull B · Back & Biceps','Legs B · Hamstrings'];
const PLAN={id:'p1',name:'Advanced PPL',created:1,next:0,days:names.map((name,i)=>({
 id:'d'+i,name,rest:false,exercises:Array.from({length:8},(_,j)=>({
  id:'e'+i+'-'+j,name:['Barbell Bench Press','Incline Dumbbell Press','Cable Fly','Barbell Overhead Press'][j%4],
  sets:3,repMin:8,repMax:10,weight:100,rest:90,note:''}))
}))};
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
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46},plans:[plan],activePlanId:'p1',history:[],active:null,updatedAt:1}));
 },PLAN);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('.daycard');
 await sleep(400);
 const cdp=await context.newCDPSession(page);

 const state=()=>page.evaluate(()=>({
  title:document.querySelector('#title').textContent,
  sel:Number(document.querySelector('#view .daytab.on')?.dataset.i),
  aria:document.querySelector('#view .daytab.on')?.getAttribute('aria-selected'),
  nav:document.querySelector('#tabs [data-tab="home"]').textContent.trim(),
  view:route.v,
  overflow:document.documentElement.scrollWidth>innerWidth+1||document.body.scrollWidth>innerWidth+1
 }));
 async function expect(sel,title,label){
  const s=await state();
  check(s.sel===sel&&s.aria==='true'&&s.title===title,label+' — '+JSON.stringify(s));
 }
 async function reset(){
  await page.evaluate(()=>{stack=[];route={v:'home',p:{}};afterNav();scrollTo(0,0)});
  await sleep(350);
 }
 async function touch(x,y,dx,dy,{steps=8,cancel=false}={}){
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  for(let i=1;i<=steps;i++){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/steps,y:y+dy*i/steps,id:1}]});
   await sleep(16);
  }
  await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
  await sleep(450);
 }
 async function point(selector){
  return page.evaluate(selector=>{
   const el=document.querySelector(selector);if(!el)throw new Error('Missing '+selector);
   const r=el.getBoundingClientRect();
   return {x:Math.max(20,Math.min(innerWidth-20,r.left+r.width/2)),y:Math.max(80,Math.min(innerHeight-120,r.top+Math.min(r.height/2,40)))};
  },selector);
 }
 async function swipe(direction,selector='.daycard .exlist .lrow'){
  const p=await point(selector);
  await touch(direction==='left'?290:70,p.y,direction==='left'?-220:220,3);
 }

 await expect(0,'Today · 1 of 6','Default Today screen shows the current workout position');
 await swipe('left');
 await expect(1,'Workout 2 of 6','Swiping left opens the second workout');
 check((await state()).nav==='Today','Bottom navigation remains Today');
 await swipe('right');
 await expect(0,'Today · 1 of 6','Swiping right returns to the current workout');

 await page.evaluate(()=>{
  window.__dayAnimations=[];
  document.addEventListener('animationstart',e=>{if(e.target.matches('.daycard'))window.__dayAnimations.push(e.animationName)});
 });
 await swipe('left','.daycard .dayname');
 check(await page.evaluate(()=>window.__dayAnimations.includes('homeDayIn')),'Changing days animates the workout card');
 await page.locator('.daytab[data-i="5"]').evaluate(el=>el.click());
 await sleep(500);
 await expect(5,'Workout 6 of 6','Selecting the last day pill updates the header');
 check(await page.evaluate(()=>{
  const p=document.querySelector('.daytab.on').getBoundingClientRect(),s=document.querySelector('.daytabs').getBoundingClientRect();
  return p.left>=s.left-2&&p.right<=s.right+2;
 }),'Active day pill is scrolled into view');
 check(await page.locator('.swipe-row').isHidden(),'Swipe hint hides at the end of the day strip');
 await page.locator('.daytab[data-i="4"]').tap();
 await sleep(450);
 await expect(4,'Workout 5 of 6','Tapping a day pill updates the header');
 await reset();
 check(await page.locator('.swipe-hint').isVisible(),'Swipe hint is visible when more days are off screen');
 await page.locator('.swipe-hint').tap();
 await sleep(600);
 check(await page.evaluate(()=>document.querySelector('.daytabs').scrollLeft>0),'Tapping the swipe hint still scrolls the day strip');
 await expect(0,'Today · 1 of 6','Swipe hint does not change the selected workout');

 await reset();
 const strip=await point('.daytabs');
 await touch(290,strip.y,-220,0);
 await expect(0,'Today · 1 of 6','Horizontal swipe on the day-pill row does not switch workouts');
 check(await page.evaluate(()=>document.querySelector('.daytabs').scrollLeft>0),'Day-pill row still scrolls horizontally');

 await reset();
 const card=await point('.daycard .exlist .lrow:nth-child(3)');
 await touch(180,Math.max(card.y,550),8,-300);
 await expect(0,'Today · 1 of 6','Vertical touch scroll does not switch workouts');
 check(await page.evaluate(()=>scrollY>0),'Vertical touch scroll moves the page');

 await reset();
 await touch(180,500,-30,0);
 await expect(0,'Today · 1 of 6','Short horizontal movement does not switch workouts');
 await touch(290,500,-220,0,{cancel:true});
 await expect(0,'Today · 1 of 6','Cancelled gesture does not switch workouts');
 await swipe('right');
 await expect(0,'Today · 1 of 6','Swiping before the first workout stays on the first workout');

 await swipe('left','[data-act="start"]');
 await expect(1,'Workout 2 of 6','Swiping from a workout button changes days');
 check(await page.evaluate(()=>route.v==='home'&&!db().active),'Swiping from Start workout does not start a workout');

 await page.evaluate(()=>{
  const p=Store.activePlan();p.days.forEach(d=>d.exercises=d.exercises.slice(0,1));
  stack=[];route={v:'home',p:{}};afterNav();scrollTo(0,0);
 });
 await sleep(400);
 const empty=await page.evaluate(()=>{
  const bottom=document.querySelector('.daycard').getBoundingClientRect().bottom;
  const y=Math.min(680,bottom+30);
  return {y,target:document.elementFromPoint(290,y)?.id||document.elementFromPoint(290,y)?.tagName};
 });
 await touch(290,empty.y,-220,0);
 await expect(1,'Workout 2 of 6','Swiping in the empty area below the workout changes days ('+empty.target+')');
 await page.evaluate(plan=>{Store.db.plans=[structuredClone(plan)];Store.save();},PLAN);

 await page.evaluate(()=>{Store.activePlan().next=1;Store.save()});
 await reset();
 await expect(1,'Today · 2 of 6','Rotation makes the second workout today');
 await swipe('right');
 await expect(0,'Workout 1 of 6','Previous workout is labeled by its position after rotation');
 await swipe('left');
 await expect(1,'Today · 2 of 6','Returning to the up-next workout restores Today');

 await page.evaluate(()=>{
  const p=Store.activePlan();
  db().active={id:'active1',planId:p.id,planName:p.name,dayIndex:2,dayName:p.days[2].name,started:Date.now(),focus:0,checkMode:'set',rev:0,order:[],
   exercises:[{id:'a1',name:'Barbell Bench Press',sets:[{w:100,r:8,done:false}]}]};
 });
 await reset();
 await expect(2,'Today · 3 of 6','Active workout is shown as Today');
 await swipe('left');
 await expect(3,'Workout 4 of 6','Browsing away from an active workout shows the other workout');
 await page.evaluate(()=>{db().active=null;Store.activePlan().next=0;Store.save()});

 await reset();
 await page.evaluate(()=>{
  const input=document.createElement('input');input.id='gestureInput';input.style.cssText='display:block;width:100%;height:44px';
  document.querySelector('.daycard').appendChild(input);
 });
 await page.locator('#gestureInput').scrollIntoViewIfNeeded();
 await swipe('left','#gestureInput');
 await expect(0,'Today · 1 of 6','Dragging on an input does not switch workouts');

 await reset();
 const translations=await page.evaluate(async()=>{
  const out=[];
  for(const l of I18N.CODES){
   await I18N.use(l);
   route={v:'home',p:{}};render();
   const today=document.querySelector('#title').textContent;
   document.querySelector('.daytab[data-i="1"]').click();
   const other=document.querySelector('#title').textContent;
   const d=I18N.dict(l);
   out.push({l,today,other,ok:!!d?.['home.todayOf']&&!!d?.['home.workoutOf']&&
    today.includes('1')&&today.includes('6')&&other.includes('2')&&other.includes('6')&&
    !today.includes('{')&&!other.includes('{')&&
    document.documentElement.scrollWidth<=innerWidth+1});
  }
  await I18N.use('ar');route={v:'home',p:{}};render();scrollTo(0,0);
  return out;
 });
 check(translations.length===16&&translations.every(x=>x.ok),'Both headers are translated in all 16 languages without overflow: '+JSON.stringify(translations.filter(x=>!x.ok)));
 await sleep(400);
 await swipe('right');
 await expect(1,'التمرين 2 من 6','Arabic swipe right opens the next workout');
 await swipe('left');
 await expect(0,'اليوم · 1 من 6','Arabic swipe left returns to the previous workout');
 await swipe('right');
 await page.locator('.daytab[data-i="5"]').evaluate(el=>el.click());
 await sleep(500);
 check(await page.evaluate(()=>{
  const p=document.querySelector('.daytab.on').getBoundingClientRect(),s=document.querySelector('.daytabs').getBoundingClientRect();
  return p.left>=s.left-2&&p.right<=s.right+2;
 }),'Arabic active day pill is scrolled into view');

 await page.evaluate(async()=>{await I18N.use('en')});
 await reset();
 await page.mouse.move(290,(await point('.daycard .dayname')).y);
 await page.mouse.down();
 await page.mouse.move(70,(await point('.daycard .dayname')).y,{steps:6});
 await page.mouse.up();
 await sleep(400);
 await expect(1,'Workout 2 of 6','Mouse drag also changes workouts');

 await page.emulateMedia({reducedMotion:'reduce'});
 await swipe('right');
 check(await page.evaluate(()=>!document.querySelector('.daycard').classList.contains('home-day-in')),'Reduced motion disables the slide animation');
 await page.emulateMedia({reducedMotion:'no-preference'});

 await page.evaluate(()=>{const p=Store.activePlan();p.days=p.days.slice(0,1);route={v:'home',p:{}};render()});
 await swipe('left');
 await expect(0,'Today','Single-workout plan keeps the plain Today header');

 await page.evaluate(plan=>{Store.db.plans=[structuredClone(plan)];Store.save();route={v:'home',p:{}};render();scrollTo(0,0)},PLAN);
 await sleep(300);
 const out=artifactDir('today-swipe');
 await page.screenshot({path:path.join(out,'today.png')});
 await swipe('left');
 check(!(await state()).overflow,'No horizontal overflow at 360px');
 await page.screenshot({path:path.join(out,'next.png')});

 await page.evaluate(()=>tab('plans'));
 await sleep(300);
 await touch(290,300,-220,0);
 check(await page.evaluate(()=>route.v==='plans'&&document.querySelector('#title').textContent==='Plans'),'Swiping on another screen does not change screens');

 check(errors.length===0,'No console or page errors: '+JSON.stringify(errors));
 console.log(checks+' checks passed');
}finally{
 if(browser)await browser.close();
 await new Promise(r=>server.close(r));
}
