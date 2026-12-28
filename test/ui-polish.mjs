// v52: grouped Settings, Progress and Friends lists; Customize, Account and plan editor polish.

import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(ROOT+'/package.json');
const puppeteer=require('puppeteer-core');
const {chromePath}=await import(ROOT+'/test/browser-env.mjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=http.createServer((req,res)=>{
 let u=decodeURIComponent(req.url.split('?')[0]); if(u==='/')u='/index.html';
 const file=path.join(ROOT,u);
 if(!file.startsWith(ROOT)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end('no');return;}
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
if(server.address().port===8766)throw new Error('bad port');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sl-ui-polish-chrome-'));
const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:profile,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const page=await browser.newPage();
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.setRequestInterception(true);
page.on('request',r=>{const u=r.url(); if(u.startsWith('http://127.0.0.1:')||u.startsWith('data:')||u.startsWith('blob:'))r.continue(); else r.abort();});
await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await page.evaluateOnNewDocument(()=>{
 const seed=()=>{try{if(!localStorage.getItem('simplelift_auth')){localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'alex@example.test',verified:true,plan:'paid'}));localStorage.setItem('simplelift_owner','alex@example.test');}}catch(e){}};
 const clear=Storage.prototype.clear;Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed();};seed();
 const now=Date.now(),H=3600e3;
 const josh={id:'u2',name:'Josh'},sam={id:'u3',name:'Sam'},mike={id:'u4',name:'Mike'};
 const fr={profile:{id:'me',name:'Alex',code:'SL-ALX2',privacy:{share:true,workouts:true,streak:true,prs:true,prWeights:true,plan:true}},
 friends:[josh,sam,mike].map(f=>({...f,since:now-30*24*H})),incoming:[],outgoing:[],
 board:[{id:'u2',name:'Josh',rank:1,workouts:4,streak:6},{id:'me',name:'Alex',me:true,rank:2,workouts:3,streak:5},{id:'u3',name:'Sam',rank:3,workouts:3,streak:2},{id:'u4',name:'Mike',rank:4,workouts:1,streak:1}],
 feed:[{id:'f1',kind:'pr',user:josh,name:'Bench Press',w:205,r:5,units:'lb',at:now-2*H,bumps:2,bumped:true},
 {id:'f2',kind:'workout',user:sam,day:'Pull',ex:5,min:52,at:now-5*H,bumps:1},
 {id:'f3',kind:'workout',user:mike,day:'Legs',ex:4,min:60,at:now-28*H,bumps:0},
 {id:'f4',kind:'streak',user:josh,weeks:6,at:now-50*H,bumps:3},
 {id:'f5',kind:'workout',user:sam,day:'Push',ex:5,min:48,at:now-9*24*H,bumps:0}]};
 window.__reqs=[];
 window.fetch=async(url,opt={})=>{const u=String(url);window.__reqs.push(u);
 if(u.includes('/friends/user/'))return new Response(JSON.stringify({...josh,since:now-30*24*H,bumps:8,streak:6,month:12,prsMonth:3,prs:[{name:'Bench Press',w:205,r:5,units:'lb',at:now-2*H}]}),{status:200});
 if(u.includes('/friends?'))return new Response(JSON.stringify(fr),{status:200});
 return new Response('{}',{status:200});};
});
await page.goto('http://127.0.0.1:'+server.address().port+'/?dev=1',{waitUntil:'domcontentloaded'});
await page.evaluate(()=>{
 const DAY=864e5,now=Date.now();
 const ex=(id,name,sets,repMin,repMax,weight,note='')=>({id,name,sets,repMin,repMax,weight,rest:90,note});
 const days=[
 {id:'d1',name:'Push',rest:false,exercises:[ex('e1','Bench Press',3,6,8,185,'Pause briefly at the bottom'),ex('e2','Overhead Press',3,8,10,95),ex('e3','Incline Dumbbell Press',3,8,12,60),ex('e4','Triceps Pushdown',3,10,12,50)]},
 {id:'d2',name:'Pull',rest:false,exercises:[ex('e5','Barbell Row',3,6,8,155),ex('e6','Lat Pulldown',3,8,12,140),ex('e7','Dumbbell Curl',3,10,12,35)]},
 {id:'d3',name:'Legs',rest:false,exercises:[ex('e8','Squat',3,5,8,225),ex('e9','Romanian Deadlift',3,8,10,185),ex('e10','Leg Press',3,10,12,320)]},
 {id:'d4',name:'Rest',rest:true,exercises:[]}];
 const p1={id:'p1',name:'Push Pull Legs',created:now-60*DAY,next:0,days};
 const p2={id:'p2',name:'Upper / Lower',created:now-90*DAY,next:0,days:[
 {id:'d5',name:'Upper',rest:false,exercises:[ex('f1','Bench Press',3,8,10,165),ex('f2','Face Pull',3,12,15,40)]},
 {id:'d6',name:'Lower',rest:false,exercises:[ex('f3','Squat',3,8,10,205),ex('f4','Walking Lunge',3,10,12,40)]}]};
 const hist=[];let k=0;
 for(let w=7;w>=0;w--){
  for(let j=0;j<3;j++){
   const ago=w*7+(3-j)*2-1;
   const d=new Date(now-ago*DAY);d.setHours(17,30,0,0);
   if(d.getTime()>now)continue;
   const day=days[j];
   hist.push({id:'h'+(++k),date:d.getTime(),started:d.getTime()-55*60e3,planId:'p1',planName:p1.name,dayName:day.name,units:'lb',minutes:48+(k%4)*5,
    exercises:day.exercises.map((e,i)=>({name:e.name,sets:Array.from({length:3},(_,s)=>({w:e.weight-Math.floor(w/2)*5+(w===0&&s===2&&i===0?10:0),r:e.repMax-s,...(w===0&&i===0&&s===0?{note:'Felt strong'}:{})}))}))});
  }
  const d=new Date(now-(w*7+1)*DAY);d.setHours(18,0,0,0);
  const sec=(20+((7-w)%4)*5)*60;
  hist.push({id:'c'+w,date:d.getTime(),kind:'cardio',planId:'p1',planName:p1.name,dayName:'Cardio',units:'lb',minutes:sec/60,cardio:{sec,type:w%2?'walk':'run',notes:w===0?'Easy pace':''},exercises:[]});
 }
 hist.sort((a,b)=>a.date-b.date);
 localStorage.clear();
 localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
 localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');localStorage.setItem('simplelift_bgalert_asked','1');
 localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,pins:['Bench Press','Squat'],track:{days:['Push','Pull'],exercises:['Bench Press','Squat','Barbell Row']}},plans:[p1,p2],activePlanId:'p1',history:hist,active:null,updatedAt:now}));
});
await page.reload({waitUntil:'domcontentloaded'});await sleep(1200);



import assert from 'node:assert/strict';
const OUT=process.env.SHOTS||fs.mkdtempSync(path.join(os.tmpdir(),'sl-ui-polish-'));
fs.mkdirSync(OUT,{recursive:true});
let checks=0;
const check=(v,msg)=>{assert.ok(v,msg);checks++;console.log('ok - '+msg)};
const ev=(f,...a)=>page.evaluate(f,...a);
const click=async s=>{await ev(s=>{const e=document.querySelector(s);if(!e)throw new Error('Missing '+s);e.click()},s);await sleep(120)};
const nav=async(v,p={})=>{await ev((v,p)=>{stack=[];route={v,p};afterNav();scrollTo(0,0)},v,p);await sleep(200)};
const shot=async(name,selector=null)=>{
 await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
 await ev(selector=>{const e=selector&&document.querySelector(selector);if(e)scrollTo(0,e.getBoundingClientRect().top+scrollY-75);else scrollTo(0,0)},selector);
 await sleep(200);
 await page.screenshot({path:OUT+'/'+name+'.png'});
};
try{
 await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'});
 await nav('settings');
 check(await ev(()=>document.querySelectorAll('.setlist > *').length===1&&document.querySelectorAll('#settingsHub > .setsec').length===8),'Settings hub has all eight rows in one card');
 await shot('01-settings');

 await nav('settings',{sec:'data'});
 check(await ev(()=>document.querySelectorAll('#view [data-act="reset"]').length===1&&!document.querySelector('#view [data-act="acOut"],#view [data-act="delAcct"]')),'Data & support keeps Reset and removes duplicate account actions');
 await shot('01-data');

 await nav('settings',{sec:'workout'});
 check(await ev(()=>{const c=document.querySelector('#workoutSettings');return document.querySelectorAll('#view .card').length===1&&c.children.length===6&&['checkModeCard','keepAwakeCard','rpeCard','warmupCard','restCard','rtStart','rtEnd','rtBg'].every(id=>c.querySelector('#'+id))}),'Workout settings and rest timer are in one card');
 await shot('02-workout');
 await click('[data-act="restT"]');
 check(await ev(()=>!document.querySelector('#rtStart')&&!!document.querySelector('#workoutSettings #restCard')),'Rest timer can be turned off');
 await click('[data-act="restT"]');
 check(await ev(()=>!!document.querySelector('#workoutSettings #rtStart')),'Rest timer can be turned on');
 const before=await ev(()=>db().settings.copyWeight!==false);
 await click('[data-act="copyW"]');
 check(await ev(()=>db().settings.copyWeight!==false)!==before,'Workout toggle still works');
 await click('[data-act="copyW"]');

 await nav('settings',{sec:'customize'});
 check((await ev(()=>document.querySelector('#fsPrev').textContent)).includes('135 lb'),'Text size preview uses lb');
 await shot('03-customize');
 await click('[data-act="units"][data-v="kg"]');
 check((await ev(()=>document.querySelector('#fsPrev').textContent)).includes('60 kg'),'Text size preview switches to kg');
 await click('[data-act="units"][data-v="lb"]');

 await nav('settings',{sec:'account'});
 check(await ev(()=>document.querySelectorAll('#view .card').length===1&&!document.querySelector('#acctCard h3')&&!!document.querySelector('#acctCard .acct-actions [data-act="acOut"]')&&!!document.querySelector('#acctCard .acct-actions [data-act="delAcct"]')),'Account has one card with both account actions and no duplicate heading');
 check(await ev(()=>{const x=document.querySelector('#acctCard').innerText;return x.includes('Wait for Wi-Fi to back up. Logging workouts always works offline.')&&x.includes("Works offline and syncs automatically when you're back online. Saved online: email, plans, workout history, and settings.")}),'Account shows approved sync copy');
 await shot('04-account');

 await nav('history');
 const total=await ev(()=>pgStats().recs.length);
 check(total>3&&await ev(()=>document.querySelectorAll('#pgRecords .pgrec').length===3),'Progress initially shows three records');
 await shot('06-records','#pgRecords');
 await click('[data-act="recAll"]');
 check(await ev(()=>document.querySelectorAll('#pgRecords .pgrec').length)===total,'See all records expands the list');
 await click('[data-act="recAll"]');
 check(await ev(()=>document.querySelectorAll('#pgRecords .pgrec').length===3),'Show fewer collapses the list');
 check(await ev(()=>document.querySelectorAll('#trackedExercises > [data-act="openTrack"]').length===3),'Tracked exercises are grouped');
 await shot('06-exercises','#trackedExercises');
 await click('[data-act="trackKind"][data-v="workouts"]');
 check(await ev(()=>document.querySelectorAll('#trackedWorkouts').length===1&&document.querySelectorAll('#trackedWorkouts > [data-act="openHist"]').length>0&&[...document.querySelectorAll('[data-act="openHist"]')].every(e=>e.parentElement.id==='trackedWorkouts')),'Tracked workouts are grouped');
 await shot('06-workouts','#trackedWorkouts');
 if(await ev(()=>!!document.querySelector('[data-act="histMore"]'))){
   const n=await ev(()=>document.querySelectorAll('#trackedWorkouts > [data-act="openHist"]').length);
   await click('[data-act="histMore"]');
   check(await ev(()=>document.querySelectorAll('#trackedWorkouts > [data-act="openHist"]').length)>n,'Show more workouts still works');
 }
 await nav('history',{kind:'exercises',ex:'Bench Press'});
 check(await ev(()=>{const x=document.querySelector('#view');return x.querySelectorAll('.wpr').length===1&&![...x.querySelectorAll('.tag')].some(e=>e.textContent===t('h.best'))&&x.innerText.includes(t('h.baseline'))}),'Exercise detail keeps gold PR and Baseline and removes repeated Best badges');

 await nav('plans');
 await click('[data-act="edit"]');
 check(await ev(()=>route.v==='editor'&&document.querySelectorAll('[data-act="sharePlan"][data-id="draft"]').length===1&&!!document.querySelector('#top #planHeaderShare [data-act="sharePlan"]')),'Plan share button is in the header');
 check(await ev(()=>{const a=[...document.querySelector('.dayrow .col').children].map(e=>e.getBoundingClientRect());return Math.abs(a[0].top-a[1].top)<1&&Math.abs(a[0].left-a[1].left)>1&&getComputedStyle(document.querySelector('.dayrow .plain span.mut')).whiteSpace==='nowrap'}),'Plan reorder arrows are side by side and summaries use one line');
 await shot('07-plans','.dayrow');
 await click('.dayrow [data-act="dayDown"]');
 check(await ev(()=>draft.days[0].name==='Pull'),'Plan day reorder still works');
 await click('.dayrow [data-act="dayUp"]');
 await click('#planHeaderShare button');
 check(await ev(()=>window.__reqs.some(u=>u.includes('/plans/share'))),'Header share button triggers plan sharing');
 await nav('settings');
 check(await ev(()=>!document.querySelector('#planHeaderShare')),'Header share button disappears outside the plan editor');

 await nav('friends');await sleep(400);
 check(await ev(()=>{const f=document.querySelector('#frHomeFriends'),g=document.querySelector('#frFeedGroup');return !!f&&!!g&&g.children.length===4&&f.nextElementSibling.querySelectorAll('.fr-frow').length===3&&!!(f.compareDocumentPosition(g)&Node.DOCUMENT_POSITION_FOLLOWING)}),'Friends list appears before the grouped activity feed');
 await shot('08-friends','#frHomeFriends');
 await click('[data-act="frShowOlder"]');
 check(await ev(()=>document.querySelectorAll('#frFeedGroup > .fr-feed').length===5),'Older activity appears in the same grouped feed');
 await click('#frHomeFriends + .fr-flist .fr-frow');
 check(await ev(()=>!document.querySelector('#frHomeFriends')&&document.querySelector('#view').innerText.includes('Josh')),'Friend row opens the friend profile');

 const keys=['set.keepAwakeHint','set.copyWHint','acc.wifiOnlyHint.nw','acc.wifiOnlyHint','sec.workHint','sec.dataSupportHint','acc.syncHint','set.warmupHint','set.rpeHint','bn.hint','fs.previewLb'];
 const langs=await ev(()=>I18N.LANGS.map(l=>l[0]));
 check(langs.length===16,'Sixteen languages are available');
 for(const l of langs){
   const result=await ev(async(l,keys)=>{
     await I18N.use(l);
     const d=I18N.dict(l);
     const missing=keys.filter(k=>!d||typeof d[k]!=='string'||!d[k].trim());
     const untranslated=l==='en'?[]:keys.filter(k=>k!=='fs.previewLb'&&d[k]===I18N.dict('en')[k]);
     route={v:'settings',p:{sec:'customize'}};render();
     const preview=document.querySelector('#fsPrev').textContent;
     return {missing,untranslated,preview};
   },l,keys);
   check(!result.missing.length&&!result.untranslated.length&&result.preview.includes('135'),'Translations complete: '+l+(result.missing.length||result.untranslated.length?' '+JSON.stringify(result):''));
 }

 for(const [width,height,lang] of [[360,800,'ar'],[360,800,'de'],[1280,900,'en']]){
   await page.setViewport({width,height,deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600});
   await ev(async l=>{await I18N.use(l);render()},lang);
   const overflow=[];
   for(const [v,p] of [['settings',{}],['settings',{sec:'workout'}],['settings',{sec:'customize'}],['settings',{sec:'account'}],['history',{}],['history',{kind:'workouts'}],['editor',{}],['friends',{}]]){
     await ev((v,p)=>{if(v==='editor'){route={v:'plans',p:{}};render();document.querySelector('[data-act="edit"]').click()}else{route={v,p};render()}},v,p);await sleep(80);
     if(await ev(()=>document.documentElement.scrollWidth>innerWidth+1))overflow.push(v+(p.sec?':'+p.sec:''));
   }
   check(!overflow.length,'No horizontal overflow at '+width+'px in '+lang+' '+overflow.join(','));
   if(lang==='ar'){
     await ev(()=>{route={v:'editor',p:{}};render();scrollTo(0,0)});
     await page.screenshot({path:OUT+'/09-arabic-plan.png'});
   }
 }
 await ev(async()=>{await I18N.use('en');render()});
 await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
 await nav('home');
 await click('[data-act="start"]');
 check(await ev(()=>route.v==='session'&&!!document.querySelector('.ex-card')&&!document.querySelector('#planHeaderShare')),'Active workout still opens');
 await shot('05-active');
 check(errors.length===0,'No browser errors '+JSON.stringify(errors));
 console.log(checks+' checks passed');
}finally{
 await browser.close();server.close();
 fs.rmSync(profile,{recursive:true,force:true});
 if(!process.env.SHOTS)fs.rmSync(OUT,{recursive:true,force:true});
}
