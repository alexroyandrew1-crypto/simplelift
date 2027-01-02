// v52 optional RPE logging: default OFF leaves the workout screen unchanged; ON adds the inline RPE pill column;
// picker opens, sets and clears; finished workouts keep RPE and History shows it; all 16 languages have the strings.
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {artifactDir, chromePath} from './browser-env.mjs';
const require=createRequire(import.meta.url);
const puppeteer=require('puppeteer-core');
const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'..');
const SHOTS=artifactDir('rpe');
let failed=0;
const check=(c,m)=>{if(!c){failed++;console.error('FAIL:',m)}else console.log('ok:',m)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PLAN={id:'p1',name:'Push Pull Legs',created:1,next:0,days:[
 {id:'d1',name:'Push A · Chest',rest:false,exercises:[
  {id:'e1',name:'Barbell Bench Press',sets:3,repMin:6,repMax:8,weight:155,rest:150,note:''},
  {id:'e2',name:'Incline Dumbbell Press',sets:3,repMin:8,repMax:10,weight:50,rest:120,note:''}]},
 {id:'d2',name:'Pull A · Width',rest:false,exercises:[{id:'e6',name:'Pull-Up',sets:3,repMin:6,repMax:10,weight:0,rest:120,note:''}]}]};
function serve(){
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 const s=http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(ROOT,u);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res)});
 return new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s)));
}
async function openApp(browser,port,width,lang='en',extra={}){
 const page=await browser.newPage();
 await page.evaluateOnNewDocument(()=>{const seed=()=>{try{if(!localStorage.getItem('simplelift_auth')){localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'tester@example.test',verified:true,plan:'paid'}));localStorage.setItem('simplelift_owner','tester@example.test')}}catch(e){}};const clear=Storage.prototype.clear;Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed()};seed()});
 await page.setViewport({width,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const errs=[];page.on('pageerror',e=>errs.push(e.message));page.errs=errs;
 await page.goto('http://127.0.0.1:'+port+'/?dev=1',{waitUntil:'domcontentloaded'});
 await page.evaluate((plan,lang,extra)=>{localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
  localStorage.setItem('simplelift_lang',lang);localStorage.setItem('simplelift_lang_toast',lang);localStorage.setItem('simplelift_bgalert_asked','1');
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:Object.assign({units:'lb',unitsChosen:true,themeVer:46},extra),plans:[plan],activePlanId:plan.id,history:[],active:null,updatedAt:1}));
 },PLAN,lang,extra);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#title')&&document.body.innerText.length>20);
 await sleep(400);
 return page;
}
const startSession=async page=>{await page.evaluate(()=>{stack=[{v:'today',p:{}}];startWorkout(0)});await sleep(400);
 await page.evaluate(()=>{document.querySelectorAll('*').forEach(e=>{if(e.children.length<4&&e.textContent.trim().startsWith("Couldn't sync")&&e.getBoundingClientRect().height<140&&e.getBoundingClientRect().height>20){let x=e;while(x.parentElement&&x.parentElement.children.length===1&&x.parentElement.id!=='app')x=x.parentElement;x.style.display='none'}});window.scrollTo(0,0)});};
const layout=page=>page.evaluate(()=>{const card=document.querySelector('.ex-card');const row=card.querySelector('.set:not(.set-head)');
 const steps=[...row.querySelectorAll('.step')].map(s=>Math.round(s.getBoundingClientRect().width));
 const over=[...document.querySelectorAll('.ex-card *')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&(b.right>innerWidth+0.5||b.left<-0.5)}).map(e=>e.className);
 const clipped=[...card.querySelectorAll('.rpe-pill,.rpe-opt,.step input')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className+' '+e.textContent.trim());
 return {pills:card.querySelectorAll('.rpe-pill').length,heads:card.querySelectorAll('.rpe-h').length,steps,rowW:Math.round(row.getBoundingClientRect().width),over,clipped,docOverflow:document.documentElement.scrollWidth>innerWidth,head:[...card.querySelectorAll('.set-head span')].map(s=>s.textContent)}});
async function main(){
 fs.mkdirSync(SHOTS,{recursive:true});
 const srv=await serve();
 const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-rpe-')),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const port=srv.address().port;
 // 1. default OFF
 let page=await openApp(browser,port,390);
 await startSession(page);
 let L=await layout(page);
 check(L.pills===0&&L.heads===0,'default OFF: no RPE pills or RPE column on the workout screen');
 check(L.steps[0]===110&&L.steps[1]===110,'default OFF: LB/REPS steppers keep full width at 390px ('+L.steps+')');
 check(await page.evaluate(()=>db().settings.rpeLogging===undefined),'default: rpeLogging unset (off)');
 await page.screenshot({path:path.join(SHOTS,'off-390.png')});
 const offSteps=L.steps.join(',');
 await page.evaluate(()=>go('settings',{sec:'workout'}));await sleep(300);
 const tg=await page.evaluate(()=>{const c=document.querySelector('#rpeCard');return c?{text:c.innerText,pressed:c.querySelector('button').getAttribute('aria-pressed')}:null});
 check(tg&&tg.pressed==='false'&&/RPE logging/.test(tg.text)&&/6–10/.test(tg.text),'Settings > Workout shows RPE logging toggle, off, with 6–10 hint: '+JSON.stringify(tg));
 await page.screenshot({path:path.join(SHOTS,'settings-off.png')});
 await page.click('#rpeCard button');await sleep(200);
 check(await page.evaluate(()=>db().settings.rpeLogging===true&&JSON.parse(localStorage.getItem('simplelift_v1')).settings.rpeLogging===true),'toggle ON persists rpeLogging=true in saved settings');
 await page.screenshot({path:path.join(SHOTS,'settings-on.png')});
 await page.evaluate(()=>{go('session')});await sleep(300);
 // 2. ON layout at 390 and 360, blue and black themes
 for(const w of [390,360]){
  await page.setViewport({width:w,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});await sleep(200);
  for(const theme of ['blue','black']){
   await page.evaluate(th=>{document.body.classList.toggle('theme-black',th==='black')},theme);await sleep(100);
   // set values to match the mockup: set 1 RPE 8, set 2 RPE 8.5, set 3 picker open
   await page.evaluate(()=>{const e=db().active.exercises[0];e.sets[0].rpe=8;e.sets[1].rpe=8.5;delete e.sets[2].rpe;const e2=db().active.exercises[1];e2.sets[0].rpe=7.5;rpeOpen={j:0,k:2};render();window.scrollTo(0,0)});await sleep(200);
   L=await layout(page);
   const txt=await page.evaluate(()=>[...document.querySelectorAll('.ex-card[data-ex="0"] .rpe-pill')].map(b=>b.textContent.replace(/\s+/g,' ').trim()));
   const opts=await page.evaluate(()=>[...document.querySelectorAll('.rpe-strip .rpe-opt')].map(b=>b.textContent.trim()).join(' · '));
   check(L.pills===3&&L.heads===1,'ON '+w+'px '+theme+': RPE column + 3 pills per exercise');
   check(txt.join('|')==='RPE 8|RPE 8.5|RPE','ON '+w+'px '+theme+': pill labels '+txt.join('|'));
   check(opts==='6 · 6.5 · 7 · 7.5 · 8 · 8.5 · 9 · 9.5 · 10','ON '+w+'px '+theme+': picker values '+opts);
   check(L.head.join('|').toUpperCase()==='SET|LB|REPS|RPE|DONE','ON '+w+'px: header order '+L.head.join('|'));
   check(!L.over.length&&!L.clipped.length&&!L.docOverflow,'ON '+w+'px '+theme+': no overflow/clipping '+JSON.stringify({over:L.over,clipped:L.clipped,doc:L.docOverflow}));
   const stripOk=await page.evaluate(()=>{const st=document.querySelector('.rpe-strip');const rows=[...document.querySelectorAll('.ex-card[data-ex="0"] .set:not(.set-head)')];return st&&rows[2].nextElementSibling===st&&[...st.children].every(o=>Math.abs(o.getBoundingClientRect().top-st.children[0].getBoundingClientRect().top)<1)});
   check(stripOk,'ON '+w+'px '+theme+': picker strip sits directly under set 3 on one line');
   await page.screenshot({path:path.join(SHOTS,'on-'+w+'-'+theme+'.png')});
  }
 }
 await page.evaluate(()=>{document.body.classList.remove('theme-black');rpeOpen=null;render()});
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 // 3. picker interaction with real clicks
 const pill=(j,k)=>'.rpe-pill[data-j="'+j+'"][data-k="'+k+'"]';
 await page.evaluate(()=>{db().active.exercises.forEach(e=>e.sets.forEach(s=>delete s.rpe));render()});
 await page.click(pill(0,2));await sleep(150);
 check(await page.evaluate(()=>document.querySelectorAll('.rpe-strip').length===1),'tap pill opens one picker');
 await page.click(pill(0,2));await sleep(150);
 check(await page.evaluate(()=>document.querySelectorAll('.rpe-strip').length===0),'tap same pill again closes picker');
 await page.click(pill(0,0));await sleep(150);
 await page.click('.rpe-strip .rpe-opt[data-v="8"]');await sleep(150);
 let st=await page.evaluate(()=>({rpe:db().active.exercises[0].sets[0].rpe,txt:document.querySelector('.rpe-pill[data-j="0"][data-k="0"]').textContent.replace(/\s+/g,' ').trim(),strips:document.querySelectorAll('.rpe-strip').length,saved:JSON.parse(localStorage.getItem('simplelift_v1')).active.exercises[0].sets[0].rpe}));
 check(st.rpe===8&&st.saved===8&&st.txt==='RPE 8'&&st.strips===0,'pick 8 sets RPE 8, saves it, closes picker '+JSON.stringify(st));
 await page.click(pill(0,1));await sleep(150);await page.click('.rpe-strip .rpe-opt[data-v="8.5"]');await sleep(150);
 await page.click(pill(0,1));await sleep(150);
 check(await page.evaluate(()=>document.querySelector('.rpe-strip .rpe-opt.on')&&document.querySelector('.rpe-strip .rpe-opt.on').dataset.v==='8.5'),'reopened picker highlights current value 8.5');
 await page.screenshot({path:path.join(SHOTS,'picker-8.5.png')});
 await page.click('.rpe-strip .rpe-opt[data-v="8.5"]');await sleep(150);
 st=await page.evaluate(()=>({has:'rpe' in db().active.exercises[0].sets[1],txt:document.querySelector('.rpe-pill[data-j="0"][data-k="1"]').textContent.trim()}));
 check(!st.has&&st.txt==='RPE','tap selected value clears RPE back to unset '+JSON.stringify(st));
 await page.click(pill(0,1));await sleep(150);await page.click('.rpe-strip .rpe-opt[data-v="8.5"]');await sleep(150);
 await page.click(pill(0,2));await sleep(150);await page.click('.rpe-strip .rpe-opt[data-v="9"]');await sleep(150);
 // DONE still works with RPE on
 for(let k=0;k<3;k++){await page.click('.done[data-act="setDone"][data-j="0"][data-k="'+k+'"]');await sleep(150);}
 check(await page.evaluate(()=>db().active.exercises[0].sets.every(s=>s.done)),'DONE taps still work with RPE column');
 await page.evaluate(()=>{document.querySelectorAll('[data-act="setDone"][data-j="1"]').forEach(b=>{});const e=db().active.exercises[1];e.sets.forEach(s=>{s.done=true});e.sets[0].rpe=7.5;Store.save();render()});
 await page.evaluate(()=>{const b=document.querySelector('[data-act="finish"]');b.click()});await sleep(400);
 await page.evaluate(async()=>{const btns=[...document.querySelectorAll('button')].find(b=>/only|ticked|done/i.test(b.textContent)&&b.closest('[role="dialog"],.sheet,.modal'));if(btns)btns.click()});await sleep(400);
 const H=await page.evaluate(()=>db().history.map(h=>h.exercises.map(e=>e.sets.map(s=>s.rpe===undefined?'-':s.rpe))));
 check(JSON.stringify(H)==='[[[8,8.5,9],[7.5,"-","-"]]]','finished workout saves RPE only on sets that have it: '+JSON.stringify(H));
 // 4. History views
 await page.evaluate(()=>{go('hist',{id:db().history[0].id})});await sleep(300);
 let ht=await page.evaluate(()=>[...document.querySelectorAll('.rpe-hist')].map(e=>e.textContent.trim()));
 let rows=await page.evaluate(()=>document.querySelector('#app, main').innerText);
 check(JSON.stringify(ht)==='["RPE 8","RPE 8.5","RPE 9","RPE 7.5"]','workout history detail shows RPE on logged sets only '+JSON.stringify(ht));
 await page.screenshot({path:path.join(SHOTS,'history-detail.png'),fullPage:true});
 await page.evaluate(()=>{go('history',{kind:'exercises',ex:'Barbell Bench Press'})});await sleep(300);
 ht=await page.evaluate(()=>[...document.querySelectorAll('.rpe-hist')].map(e=>e.textContent.trim()));
 check(JSON.stringify(ht)==='["RPE 8 · 8.5 · 9"]','tracked exercise log shows logged RPE '+JSON.stringify(ht));
 await page.screenshot({path:path.join(SHOTS,'history-exercise.png'),fullPage:true});
 await page.evaluate(()=>{go('history',{kind:'exercises',ex:'Incline Dumbbell Press'})});await sleep(300);
 ht=await page.evaluate(()=>[...document.querySelectorAll('.rpe-hist')].map(e=>e.textContent.trim()));
 check(JSON.stringify(ht)==='["RPE 7.5"]','tracked exercise log lists only sets with RPE '+JSON.stringify(ht));
 // 5. Ask AI summary
 const sum=await page.evaluate(()=>pgAiSummary());
 const tops=sum.recentSessions.flatMap(s=>s.topSets).map(t=>t.exercise+':'+JSON.stringify(t.rpe||null));
 check(tops.some(x=>x==='Barbell Bench Press:[8,8.5,9]')&&tops.some(x=>x==='Incline Dumbbell Press:[7.5]'),'Progress Ask AI summary includes logged RPE '+JSON.stringify(tops));
 // 6. turning OFF hides column, keeps data; legacy history without rpe unaffected
 await page.evaluate(()=>{db().settings.rpeLogging=false;Store.save();db().active=null;});
 await startSession(page);
 L=await layout(page);
 check(L.pills===0&&L.steps.join(',')===offSteps,'turned OFF again: workout screen back to original ('+L.steps+')');
 check(page.errs.length===0,'no page errors '+page.errs.join('; '));
 await page.close();
 // 7. translations
 const codes=['en','es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id'];
 for(const lang of codes){
  const p=await openApp(browser,port,360,lang,{rpeLogging:true});await p.evaluate(()=>{db().settings.rpeLogging=true;Store.save()});  const r=await p.evaluate(async lang=>{if(lang!=='en'){await I18N.use(lang)}go('settings',{sec:'workout'});
   const c=document.querySelector('#rpeCard');const keys=['set.rpe','set.rpeHint','rpe.short','rpe.aria','rpe.pick','rpe.hist'];
   return {card:c?c.innerText:'',vals:keys.map(k=>t(k)),over:c?c.scrollWidth>c.clientWidth+1:true}},lang);
  const missing=r.vals.some((v,i)=>!v||v===['set.rpe','set.rpeHint','rpe.short','rpe.aria','rpe.pick','rpe.hist'][i]);
  const translated=lang==='en'||r.vals[0]!=='RPE logging';
  check(!missing&&translated&&r.card.includes(r.vals[0])&&!r.over,lang+': RPE strings present ('+r.vals[0]+')');
  if(['en','de','ar','ja'].includes(lang))await p.screenshot({path:path.join(SHOTS,'settings-'+lang+'.png')});
  await startSession(p);
  const LL=await layout(p);
  check(!LL.over.length&&!LL.clipped.length&&!LL.docOverflow&&LL.pills>0,lang+': RPE column at 360px no overflow '+JSON.stringify(LL)+' route '+await p.evaluate(()=>route.v));
  await p.close();
 }
 await browser.close();srv.close();
 console.log(failed?'FAILED '+failed:'ALL OK');
 process.exit(failed?1:0);
}
main().catch(e=>{console.error(e);process.exit(1)});
