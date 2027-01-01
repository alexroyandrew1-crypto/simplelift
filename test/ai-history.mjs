// Saved AI chats: real browser, real Worker and an in-memory D1. No external network.
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import {fileURLToPath,pathToFileURL} from 'url';
import {chromePath} from './browser-env.mjs';
import {stageWorker} from '../worker/test/load-worker.mjs';

const require=createRequire(import.meta.url);
const puppeteer=require('puppeteer-core');
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const initSqlJs=require(path.join(ROOT,'worker','node_modules','sql.js'));
const SQL=await initSqlJs();
const sdb=new SQL.Database();
const WROOT=path.join(ROOT,'worker');
sdb.exec(fs.readFileSync(path.join(WROOT,'schema.sql'),'utf8'));
for(const f of fs.readdirSync(path.join(WROOT,'migrations')).sort()){
 try{sdb.exec(fs.readFileSync(path.join(WROOT,'migrations',f),'utf8'));}catch(e){if(!/duplicate column/.test(e.message))throw e;}
}
class Stmt{constructor(sql){this.sql=sql;this.args=[];}bind(...a){this.args=a;return this;}
 _rows(){const st=sdb.prepare(this.sql);st.bind(this.args);const out=[];while(st.step())out.push(st.getAsObject());st.free();return out;}
 async first(){return this._rows()[0]||null;}async all(){return{results:this._rows()};}async run(){this._rows();return{success:true};}}
const DB={prepare:s=>new Stmt(s),batch:async list=>{for(const s of list)await s.run();}};
const rows=(sql,...args)=>new Stmt(sql).bind(...args)._rows();
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sl-aihistory-'));
const built=stageWorker(path.join(tmp,'worker'));
const W=(await import(pathToFileURL(path.join(built,'index.mjs')).href)).default;
const H=await import(pathToFileURL(path.join(built,'ai-history.js')).href);

function user(id){
 const token=crypto.randomBytes(32).toString('hex');
 sdb.run('INSERT INTO users(id,email,salt,hash,iter,created,verified,plan) VALUES(?,?,?,?,?,?,?,?)',[id,id+'@example.com','00','x',1,1,1,'paid']);
 sdb.run('INSERT INTO tokens(hash,user_id,kind,created,expires) VALUES(?,?,?,?,?)',[crypto.createHash('sha256').update(token).digest('hex'),id,'web',1,Date.now()+1e9]);
 return token;
}
const tokenA=user('alice'),tokenB=user('bob');
const plan={name:'Simple Strength',notes:'Two lifting days.',days:[
 {name:'Mon',rest:false,estMinutes:45,exercises:[{name:'Goblet Squat',sets:3,repMin:8,repMax:12,rest:90,note:''},{name:'Dumbbell Row',sets:3,repMin:8,repMax:12,rest:90,note:''}]},
 {name:'Tue',rest:true,estMinutes:0,exercises:[]}]};
const prompts=[];
let failDelete=false;
const deletes=[];
const env={DB,AI_PROVIDER:'xai',XAI_API_KEY:'test-key-not-real',AI_GLOBAL_DAILY_LIMIT:'9999',AI_SPEND_CAP_USD:'20',
 FETCH:async(url,opts)=>{
  const b=JSON.parse(opts.body);prompts.push(JSON.parse(b.messages[1].content));
  const name=b.response_format.json_schema.name;
  const out=name==='simple_lift_progress_chat'
   ?{reply:'Your training is consistent.',canAdjust:false,options:[],multiSelect:false}
   :name==='simple_lift_chat'
    ?{known:{},reply:'Got it. I can build your plan.',ready:true,options:['Monday','Friday'],multiSelect:false}
    :plan;
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(out)}}],usage:{prompt_tokens:10,completion_tokens:10,total_tokens:20}}));
 }};

const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
const server=http.createServer((req,res)=>{
 let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';
 const f=path.join(ROOT,u);
 if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(f).pipe(res);
});
let failed=0;
const check=(c,m)=>{if(!c){failed++;console.error('FAIL:',m);}else console.log('ok:',m);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:path.join(tmp,'browser'),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-proxy-server']});
try{
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>{errors.push(String(e));console.error('PAGEERROR',String(e));});
 await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
 await page.exposeFunction('__worker',async(url,method,auth,body,base)=>{
   const u=new URL(url);
   if(method==='DELETE'){deletes.push(u.pathname);if(failDelete){failDelete=false;return{status:500,body:JSON.stringify({error:'Server error'})};}}
   const r=await W.fetch(new Request('https://api.test'+u.pathname+u.search,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:['POST','PUT'].includes(method)?body:undefined}),env);
   return{status:r.status,body:await r.text()};
 });
 await page.evaluateOnNewDocument(()=>{
   window.fetch=async(url,opts={})=>{
     const u=String(url);
     if(u.startsWith(API_URL)){
       const p=new URL(u).pathname;
       if(p.startsWith('/ai/chats')||p==='/ai/plan-chat'||p==='/ai/progress-chat'){
         const h=opts.headers||{};
         const r=await window.__worker(u,opts.method||'GET',h.Authorization||'',opts.body||null);
         return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/json'}});
       }
     }
     return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});
   };
   window.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{PlayBilling:{restore:async()=>({code:0,purchases:[{purchaseToken:'t',productId:'simplelift_pro',acknowledged:true,autoRenewing:true,purchaseState:1}]}),getProducts:async()=>({code:0,products:[]}),acknowledge:async()=>({ok:true}),addListener:()=>({remove(){}})}}};
 });
 const base='http://127.0.0.1:'+server.address().port+'/?dev=1';
 await page.goto(base,{waitUntil:'domcontentloaded'});
 const login=async(token,id)=>{
   await page.evaluate((token,id)=>{
     localStorage.clear();
     localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
     localStorage.setItem('simplelift_auth',JSON.stringify({token,email:id+'@example.com',verified:true,plan:'paid'}));
     localStorage.setItem('simplelift_owner',id+'@example.com');
     localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_lang_toast','en');
     localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true},plans:[],activePlanId:null,history:[],active:null,updatedAt:1}));
   },token,id);
   await page.reload({waitUntil:'domcontentloaded'});await sleep(500);
 };
 await login(tokenA,'alice');

 const click=async sel=>{
   await page.waitForSelector(sel,{visible:true,timeout:5000});
   await page.$eval(sel,e=>{e.scrollIntoView({block:'center'});e.click();});
 };
 const dialog=async(confirm=true)=>{
   await page.waitForSelector('.sheet-bg [data-sv]',{timeout:5000});
   const title=await page.$eval('.sheet-bg h3',e=>e.textContent);
   await click('.sheet-bg [data-sv="'+(confirm?'0':'1')+'"]');
   await sleep(200);
   return title;
 };
 const openPlan=async()=>{
   await page.evaluate(()=>{stack=[];go('home',{},false);ACT.planChat();});
   await page.waitForFunction(()=>route.v==='planChat'&&pcState().aihLoaded&&!pcState().aihLoading,{timeout:5000});
   await sleep(100);
 };
 const send=async(text,progress=false)=>{
   const input=progress?'#pgAiInput':'#pcInput';
   await page.type(input,text);
   await page.$eval(progress?'#pgAiForm':'#pcForm',f=>f.requestSubmit());
   await page.waitForFunction(progress=>!(progress?pgAiState():pcState()).busy,{},progress);
   await sleep(100);
 };
 const logText=()=>page.$eval('#pcLog',e=>e.innerText);
 const chats=()=>rows("SELECT * FROM ai_chats WHERE user_id='alice' ORDER BY created,rowid");
 const shot=async name=>{if(process.env.AI_HISTORY_SHOTS){fs.mkdirSync(process.env.AI_HISTORY_SHOTS,{recursive:true});await sleep(250);await page.screenshot({path:path.join(process.env.AI_HISTORY_SHOTS,name)});}};

 await openPlan();
 await send('I want to build muscle with dumbbells only.');
 const first=chats()[0];
 check(!!first&&rows('SELECT * FROM ai_messages WHERE chat_id=?',first.id).length===2,'sending a plan chat message saves the conversation');

 await page.evaluate(()=>{document.activeElement&&document.activeElement.blur();document.body.classList.remove('kb-open');});
 await sleep(350);
 await click('.pc-build');
 await page.waitForFunction(()=>route.v==='planChatPreview',{timeout:5000});
 check(rows("SELECT * FROM ai_messages WHERE chat_id=? AND type='plan'",first.id).length===1,'built plan is saved');

 await page.reload({waitUntil:'domcontentloaded'});await sleep(500);
 await openPlan();
 let text=await logText();
 check(text.includes('I want to build muscle with dumbbells only.')&&text.includes('Got it. I can build your plan.')&&text.includes('Simple Strength'),'plan chat reopens with saved messages and plan after reload');
 check(await page.evaluate(()=>pcState().known.goal==='Build muscle'&&!!document.querySelector('.pc-view')),'known answers and plan preview are restored');
 await shot('chat.png');

 await send('Make Mondays a lifting day.');
 check(chats().length===1&&rows("SELECT * FROM ai_messages WHERE chat_id=? AND role='user'",first.id).length===2,'restored chat continues instead of creating another chat');

 await page.evaluate(()=>{stack=[];ACT.progressAi();});
 await page.waitForFunction(()=>route.v==='progressAi'&&pgAiState().aihLoaded);
 await send('How consistent am I?',true);
 check(chats().some(c=>c.kind==='progress'),'Ask AI conversation is saved');
 await page.reload({waitUntil:'domcontentloaded'});await sleep(500);
 await page.evaluate(()=>{stack=[];ACT.progressAi();});
 await page.waitForFunction(()=>document.getElementById('pcLog')&&document.getElementById('pcLog').innerText.includes('How consistent am I?'),{timeout:5000});
 check((await logText()).includes('Your training is consistent.'),'Ask AI reopens with its saved history');

 await H.saveCoachNote(env,'alice',{title:'Coach note <img src=x onerror=alert(1)>',content:'Nice work on your last workout.'});
 await click('[data-act="aihOpenList"]');
 await page.waitForFunction(()=>route.v==='aiHistory'&&document.querySelectorAll('.aih-item').length===3);
 check(await page.$$eval('.aih-item',e=>e.length)===3,'history lists plan chats, Ask AI chats, and coach notes');
 check(!await page.$('.aih img'),'chat titles are rendered as text');
 await shot('history.png');

 const coach=chats().find(c=>c.kind==='coach');
 await click('[data-act="aihOpen"][data-id="'+coach.id+'"]');
 await page.waitForFunction(()=>route.v==='aiCoachNote');
 check(await page.$eval('#view',e=>e.innerText.includes('Nice work on your last workout.')),'coach note opens from history');
 await page.evaluate(()=>back());
 await page.waitForSelector('[data-act="aihDelete"][data-id="'+coach.id+'"]');

 await click('[data-act="aihDelete"][data-id="'+coach.id+'"]');
 await dialog(false);
 check(chats().length===3&&deletes.length===0,'cancelling single-chat deletion keeps the chat');
 await click('[data-act="aihDelete"][data-id="'+coach.id+'"]');
 await dialog(true);
 await page.waitForFunction(()=>document.querySelectorAll('.aih-item').length===2);
 check(chats().length===2&&!rows('SELECT * FROM ai_messages WHERE chat_id=?',coach.id).length,'confirming deletes only the selected chat');

 await click('[data-act="aihOpen"][data-id="'+first.id+'"]');
 await page.waitForFunction(()=>route.v==='planChat');
 check((await logText()).includes('Make Mondays a lifting day.'),'opening a past chat restores it');

 await page.evaluate(()=>{stack=[];go('settings',{sec:'account'},false);});
 await page.waitForSelector('#aihSettings');
 check(await page.$eval('#aihSettings [data-act="aihClear"]',e=>e.textContent.trim())==='Clear AI history','Settings shows Clear AI history');
 await shot('settings.png');

 await click('#aihSettings [data-act="aihClear"]');
 const title=await dialog(false);
 check(title==='Clear AI history'&&chats().length===2&&deletes.length===1,'cancelling Clear AI history keeps all chats');

 failDelete=true;
 await click('#aihSettings [data-act="aihClear"]');
 await dialog(true);
 check(chats().length===2&&await page.evaluate(()=>pcState().messages.length>0),'failed clearing keeps server and on-screen history');

 await click('#aihSettings [data-act="aihClear"]');
 await dialog(true);
 await page.waitForFunction(()=>!aihDeleting&&pcState().messages.length===0,{timeout:5000});
 check(chats().length===0&&rows("SELECT * FROM ai_messages WHERE user_id='alice'").length===0,'confirming Clear AI history deletes all chats and messages');
 await openPlan();
 check(!(await logText()).includes('I want to build muscle')&&await page.evaluate(()=>pcState().messages.length===0),'cleared chat does not reappear when reopened');
 await page.reload({waitUntil:'domcontentloaded'});await sleep(500);
 await openPlan();
 check(await page.evaluate(()=>pcState().messages.length===0),'cleared history stays empty after reload');

 await send('A fresh conversation after clearing.');
 check(chats().length===1&&!prompts.at(-1).memory,'new conversation after clearing has no previous AI memory');

 await page.evaluate(()=>{stack=[];go('settings',{sec:'account'},false);});
 await click('#aihSettings [data-act="aihOpenList"]');
 await page.waitForFunction(()=>document.querySelectorAll('.aih-item').length===1);
 check(true,'Settings opens the list for managing individual chats');

 await login(tokenB,'bob');
 await openPlan();
 check(await page.evaluate(()=>pcState().messages.length===0),'another account does not see the previous account chat');
 await click('[data-act="aihOpenList"]');
 await page.waitForSelector('#aihEmpty');
 check(true,'another account sees an empty history');

 const translation=await page.evaluate(async()=>{
   const keys=Object.keys(I18N.dict('en')).filter(k=>k.startsWith('aih.'));
   const missing=[];
   for(const [lang] of I18N.LANGS){
     if(lang==='en')continue;
     await I18N.load(lang);
     const d=I18N.dict(lang)||{};
     for(const k of keys)if(!d[k])missing.push(lang+':'+k);
   }
   return{count:keys.length,missing};
 });
 check(translation.count>0&&translation.missing.length===0,'all history strings are translated '+translation.missing.join(', '));
 check(errors.length===0,'no page errors '+errors.join(' | '));
}finally{
 await browser.close();server.close();
 fs.rmSync(tmp,{recursive:true,force:true});
}
process.exit(failed?1:0);
