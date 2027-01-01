// Chat with AI: New plan -> conversation -> Build plan -> preview -> start.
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
const SHOTS = process.env.PLAN_CHAT_SHOTS || '';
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
const ex=(name,sets=3,repMin=8,repMax=12,rest=90)=>({name,sets,repMin,repMax,rest,note:''});
const rest=name=>({name,rest:true,estMinutes:0,exercises:[]});
const plan={name:'3-Day Full Body',notes:'Full-body sessions with rest days in between.',days:[
 {name:'Mon · Full Body A',rest:false,estMinutes:45,exercises:[ex('Goblet Squat'),ex('Dumbbell Bench Press'),ex('Dumbbell Row'),ex('Goblet Squat')]},
 rest('Tue · Rest'),
 {name:'Wed · Full Body B',rest:false,estMinutes:45,exercises:[ex('Dumbbell Romanian Deadlift'),ex('Dumbbell Shoulder Press'),ex('Plank',3,30,30,60)]},
 rest('Thu · Rest'),
 {name:'Fri · Full Body C',rest:false,estMinutes:45,exercises:[ex('Dumbbell Lunge'),ex('Dumbbell Bench Press'),ex('Dumbbell Curl')]},
 rest('Sat · Rest'),rest('Sun · Rest')]};

await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-planchat-')),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
try{
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.evaluateOnNewDocument((plan)=>{
   window.__calls=[];window.__hold=false;window.__fail=false;window.__release=null;
   window.__quota={chat:{remaining:25,limit:25},build:{remaining:5,limit:5},resetsAt:new Date(Date.now()+864e5).toISOString()};
   window.fetch=async(url,opts={})=>{
     const u=String(url);
     if(u.endsWith('/ai/plan-chat')&&(!opts.method||opts.method==='GET'))return new Response(JSON.stringify({quota:window.__quota}),{status:200});
     if(u.endsWith('/ai/plan-chat')||u.endsWith('/ai/plan')||u.endsWith('/ai/parse')){
       const b=JSON.parse(opts.body||'{}');window.__calls.push({u,b});
       if(window.__hold)await new Promise(r=>{window.__release=r;});
       if(window.__fail){window.__fail=false;return new Response(JSON.stringify({error:'ai_failed'}),{status:502});}
       let j;
       if(u.endsWith('/ai/parse'))j={plan,unparsed:[],remaining:10};
       else if(u.endsWith('/ai/plan')){
         const p=JSON.parse(JSON.stringify(plan));p.days[0].exercises[0].name='Leg Press';j={plan:p,remaining:10};
       }else if(b.action==='build')j={plan,remaining:10};
       else{
         const users=b.messages.filter(m=>m.role==='user').length;
         j=users===1?{reply:'Great goal! How many days a week can you train, and what equipment do you have?',ready:false}
           :{reply:'Sounds good: build muscle, 3 days a week, dumbbells only, 45 minutes per session. Tap Build plan whenever you are ready.',ready:true};
       }
       if(u.endsWith('/ai/plan-chat')){window.__quota[b.action].remaining--;j.quota=window.__quota;}
       return new Response(JSON.stringify(j),{status:200,headers:{'Content-Type':'application/json'}});
     }
     return new Response('{}',{status:200});
   };
   window.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{PlayBilling:{restore:async()=>({code:0,purchases:[{purchaseToken:'t',productId:'simplelift_pro',acknowledged:true,autoRenewing:true,purchaseState:1}]}),getProducts:async()=>({code:0,products:[]}),acknowledge:async()=>({code:0}),addListener:()=>({remove(){}})}}};
 },plan);
 const port=server.address().port;
 await page.goto('http://127.0.0.1:'+port+'/?dev=1',{waitUntil:'domcontentloaded'});
 await page.evaluate(()=>{
   localStorage.clear();
   localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
   localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'user@example.com',verified:true,plan:'paid'}));
   localStorage.setItem('simplelift_owner','user@example.com');
   localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');
   localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true},plans:[],activePlanId:null,history:[],active:null,updatedAt:1}));
 });
 await page.reload({waitUntil:'domcontentloaded'});await sleep(600);
 const shot=async name=>{if(SHOTS){fs.mkdirSync(SHOTS,{recursive:true});await sleep(350);await page.screenshot({path:path.join(SHOTS,name)});}};
 const route=()=>page.evaluate(()=>route.v);
 const idle=()=>page.waitForFunction(()=>!pcState().busy,{timeout:5000});
 const send=async(text,enter=false)=>{await page.type('#pcInput',text);if(enter){await page.keyboard.down('Control');await page.keyboard.press('Enter');await page.keyboard.up('Control');}else await page.click('.pc-send');};

 await page.evaluate(()=>{stack=[{v:'plans',p:{}}];go('chooser',{},false);});
 check(await page.$eval('[data-act="planChat"]',e=>e.innerText.includes('Chat with AI')&&e.innerText.includes('Chat with an AI bot to design a plan')),'New plan shows Chat with AI card');
 await shot('t5-01-new-plan-with-chat.png');
 await page.click('[data-act="planChat"]');
 check(await route()==='planChat','card opens chat');
 await page.waitForFunction(()=>document.getElementById('pcQuota')&&document.getElementById('pcQuota').innerText.includes('25/25'));
 check(await page.$eval('#pcQuota',e=>e.innerText.includes('25/25 messages · 5/5 builds left today')),'chat opens with daily remaining counts');
 check(await page.$$eval('.pc-ai',e=>e.length===1&&e[0].innerText.includes('Hi!')),'opening coach message');
 check(!await page.$('.pc-build'),'no Build plan before any message');

 await page.click('.pc-send');
 check(await page.evaluate(()=>window.__calls.length===0),'empty message is not sent');

 await page.evaluate(()=>{window.__hold=true;});
 await send('I want to build muscle.',true);
 await page.waitForSelector('.pc-loading');
 check(await page.$eval('.pc-loading',e=>e.querySelectorAll('.ai-dots i').length===3&&getComputedStyle(e.querySelector('.ai-dots i')).animationName==='sl-ai-dot'),'reply shows three bouncing dots');
 check(await page.$eval('.pc-build',e=>e.disabled),'Build plan disabled while waiting');
 await page.evaluate(()=>{window.__hold=false;window.__release();});await idle();
 check(await page.evaluate(()=>!pcState().ready&&!!document.querySelector('.pc-build')),'Build plan available early after one user message');

 await send('3 days a week, dumbbells only, 45 minutes.');await idle();
 check(await page.evaluate(()=>pcState().ready),'AI marks conversation ready');
 await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await sleep(50);
 const layout=await page.evaluate(()=>{
   const log=document.getElementById('pcLog').getBoundingClientRect();
   const u=document.querySelector('.pc-user').getBoundingClientRect(),a=document.querySelector('.pc-ai').getBoundingClientRect();
   const c=document.querySelector('.pc-compose').getBoundingClientRect(),n=document.getElementById('tabs').getBoundingClientRect();
   return {right:u.right>a.right&&u.left>a.left,composer:c.bottom<=n.top+2&&c.bottom>0,overflow:document.documentElement.scrollWidth<=innerWidth,log:log.height};
 });
 check(layout.right,'user messages right, AI messages left');
 check(layout.composer&&layout.overflow&&layout.log>100,'composer sits above navigation without horizontal overflow: '+JSON.stringify(layout));
 check(await page.evaluate(()=>window.scrollY===0&&document.querySelector('.pc-top').getBoundingClientRect().top>=document.getElementById('top').getBoundingClientRect().bottom),'chat header stays below the app header');
 check(await page.$eval('#pcQuota',e=>e.innerText.includes('23/25 messages · 5/5 builds left today')),'remaining message count updates after sending');
 await shot('t5-02-ai-plan-chat.png');


 await page.click('[data-act="aiReport"][data-kind="planChat"]');
 check(!!await page.$('#aiReportSheet'),'Report AI opens existing report sheet');
 check(await page.evaluate(()=>{const s=AIReport.snapshot('planChat');return String(s.output).includes('Sounds good')&&String(s.input).includes('build muscle');}),'report includes conversation');
 await page.click('#airCancel');

 await page.type('#pcInput','draft text');
 await page.evaluate(()=>render());
 check(await page.$eval('#pcInput',e=>e.value==='draft text'),'unsent text survives re-render');

 const initialHeight=await page.$eval('#pcInput',e=>{e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));return e.getBoundingClientRect().height;});
 await page.focus('#pcInput');
 await page.type('#pcInput','I want to build muscle and train three days a week with dumbbells.');
 await page.keyboard.press('Enter');
 check(await page.$eval('#pcInput',e=>e.tagName==='TEXTAREA'&&e.value.endsWith(String.fromCharCode(10))&&e.getBoundingClientRect().height>0),'mobile Enter inserts a newline in the chat textarea');
 check(await page.$eval('#pcInput',(e,h)=>e.getBoundingClientRect().height>h&&e.scrollWidth<=e.clientWidth,initialHeight),'chat textarea grows and wraps without horizontal scrolling');
 await page.setViewport({width:390,height:480,deviceScaleFactor:2,isMobile:true,hasTouch:true});await sleep(150);
 check(await page.evaluate(()=>{
  const c=document.querySelector('.pc-compose').getBoundingClientRect();
  return document.body.classList.contains('kb-open')&&getComputedStyle(document.getElementById('tabs')).display==='none'&&c.bottom<=innerHeight&&c.bottom>=innerHeight-16;
 }),'open keyboard hides bottom navigation and keeps composer visible');
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});await sleep(150);
 check(await page.evaluate(()=>!document.body.classList.contains('kb-open')&&getComputedStyle(document.getElementById('tabs')).display!=='none'),'closing keyboard restores bottom navigation even while focused');
 await page.evaluate(()=>{const e=document.getElementById('pcInput');e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));e.blur();});
 check(await page.$eval('#pcInput',(e,h)=>e.getBoundingClientRect().height===h,initialHeight),'clearing the chat textarea restores its default height');
 await page.evaluate(()=>{document.getElementById('pcInput').value='';pcState().text='';window.__fail=true;});
 await send('Add some core work.');await idle();
 check(await page.evaluate(()=>!!document.querySelector('.pc-error')&&document.getElementById('pcInput').value==='Add some core work.'),'failed message is restored with an error');
 await page.evaluate(()=>{document.getElementById('pcInput').value='';pcState().text='';});

 await page.evaluate(()=>{window.__hold=true;document.activeElement&&document.activeElement.blur();});await sleep(100); // v52 test7: Build plan is hidden while the keyboard is open
 await page.click('.pc-build');
 await page.waitForSelector('.pc-build.busy');
 check(await page.$eval('.pc-build',e=>e.querySelectorAll('.ai-dots i').length===3&&!document.querySelector('.pc-loading')),'Build plan button shows three bouncing dots');
 await page.evaluate(()=>{window.__hold=false;window.__release();});await idle();
 check(await route()==='planChatPreview','Build plan opens plan preview');
 check(await page.$eval('#title',e=>e.textContent==='Plan preview'),'preview title');
 const built=await page.evaluate(()=>({call:window.__calls.filter(c=>c.b.action==='build').pop().b,p:pcState().plan}));
 check(built.call.messages.filter(m=>m.role==='user').length===2,'build sends the conversation');
 check(built.p.days.length===7&&built.p.days[0].exercises.length===3&&built.p.days[0].exercises.every(e=>e.id&&e.weight===''),'preview plan is converted and deduplicated');
 await shot('t5-04-ai-plan-chat-preview.png');

 await page.click('[data-act="pcDay"][data-i="1"]');
 check(await page.evaluate(()=>document.getElementById('view').innerText.includes('Rest day')),'preview switches days');
 await page.click('[data-act="pcDay"][data-i="0"]');
 await page.type('#pcEditInput','swap squats for leg press');
 await page.evaluate(()=>{window.__hold=true;});
 await page.click('[data-act="pcEdit"]');
 check(await page.evaluate(()=>document.querySelectorAll('.pb-ai .ai-busy .ai-dots i').length===3&&!document.querySelector('.ai-working')),'chat preview AI edit shows dots inside its button');
 await page.evaluate(()=>{window.__hold=false;window.__release();});await idle();
 check(!!await page.$('[data-act="pcEditApply"]'),'Edit with AI shows proposed changes');
 await page.click('[data-act="pcEditApply"]');
 check(await page.evaluate(()=>pcState().plan.days[0].exercises[0].name==='Leg Press'),'AI edit applied');

 await page.$eval('[data-act="pcHand"]',e=>e.scrollIntoView({block:'center'}));
 await page.click('[data-act="pcHand"]');
 check(await route()==='editor','manual editing opens editor');

 await page.evaluate(()=>back());
 check(await route()==='planChatPreview','back from unchanged editor returns to preview');

 await page.click('[data-act="pcStart"]');
 check(await page.evaluate(()=>route.v==='home'&&Store.activePlan()&&Store.activePlan().name==='3-Day Full Body'),'Start this plan saves and activates plan');
 check(await page.evaluate(()=>pcState().messages.length===0),'chat cleared after starting plan');

 // Escaping, Arabic layout, and translations.
 await page.evaluate(()=>{go('chooser');ACT.planChat();});
 await send('<img src=x onerror=alert(1)>');await idle();
 check(await page.evaluate(()=>!document.querySelector('.pc-msg img')&&document.querySelector('.pc-user').textContent.includes('<img')),'message text is escaped');

 const keys=await page.evaluate(()=>Object.keys(I18N.dict('en')).filter(k=>k.startsWith('pc.')));
 const langs=fs.readdirSync(ROOT).filter(f=>/^lang-[a-z]+\.js$/.test(f)).map(f=>f.slice(5,7));
 let missing=[];
 for(const l of langs){
   const src=fs.readFileSync(path.join(ROOT,'lang-'+l+'.js'),'utf8');
   for(const k of keys)if(!src.includes(JSON.stringify(k)+':'))missing.push(l+':'+k);
 }
 check(keys.length>0&&langs.length===15&&missing.length===0,'all chat strings translated in 15 other languages '+missing.join(','));
 await page.setViewport({width:360,height:740,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.evaluate(async()=>{await I18N.load('ar');await I18N.use('ar');render();});
 await sleep(200);
 check(await page.evaluate(()=>document.documentElement.dir==='rtl'&&document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.pc-build').textContent===t('pc.build')),'Arabic chat renders RTL at 360 px');
 // Daily limits in the chat UI.
 await page.evaluate(async()=>{await I18N.load('en');await I18N.use('en');});
 await page.evaluate(()=>{
   window.__quota.chat.remaining=1;window.__quota.build.remaining=0;
   pcState().quota=JSON.parse(JSON.stringify(window.__quota));render();
 });
 check(await page.evaluate(()=>document.querySelector('.pc-build').disabled&&document.getElementById('pcQuota').innerText.includes("You've used all 5 plan builds")),'build limit disables building and explains why');
 await page.evaluate(()=>{window.__quota.build.remaining=2;pcState().quota=JSON.parse(JSON.stringify(window.__quota));render();});
 await send('One more question.');await idle();
 check(await page.evaluate(()=>document.querySelector('.pc-send').disabled&&!document.querySelector('.pc-build').disabled&&document.getElementById('pcQuota').innerText.includes("You've used all 25 chat messages")),'message limit disables sending but still allows building');
 const beforeLimit=await page.evaluate(()=>window.__calls.length);
 await send('Another message.',true);
 check(await page.evaluate(()=>window.__calls.length)===beforeLimit,'Enter does not send after the message limit');

 // Other AI flows use the same dots.
 await page.evaluate(async()=>{await I18N.load('en');await I18N.use('en');});
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.evaluate(()=>{
   const m=Prebuilt.search(Prebuilt.normAnswers({})).plans[0];
   PB.S.id=m.id;PB.S.week=1;PB.S.day=0;PB.S.aiText='make it 3 days upper/lower with 90s rest';
   PB.S.busy=false;PB.S.err='';PB.S.ai=null;PB.S.undo=null;
   stack=[];go('pbPlan',{},false);
   window.__hold=true;
   pbAiSend();
   document.querySelector('.pb-ai').scrollIntoView({block:'center'});
 });
 await page.waitForSelector('.pb-send.busy .ai-dots');
 check(await page.evaluate(()=>{
   const box=document.querySelector('.pb-ai'),h=box.querySelector('.pb-ai-title');
   return box.querySelectorAll('.pb-send .ai-dots i').length===3&&!box.querySelector('.ai-working')&&h.getBoundingClientRect().height<30;
 }),'Edit with AI shows dots only inside submit button and keeps single-line header');
 if(SHOTS){
   await page.evaluate(()=>{
     document.querySelector('.pb-ai').scrollIntoView({block:'center'});
     const toastEl=document.getElementById('toast');if(toastEl){toastEl.className='';toastEl.textContent='';}
     document.querySelectorAll('.ai-dots i').forEach((el,i)=>{const a=el.getAnimations()[0];if(a){a.pause();a.currentTime=[300,150,0][i]+150*i;}});
   });
 }
 await shot('t5-03-edit-ai-dots.png');
 await page.evaluate(()=>{window.__hold=false;window.__release();});
 await page.waitForFunction(()=>!PB.S.busy);

 await page.evaluate(()=>{ai=freshAI();ai.step=AI_STEPS.length;ai.busy=true;go('ai');});
 check(await page.evaluate(()=>document.querySelectorAll('.busy .ai-dots i').length===3),'guided plan builder shows three dots');
 await page.evaluate(()=>{ai.busy=false;ai=null;});

 await page.evaluate(()=>{go('paste');document.getElementById('pasteText').value='Bench press 3x8';window.__hold=true;ACT.parse(document.querySelector('[data-act="parse"]'));});
 await page.waitForSelector('[data-act="parse"] .ai-dots');
 check(await page.evaluate(()=>document.querySelectorAll('[data-act="parse"] .ai-dots i').length===3),'text parser shows three dots');
 await page.evaluate(()=>{window.__hold=false;window.__release();});
 await page.waitForFunction(()=>route.v==='editor');

 await page.evaluate(()=>{
   go('paste');window.__hold=true;
   window.__origJpeg=imageToJpeg;
   imageToJpeg=async()=> 'data:image/jpeg;base64,AA==';
   const f=window.fetch;
   window.fetch=async(url,opts)=>{
     if(String(url).endsWith('/ai/parse-image')){
       await new Promise(r=>{window.__release=r;});
       return new Response(JSON.stringify({error:'ai_failed'}),{status:502});
     }
     return f(url,opts);
   };
   runOCR([new File(['x'],'x.jpg',{type:'image/jpeg'})]);
 });
 await page.waitForFunction(()=>typeof window.__release==='function'&&document.querySelector('#ocrBox.ai-reading'));
 check(await page.evaluate(()=>{
   const d=document.getElementById('ocrDots');
   return !d.hidden&&d.querySelectorAll('.ai-dots i').length===3&&getComputedStyle(document.querySelector('#ocrBox .progress')).display==='none';
 }),'photo AI import shows three dots without a progress bar');

 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 check(await page.evaluate(()=>getComputedStyle(document.querySelector('#ocrDots .ai-dots i')).animationName==='none'),'reduced motion disables dot animation');
 await page.evaluate(()=>{picCtl.abort();window.__hold=false;window.__release();imageToJpeg=window.__origJpeg;});
 await sleep(200);

 // v52 test7: highlighted multi-select chips + unsent composer text are included when Build plan is tapped directly.
 await page.evaluate(()=>{
   planChat=pcFresh();const c=pcState();
   c.messages=[{role:'user',content:'I want to build muscle, 4 days a week, full gym.'},{role:'assistant',content:'What muscles do you want to focus on most?'}];
   c.options=['None / balanced','Chest','Back','Legs','Shoulders','Arms'];c.multiSelect=true;c.selected=[];c.ready=true;c.text='';
   go('planChat',{},false);
 });
 await sleep(150);
 const chipSel=async label=>{const i=await page.$$eval('.pc-chip',(els,l)=>els.findIndex(e=>e.innerText.trim()===l),label);return `.pc-chip[data-i="${i}"]`;};
 await page.click(await chipSel('Chest'));
 await page.click(await chipSel('Arms'));
 check(await page.evaluate(()=>JSON.stringify(pcState().selected)==='["Chest","Arms"]'&&document.querySelectorAll('.pc-chip.on').length===2),'multi-select chips Chest and Arms highlighted');
 check(await page.evaluate(()=>!!document.querySelector('#pcLog > .pc-chips')&&!document.querySelector('.pc-bottom .pc-chips')),'option chips render inside the scrollable chat log');
 await page.type('#pcInput','keep sessions to 45 min');
 await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await sleep(100);
 const callsBefore=await page.evaluate(()=>window.__calls.length);
 await page.click('.pc-build');
 await page.waitForFunction(()=>route.v==='planChatPreview',{timeout:5000}).catch(()=>{});
 const buildCall=await page.evaluate(n=>window.__calls.slice(n).find(x=>x.b&&x.b.action==='build'),callsBefore);
 const lastUser=buildCall&&buildCall.b.messages.filter(m=>m.role==='user').pop();
 check(!!buildCall&&!!lastUser&&lastUser.content.includes('Chest')&&lastUser.content.includes('Arms')&&lastUser.content.includes('keep sessions to 45 min'),'Build plan sends highlighted chips and unsent text: '+JSON.stringify(lastUser));
 check(await page.evaluate(()=>pcState().selected.length===0&&pcState().text===''),'pending selection and composer are cleared after Build plan');

 // v52 test7: the Plans tab always opens the Plans list, even with a saved legacy Guided wizard (STEP 1 OF 8).
 for (const from of ['today','progress']) {
   await page.evaluate(f=>{
     localStorage.setItem('simplelift_flow',JSON.stringify({at:'ai',ai:{step:0,a:{injuries:'',focus:[],equipment:[]}}}));
     stack=[];go(f==='today'?'home':'history',{},false);
   },from);
   await sleep(150);
   await page.click('#tabs button[data-tab="plans"]');
   await sleep(250);
   const st=await page.evaluate(()=>({route:route.v,text:document.getElementById('view').innerText,newPlan:!!document.querySelector('[data-act="chooser"]'),flow:localStorage.getItem('simplelift_flow')}));
   check(st.route==='plans'&&st.newPlan&&!/STEP 1 OF/i.test(st.text)&&!st.flow,'Plans tab from '+from+' opens the Plans list despite saved Guided wizard state: '+JSON.stringify({route:st.route,newPlan:st.newPlan,flow:st.flow}));
 }
 await page.evaluate(()=>{localStorage.setItem('simplelift_flow',JSON.stringify({at:'ai',ai:{step:0,a:{}}}));});
 await page.reload({waitUntil:'domcontentloaded'});await sleep(700);
 check(await page.evaluate(()=>route.v!=='ai'&&!/STEP 1 OF/i.test(document.body.innerText)&&!localStorage.getItem('simplelift_flow')),'launch does not reopen a saved legacy Guided wizard');


 // v52 test8: "? How to" pill beside Edit rest on each workout exercise card -> Google search for that exercise.
 const howPlan={id:'hp1',name:'Push Pull Legs',created:1,next:0,days:[
  {id:'hd1',name:'Push A · Chest',rest:false,exercises:[
   {id:'he1',name:'Barbell Bench Press',sets:3,repMin:6,repMax:8,weight:155,rest:150,note:''},
   {id:'he2',name:'Incline Dumbbell Press',sets:3,repMin:8,repMax:10,weight:50,rest:120,note:''},
   {id:'he3',name:'Cable Fly',sets:3,repMin:10,repMax:12,weight:25,rest:90,note:''}]},
  {id:'hd2',name:'Pull A · Width',rest:false,exercises:[{id:'he4',name:'Pull-Up',sets:3,repMin:6,repMax:10,weight:0,rest:120,note:''}]},
  {id:'hd3',name:'Legs A · Quads',rest:false,exercises:[{id:'he5',name:'Back Squat',sets:3,repMin:6,repMax:8,weight:185,rest:150,note:''}]},
  {id:'hd4',name:'Push B · Shoulders',rest:false,exercises:[{id:'he6',name:'Overhead Press',sets:3,repMin:8,repMax:10,weight:75,rest:120,note:''}]},
  {id:'hd5',name:'Pull B · Thickness',rest:false,exercises:[{id:'he7',name:'Barbell Row',sets:3,repMin:8,repMax:10,weight:115,rest:120,note:''}]},
  {id:'hd6',name:'Legs B · Hinge',rest:false,exercises:[{id:'he8',name:'Romanian Deadlift',sets:3,repMin:8,repMax:10,weight:135,rest:120,note:''}]}]};
 await page.evaluate(pl=>{const d=db();d.plans=[pl];d.activePlanId=pl.id;d.active=null;Store.save();stack=[{v:'today',p:{}}];startWorkout(0);},howPlan);
 await sleep(400);
 const how=await page.evaluate(()=>[...document.querySelectorAll('.ex-card')].map(c=>{
   const a=c.querySelector('.xh-howto'),rest=c.querySelector('[data-act="restEdit"]'),grp=c.querySelector('.xh-grp');
   const chip=c.querySelector('.alttitle .chip.on')||c.querySelector('.exhead h3');
   const meta=c.querySelector('.exmeta .mut').getBoundingClientRect(),ar=a&&a.getBoundingClientRect(),rr=rest.getBoundingClientRect();
   const cs=a&&getComputedStyle(a),b=a&&a.querySelector('b');
   return {name:chip.textContent.trim(),text:a&&a.innerText.replace(/\s+/g,' ').trim(),href:a&&a.getAttribute('href'),target:a&&a.getAttribute('target'),rel:a&&a.getAttribute('rel'),
     grouped:!!(grp&&a&&rest&&a.nextElementSibling===rest),before:!!(a&&ar.right<=rr.left+1),sameRow:!!(a&&Math.abs((ar.top+ar.bottom)/2-(rr.top+rr.bottom)/2)<3&&(Math.abs((ar.top+ar.bottom)/2-(meta.top+meta.bottom)/2)<6||(meta.bottom<=ar.top+1&&ar.top-meta.bottom<24))), // with wider fallback fonts (CI Linux) the reps/rest text wraps onto the line above; How to and Edit rest stay side by side below it
     
     metaAbove:!!(a&&meta.bottom<=ar.top+1),metaRight:meta.right,pillLeft:ar&&ar.left,radius:cs&&cs.borderRadius,bg:cs&&cs.backgroundColor,qBorder:b&&getComputedStyle(b).borderTopColor,qColor:b&&getComputedStyle(b).color,h:ar&&Math.round(ar.height)};
 }));
 check(how.length===3&&how.every(h=>h.text==='? How to'),'? How to pill renders on every exercise card: '+JSON.stringify(how.map(h=>h.text)));
 check(how.every(h=>h.href==='https://www.google.com/search?q='+encodeURIComponent('how to do '+h.name)),'? How to links to the encoded Google search for the exercise name: '+JSON.stringify(how.map(h=>h.href)));
 check(how.every(h=>h.grouped&&h.before&&h.sameRow&&(h.metaRight<=h.pillLeft+1||h.metaAbove)),'? How to sits right beside Edit rest, on the reps/rest row: '+JSON.stringify(how.map(h=>({g:h.grouped,b:h.before,r:h.sameRow}))));
 check(how.every(h=>h.target===null&&h.rel==='noopener noreferrer'),'Android app: ? How to navigates in place so Capacitor hands it to the browser (no unsupported new window)');
 check(how.every(h=>h.qColor==='rgb(94, 232, 178)'),'? How to has the green-tinted ? circle: '+JSON.stringify(how.map(h=>[h.qColor,h.qBorder,h.radius,h.h])));
 // tapping it in the app leaves the workout page via a top-level navigation (handed to the phone browser)
 await page.setRequestInterception(true);
 const blockGoogle=req=>{if(/^https:\/\/www\.google\.com\//.test(req.url()))req.respond({status:200,contentType:'text/html',body:'<title>stub</title>'}).catch(()=>{});else req.continue().catch(()=>{});};
 page.on('request',blockGoogle);
 const navP=page.waitForNavigation({timeout:8000}).catch(()=>null);
 await page.evaluate(()=>{window.__hov=location.href;document.querySelector('.ex-card .xh-howto').click();});
 const nav=await navP;
 const landed=page.url();
 const googleSearch='https://www.google.com/search?q=how%20to%20do%20Barbell%20Bench%20Press';
 const sorryTo=(()=>{try{const u=new URL(landed);return u.pathname==='/sorry/index'?u.searchParams.get('continue')||'':''}catch(e){return ''}})(); // Google sometimes answers automated browsers with a captcha page that points back at the search
 check(landed.startsWith(googleSearch)||sorryTo.startsWith(googleSearch),'tapping ? How to opens the Google search: '+landed);
 await page.goBack({waitUntil:'domcontentloaded'}).catch(()=>{});
 page.off('request',blockGoogle);await page.setRequestInterception(false);
 await sleep(800);
 const backState=await page.evaluate(()=>({v:route.v,active:!!db().active,cards:document.querySelectorAll('.ex-card').length,pills:document.querySelectorAll('.ex-card .xh-howto').length}));
 check(backState.v==='session'&&backState.active&&backState.cards===3&&backState.pills===3,'Back returns to the live workout with ? How to still on each card: '+JSON.stringify(backState));

 // v52 test8: "↗ Swipe ›" hint under overflowing day-pill strips.
 const swipeState=()=>page.evaluate(()=>[...document.querySelectorAll('.daytabs')].map(s=>{const row=s.nextElementSibling;return {view:route.v,over:s.scrollWidth>s.clientWidth+4,shown:!!(row&&row.classList.contains('swipe-row')&&!row.hidden),text:row&&row.classList.contains('swipe-row')?row.innerText.replace(/\s+/g,' ').trim():null,svg:!!(row&&row.querySelector('svg')),sl:Math.round(s.scrollLeft)};}));
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.evaluate(()=>{stack=[];go('home',{},false);});await sleep(400);
 let sw=await swipeState();
 check(sw.length===1&&sw[0].over&&sw[0].shown&&sw[0].text==='Swipe ›'&&sw[0].svg,'Today: Swipe hint shows under the overflowing day row: '+JSON.stringify(sw));
 await shot('t8-swipe-today.png');
 await page.evaluate(()=>{const s=document.querySelector('.daytabs');s.scrollLeft=s.scrollWidth;});await sleep(300);
 sw=await swipeState();
 check(sw.length===1&&!sw[0].shown,'Today: Swipe hint hides once scrolled to the end: '+JSON.stringify(sw));
 await page.evaluate(()=>{document.querySelector('.daytabs').scrollLeft=0;});await sleep(300);
 sw=await swipeState();
 check(sw[0].shown,'Today: Swipe hint comes back when scrolled away from the end');
 await page.evaluate(()=>document.querySelector('.swipe-hint').click());await sleep(700);
 sw=await swipeState();
 check(sw[0].sl>=120&&sw[0].sl<=220,'tapping Swipe hint scrolls the day row right by about 160px: '+sw[0].sl); // 201 with wider fallback fonts on CI
 await page.evaluate(()=>{const d=db();const p=d.plans[0];p.days=p.days.slice(0,2);Store.save();render();});await sleep(300);
 sw=await swipeState();
 check(sw.length===1&&!sw[0].over&&!sw[0].shown,'Today: no Swipe hint when all days fit: '+JSON.stringify(sw));
 await page.evaluate(pl=>{const d=db();d.plans=[pl];Store.save();},howPlan);
 // plan preview (Chat with AI preview)
 await page.evaluate(pl=>{stack=[{v:'plans',p:{}}];const c=pcState();c.plan=JSON.parse(JSON.stringify(pl));c.day=0;go('planChatPreview',{},false);},howPlan);
 await sleep(400);
 sw=await swipeState();
 check(sw.length===1&&sw[0].view==='planChatPreview'&&sw[0].over&&sw[0].shown&&sw[0].text==='Swipe ›'&&sw[0].svg,'Plan preview: Swipe hint shows under the overflowing day tabs: '+JSON.stringify(sw));
 await shot('t8-swipe-preview.png');
 // translations
 const tr=await page.evaluate(async()=>{const out={};for(const l of ['es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id']){await I18N.load(l);const D=I18N.dict(l);out[l]=[D['s.howTo'],D['swipe.hint']];}return out;});
 const missTr=Object.entries(tr).filter(([l,v])=>!v[0]||!v[1]).map(([l])=>l);
 check(missTr.length===0,'How to and Swipe translated in all 15 other languages '+missTr.join(',')+' '+JSON.stringify(tr));


 // SWE-69: Ask AI (Progress) hides "Preview plan change" once the plan update is applied.
 await page.evaluate(howPlan=>{
   const f=window.fetch;
   window.__pgCalls=[];window.__pgFail=false;window.__pgCanAdjust=true;
   window.fetch=async(url,opts={})=>{
     const u=String(url);
     if(u.endsWith('/ai/progress-chat')){
       if(!opts.method||opts.method==='GET')return new Response(JSON.stringify({quota:window.__quota}),{status:200});
       const b=JSON.parse(opts.body||'{}');window.__pgCalls.push(b);
       if(window.__pgFail){window.__pgFail=false;return new Response(JSON.stringify({error:'ai_failed'}),{status:502});}
       if(b.action==='adjust'){const p=JSON.parse(JSON.stringify(howPlan));p.days[0].exercises[0].sets=4;p.notes='Added a set to squats.';return new Response(JSON.stringify({plan:p,quota:window.__quota}),{status:200});}
       return new Response(JSON.stringify({reply:'Here is what I think.',canAdjust:window.__pgCanAdjust,options:['View active plan','How to progress?'],multiSelect:false,quota:window.__quota}),{status:200});
     }
     return f(url,opts);
   };
   const d=db();const pl=JSON.parse(JSON.stringify(howPlan));pl.id='pg1';d.plans=[pl];d.activePlanId=pl.id;d.active=null;Store.save();
   pgAi=null;stack=[{v:'history',p:{}}];ACT.progressAi();
 },howPlan);
 await sleep(200);
 const pgIdle=()=>page.waitForFunction(()=>!pgAiState().busy,{timeout:5000});
 const pgSend=async text=>{await page.type('#pgAiInput',text);await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await sleep(80);await page.$eval('#pgAiForm',f=>f.requestSubmit());await pgIdle();};
 const previewShown=()=>page.evaluate(()=>!!document.querySelector('[data-act="pgAiAdjust"]'));
 check(await page.evaluate(()=>route.v==='progressAi')&&!await previewShown(),'Ask AI opens without Preview plan change before any message');
 await pgSend('Should I change my plan?');
 check(await previewShown(),'Ask AI shows Preview plan change after chatting');
 await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await sleep(80);
 await page.click('[data-act="pgAiAdjust"]');
 await page.waitForSelector('[data-act="pgAiApply"]',{timeout:5000});
 check(!await previewShown(),'Ask AI hides Preview plan change while the preview is open');
 await page.click('[data-act="pgAiDiscard"]');
 check(await previewShown(),'Ask AI: cancelling the preview brings Preview plan change back');
 await page.click('[data-act="pgAiAdjust"]');
 await page.waitForSelector('[data-act="pgAiApply"]',{timeout:5000});
 await page.click('[data-act="pgAiApply"]');await sleep(100);
 const applied=await page.evaluate(()=>({undo:!!document.querySelector('.pgai-undo'),txt:(document.querySelector('.pgai-undo')||{}).innerText||'',btn:!!document.querySelector('[data-act="pgAiAdjust"]'),sets:Store.activePlan().days[0].exercises[0].sets,builds:window.__pgCalls.filter(c=>c.action==='adjust').length}));
 check(applied.sets===4&&applied.undo&&/Plan updated/.test(applied.txt),'Ask AI: applying the preview updates the plan and shows Plan updated. with Undo: '+JSON.stringify(applied));
 check(!applied.btn,'Ask AI: Preview plan change disappears after the plan update is applied');
 await page.evaluate(()=>render());
 check(!await previewShown(),'Ask AI: Preview plan change stays hidden after a re-render');
 await page.click('[data-act="pgAiUndo"]');await sleep(100);
 const undone=await page.evaluate(()=>({undo:!!document.querySelector('.pgai-undo'),btn:!!document.querySelector('[data-act="pgAiAdjust"]'),sets:Store.activePlan().days[0].exercises[0].sets}));
 check(undone.sets===3&&!undone.undo&&!undone.btn,'Ask AI: Undo restores the plan and Preview plan change stays hidden: '+JSON.stringify(undone));
 await page.evaluate(()=>{window.__pgFail=true;});
 await pgSend('What about my bench?');
 check(!await previewShown(),'Ask AI: a failed new message keeps Preview plan change hidden after apply');
 await pgSend('What about my bench?');
 check(await previewShown(),'Ask AI: Preview plan change returns after a new message gets a reply');
 // Chat with AI: starting the built plan clears the chat, so Build plan is gone.
 await page.evaluate(()=>{planChat=pcFresh();const c=pcState();c.messages=[{role:'user',content:'3 days, dumbbells'},{role:'assistant',content:'Ready.'}];c.ready=true;go('planChat',{},false);});
 await sleep(100);
 await page.evaluate(()=>document.activeElement&&document.activeElement.blur());await sleep(80);
 await page.click('.pc-build');
 await page.waitForFunction(()=>route.v==='planChatPreview',{timeout:5000});
 await page.evaluate(()=>document.querySelector('[data-act="pcStart"]').scrollIntoView({block:'center'}));await sleep(100);
 await page.click('[data-act="pcStart"]');await sleep(100);
 await page.evaluate(()=>{stack=[{v:'plans',p:{}}];ACT.planChat();});await sleep(100);
 check(await page.evaluate(()=>route.v==='planChat'&&pcState().messages.length===0&&!document.querySelector('.pc-build')),'Chat with AI: after starting the built plan, reopening the chat shows no Build plan button');

 check(errors.length===0,'no page errors '+errors.join(' | '));
}finally{
 await browser.close();server.close();
}
process.exit(failed?1:0);
