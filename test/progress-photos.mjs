// v52 Progress photos: subtle entry row at the bottom of Progress, photos page, add sheet (compressed JPEG cached in
// IndexedDB and uploaded to the account), pose filter, viewer + delete, side-by-side compare, reload persistence,
// layout at 360/390 px in blue and black themes, and the strings in all 16 languages.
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
const SHOTS=artifactDir('progress-photos');
let failed=0;
const check=(c,m)=>{if(!c){failed++;console.error('FAIL:',m)}else console.log('ok:',m)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PLAN={id:'p1',name:'Push Pull Legs',created:1,next:0,days:[{id:'d1',name:'Push A',rest:false,exercises:[{id:'e1',name:'Barbell Bench Press',sets:3,repMin:6,repMax:8,weight:155,rest:150,note:''}]}]};
const HIST=[{id:'h1',date:Date.now()-3*864e5,planId:'p1',planName:'Push Pull Legs',dayName:'Push A',units:'lb',minutes:45,exercises:[{name:'Barbell Bench Press',sets:[{w:155,r:8},{w:155,r:7}]}]}];
function serve(){
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 const s=http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(ROOT,u);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res)});
 return new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s)));
}
// Fake account API for /api/photos (in memory, per token), so the sync path is exercised without a server.
function fakeApi(){
 const users=new Map();const log=[];
 const u=tok=>{if(!users.has(tok))users.set(tok,{photos:new Map(),deleted:new Set()});return users.get(tok)};
 return {users,log,handle(req){
  const url=new URL(req.url());const p=url.pathname;const m=req.method();
  const tok=((req.headers().authorization)||'').replace(/^Bearer /,'');
  log.push(m+' '+p);
  const cors={'Access-Control-Allow-Origin':req.headers().origin||'*','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'};
  if(m==='OPTIONS')return req.respond({status:204,headers:cors});
  const J=(o,s=200)=>req.respond({status:s,headers:{...cors,'Content-Type':'application/json'},body:JSON.stringify(o)});
  if(!/^[a-f0-9]{64}$/.test(tok))return J({error:'Not signed in'},401);
  const U=u(tok);
  if(p==='/api/photos'&&m==='GET')return J({photos:[...U.photos.values()].map(({image,...r})=>r),deleted:[...U.deleted]});
  if(p==='/api/photos'&&m==='POST'){const b=JSON.parse(req.postData()||'{}');const buf=Buffer.from(b.image||'','base64');
   if(!(buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff))return J({error:'bad_type'},415);
   if(buf.length>350*1024)return J({error:'too_large'},413);
   if(U.deleted.has(b.id))return J({error:'deleted'},410);
   U.photos.set(b.id,{id:b.id,date:b.date,pose:b.pose||'',weight:b.weight??null,unit:b.unit||'',mime:'image/jpeg',bytes:buf.length,createdAt:Date.now(),image:buf});
   const {image,...r}=U.photos.get(b.id);return J({ok:true,photo:r})}
  let mm=p.match(/^\/api\/photos\/([^/]+)\/image$/);
  if(mm&&m==='GET'){const r=U.photos.get(mm[1]);if(!r)return J({error:'not_found'},404);return req.respond({status:200,headers:{...cors,'Content-Type':'image/jpeg'},body:r.image})}
  mm=p.match(/^\/api\/photos\/([^/]+)$/);
  if(mm&&m==='DELETE'){U.photos.delete(mm[1]);U.deleted.add(mm[1]);return J({ok:true})}
  return J({error:'Not found'},404);
 }};
}
const API=fakeApi();
const TOKEN='a'.repeat(64);
async function openApp(browser,port,width,lang='en'){
 const page=await browser.newPage();
 await page.setRequestInterception(true);
 page.on('request',req=>{const url=req.url();if(/\/api\/photos/.test(url)){API.handle(req).catch(()=>req.abort());return}
  if(url.startsWith('http://127.0.0.1:'+port)){req.continue();return}req.abort()});
 await page.evaluateOnNewDocument(()=>{const seed=()=>{try{if(!localStorage.getItem('simplelift_auth')){localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'tester@example.test',verified:true,plan:'paid'}));localStorage.setItem('simplelift_owner','tester@example.test')}}catch(e){}};const clear=Storage.prototype.clear;Storage.prototype.clear=function(){clear.call(this);if(this===window.localStorage)seed()};seed()});
 await page.setViewport({width,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const errs=[];page.on('pageerror',e=>errs.push(e.message));page.errs=errs;
 await page.goto('http://127.0.0.1:'+port+'/?dev=1',{waitUntil:'domcontentloaded'});
 await page.evaluate((plan,hist,lang)=>{localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
  localStorage.setItem('simplelift_lang',lang);localStorage.setItem('simplelift_lang_toast',lang);localStorage.setItem('simplelift_bgalert_asked','1');
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46},plans:[plan],activePlanId:plan.id,history:hist,active:null,updatedAt:1}));
 },PLAN,HIST,lang);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#title')&&document.body.innerText.length>20);
 await sleep(500);
 return page;
}
// noisy test image (so JPEG size is realistic), written to a temp file
async function makeImage(page,name,w,h,seed){
 const b64=await page.evaluate((w,h,seed)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#2a3f9d');g.addColorStop(1,'#1b8f6a');x.fillStyle=g;x.fillRect(0,0,w,h);
  let s=seed;const rnd=()=>{s=(s*1103515245+12345)&0x7fffffff;return s/0x7fffffff};
  for(let i=0;i<900;i++){x.fillStyle='rgba('+Math.floor(rnd()*255)+','+Math.floor(rnd()*255)+','+Math.floor(rnd()*255)+',0.55)';x.fillRect(rnd()*w,rnd()*h,rnd()*60+4,rnd()*60+4)}
  x.fillStyle='#e0b48c';x.beginPath();x.arc(w/2,h*0.2,w*0.08,0,7);x.fill();x.fillStyle='#2fbf8f';x.fillRect(w*0.38,h*0.28,w*0.24,h*0.25);
  return c.toDataURL('image/png').split(',')[1]},w,h,seed);
 const f=path.join(os.tmpdir(),name);fs.writeFileSync(f,Buffer.from(b64,'base64'));return f;
}
const idbAll=page=>page.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('simplelift_photos_v1');r.onsuccess=()=>{const d=r.result;if(!d.objectStoreNames.contains('photos')){res([]);return}const q=d.transaction('photos').objectStore('photos').getAll();q.onsuccess=async()=>{const out=[];for(const p of q.result){let head=[];if(p.blob){const b=new Uint8Array(await p.blob.arrayBuffer());head=[b[0],b[1],b[2]]}out.push({id:p.id,date:p.date,pose:p.pose,weight:p.weight,unit:p.unit,state:p.state,owner:p.owner,size:p.blob?p.blob.size:0,type:p.blob?p.blob.type:'',head})}d.close();res(out)};q.onerror=()=>rej(q.error)};r.onerror=()=>rej(r.error)}));
const overflow=page=>page.evaluate(()=>{const vw=innerWidth;const over=[...document.querySelectorAll('#view *, .sheet *, .ph-viewer *')].filter(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&(b.right>vw+0.5||b.left<-0.5)&&getComputedStyle(e).position!=='fixed'}).map(e=>(e.className||e.tagName)+'').slice(0,6);
 return {doc:document.documentElement.scrollWidth>vw,over}});
async function addPhoto(page,file,pose,date,weight){
 await page.click('[data-act="phAdd"]');await sleep(300);
 const inputs=await page.$$('.ph-sheet input[type=file]');
 check(inputs.length===2,'add sheet has camera and gallery file inputs');
 const cam=await page.$eval('#phCamFile',i=>i.getAttribute('capture')+'|'+i.accept), gal=await page.$eval('#phGalFile',i=>i.getAttribute('capture')+'|'+i.accept);
 check(cam==='environment|image/*'&&gal==='null|image/*','camera input uses capture=environment, gallery input has no capture ('+cam+', '+gal+')');
 await (await page.$('#phGalFile')).uploadFile(file);
 await page.waitForSelector('.ph-prev img',{timeout:8000});
 if(pose){await page.click('.ph-pose [data-v="'+pose+'"]')}
 if(date){await page.$eval('#phDate',(i,d)=>{i.value=d;i.dispatchEvent(new Event('input',{bubbles:true}))},date)}
 if(weight){await page.type('#phWeight',weight)}
 const save=await page.$$('.ph-sheet [data-sv]');
 await save[0].click();await sleep(700);
}
async function main(){
 fs.mkdirSync(SHOTS,{recursive:true});
 const srv=await serve();const port=srv.address().port;
 const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-photos-')),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 let page=await openApp(browser,port,390);
 // 1. Progress screen: subtle row at the bottom
 await page.evaluate(()=>tab('history'));await sleep(600);
 const entry=await page.evaluate(()=>{const e=document.querySelector('#phEntry');if(!e)return null;const v=document.querySelector('#view');
  const last=v.lastElementChild===e;const b=e.getBoundingClientRect();const cs=getComputedStyle(e);
  return {last,text:e.innerText.trim(),h:Math.round(b.height),bg:cs.backgroundColor,tabs:document.querySelectorAll('#view [role=tablist] .ph-entry, .seg .ph-entry').length,svg:!!e.querySelector('svg'),chev:/›/.test(e.textContent),count:!!e.querySelector('.ph-entry-n')}});
 check(entry&&entry.last,'Progress photos row exists and is the last element on the Progress screen: '+JSON.stringify(entry));
 check(entry&&/Progress photos/.test(entry.text)&&entry.svg&&entry.chev&&!entry.count&&entry.tabs===0,'row is subtle: camera icon, label, chevron, no count when empty, not a tab');
 await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await sleep(200);
 await page.screenshot({path:path.join(SHOTS,'progress-bottom-390.png')});
 // 1b. the row is only on the main Progress overview, not inside a tracked exercise or a tracked workout detail
 const hasEntry=()=>page.evaluate(()=>({v:route.v,p:route.p,entry:!!document.querySelector('#phEntry'),text:/Progress photos/.test(document.querySelector('#view').innerText)}));
 await page.evaluate(()=>go('history',{kind:'exercises',ex:'Barbell Bench Press'}));await sleep(500);
 let d=await hasEntry();
 check(d.v==='history'&&d.p.ex==='Barbell Bench Press'&&!d.entry&&!d.text,'Progress photos row is hidden inside a tracked exercise: '+JSON.stringify(d));
 await page.screenshot({path:path.join(SHOTS,'exercise-detail-no-photos-390.png'),fullPage:true});
 await page.evaluate(()=>go('history',{kind:'exercises'}));await sleep(500);
 d=await hasEntry();
 check(d.entry,'Progress photos row is back on the main Progress screen (Tracked exercises): '+JSON.stringify(d));
 await page.evaluate(()=>go('history',{kind:'workouts'}));await sleep(500);
 d=await hasEntry();
 check(d.entry,'Progress photos row shows on the main Progress screen (Tracked workouts): '+JSON.stringify(d));
 await page.evaluate(()=>go('hist',{id:'h1'}));await sleep(500);
 d=await hasEntry();
 check(d.v==='hist'&&!d.entry&&!d.text,'Progress photos row is hidden inside a tracked workout detail: '+JSON.stringify(d));
 await page.evaluate(()=>go('history',{kind:'exercises'}));await sleep(500);
 d=await hasEntry();
 check(d.entry,'Progress photos row shows again after leaving the workout detail: '+JSON.stringify(d));
 // 2. open page, empty state
 await page.evaluate(()=>{window.scrollTo(0,0)});
 await page.click('#phEntry');await sleep(600);
 let pg=await page.evaluate(()=>({v:route.v,title:document.querySelector('#title').textContent,back:getComputedStyle(document.querySelector('#back')).visibility,text:document.querySelector('#view').innerText,empty:!!document.querySelector('.ph-empty')}));
 check(pg.v==='photos'&&pg.title==='Progress photos'&&pg.back==='visible','opens the Progress photos page with title and Back arrow: '+JSON.stringify({v:pg.v,title:pg.title,back:pg.back}));
 check(/Private to your account · Synced securely/.test(pg.text)&&pg.empty&&/No progress photos yet/.test(pg.text),'privacy note and empty state shown');
 await page.screenshot({path:path.join(SHOTS,'empty-390.png')});
 await page.click('[data-act="phCompare"]');await sleep(300);
 check(await page.evaluate(()=>route.v==='photos'&&/at least 2 photos/.test(document.querySelector('#toast').textContent)),'Compare with <2 photos shows a friendly hint');
 // 3. add two photos
 const img1=await makeImage(page,'sl-photo-1.png',2400,3200,11), img2=await makeImage(page,'sl-photo-2.png',1500,2000,29), img3=await makeImage(page,'sl-photo-3.png',1200,1600,47);
 await page.click('[data-act="phAdd"]');await sleep(300);
 await page.screenshot({path:path.join(SHOTS,'add-sheet-empty-390.png')});
 await page.click('.ph-sheet [data-sv="0"]');await sleep(300);
 check(await page.evaluate(()=>!!document.querySelector('.ph-sheet')&&/Choose a photo first/.test(document.querySelector('.sheet-err').textContent)),'saving without a photo asks to choose one');
 await page.evaluate(()=>document.querySelector('.sheet-bg').remove());
 await addPhoto(page,img1,'front','2026-01-12','186.2');
 await page.click('[data-act="phAdd"]');await sleep(300);
 await (await page.$('#phGalFile')).uploadFile(img2);await page.waitForSelector('.ph-prev img');await sleep(200);
 await page.screenshot({path:path.join(SHOTS,'add-sheet-preview-390.png')});
 await page.evaluate(()=>document.querySelector('.sheet-bg').remove());
 await addPhoto(page,img2,'front','2026-03-24','192.4');
 await addPhoto(page,img3,'side','2026-02-18','');
 await sleep(800);
 let cards=await page.evaluate(()=>[...document.querySelectorAll('.ph-card')].map(c=>c.innerText.replace(/\n/g,' | ')));
 check(cards.length===3,'grid shows 3 photos: '+JSON.stringify(cards));
 const cols=await page.evaluate(()=>getComputedStyle(document.querySelector('.ph-grid')).gridTemplateColumns.split(' ').length);
 check(cols===3,'grid has 3 columns');
 check(/Private to your account/.test(await page.evaluate(()=>document.querySelector('#view').innerText)),'photos page shows the account privacy note');
 await page.screenshot({path:path.join(SHOTS,'grid-390.png'),fullPage:true});
 let rows=await idbAll(page);
 const live=rows.filter(r=>r.state!=='deleted');
 check(live.length===3&&live.every(r=>r.type==='image/jpeg'&&r.head[0]===255&&r.head[1]===216&&r.head[2]===255),'IndexedDB holds 3 JPEG photos: '+JSON.stringify(live.map(r=>[r.date,r.pose,r.weight,r.size])));
 check(live.every(r=>r.size<=350*1024)&&live.every(r=>r.owner==='tester@example.test'),'each cached photo is <= 350 KB and tied to the signed-in account (sizes '+live.map(r=>Math.round(r.size/1024)+'KB')+')');
 const dims=await page.evaluate(()=>new Promise(res=>{const r=indexedDB.open('simplelift_photos_v1');r.onsuccess=()=>{const q=r.result.transaction('photos').objectStore('photos').getAll();q.onsuccess=async()=>{const o=[];for(const p of q.result){if(!p.blob)continue;const bm=await createImageBitmap(p.blob);o.push(Math.max(bm.width,bm.height))}res(o)}}}));
 check(dims.every(d=>d<=1080),'longest edge <= 1080 px ('+dims+')');
 check(!Object.keys(await page.evaluate(()=>Object.assign({},localStorage))).some(k=>/photo/i.test(k)),'no photo data in localStorage');
 const srvPhotos=API.users.get(TOKEN);
 check(srvPhotos&&srvPhotos.photos.size===3,'all 3 photos uploaded to the account API ('+(srvPhotos?srvPhotos.photos.size:0)+')');
 check(live.every(r=>r.state==='synced'),'cached photos marked synced after upload');
 // pose filter
 await page.click('[data-act="phFilter"][data-v="side"]');await sleep(300);
 cards=await page.evaluate(()=>[...document.querySelectorAll('.ph-card')].map(c=>c.innerText.replace(/\n/g,' | ')));
 check(cards.length===1&&/Feb 18/.test(cards[0]),'Side filter shows only the side photo: '+JSON.stringify(cards));
 await page.click('[data-act="phFilter"][data-v="back"]');await sleep(300);
 check(await page.evaluate(()=>document.querySelectorAll('.ph-card').length===0&&/No photos with this pose/.test(document.querySelector('#view').innerText)),'Back filter with no matches shows a hint');
 await page.click('[data-act="phFilter"][data-v="front"]');await sleep(300);
 check(await page.evaluate(()=>document.querySelectorAll('.ph-card').length===2),'Front filter shows 2 photos');
 // compare
 await page.click('[data-act="phCompare"]');await sleep(500);
 let cmp=await page.evaluate(()=>({v:route.v,title:document.querySelector('#title').textContent,frames:[...document.querySelectorAll('.ph-frame')].map(f=>f.innerText.replace(/\n/g,' | ')),sum:(document.querySelector('#phSummary')||{}).innerText,before:(document.querySelector('select[data-phsel=before]')||{}).selectedOptions?.[0]?.textContent,after:(document.querySelector('select[data-phsel=after]')||{}).selectedOptions?.[0]?.textContent,pose:document.querySelector('[data-act="phCmpPose"].on')?.dataset.v}));
 check(cmp.v==='photoCompare'&&cmp.title==='Compare','Compare opens with title Compare');
 check(cmp.pose==='front'&&/Jan 12/.test(cmp.before||'')&&/Mar 24/.test(cmp.after||''),'Compare defaults to oldest vs newest within the active Front filter: '+JSON.stringify([cmp.pose,cmp.before,cmp.after]));
 check(cmp.frames.length===2&&/186.2 lb/.test(cmp.frames[0])&&/192.4 lb/.test(cmp.frames[1]),'side-by-side frames show date, weight and pose: '+JSON.stringify(cmp.frames));
 check(/10 weeks/.test(cmp.sum||'')&&/186.2 lb/.test(cmp.sum)&&/192.4 lb/.test(cmp.sum)&&/\+6.2 lb/.test(cmp.sum),'summary shows elapsed time and weight change: '+JSON.stringify(cmp.sum));
 await page.screenshot({path:path.join(SHOTS,'compare-390.png'),fullPage:true});
 await page.click('#back');await sleep(400);
 check(await page.evaluate(()=>route.v==='photos'),'Back from Compare returns to Progress photos');
 await page.click('[data-act="phFilter"][data-v="all"]');await sleep(200);
 await page.click('[data-act="phCompare"]');await sleep(400);
 const sideId=await page.evaluate(()=>phList.find(p=>p.pose==='side').id);
 await page.select('select[data-phsel=after]',sideId);await sleep(400);
 cmp=await page.evaluate(()=>({sum:(document.querySelector('#phSummary')||{}).innerText,frames:[...document.querySelectorAll('.ph-frame')].map(f=>f.innerText.replace(/\n/g,' | '))}));
 check(/Feb 18/.test(cmp.frames[1]||'')&&!/→/.test(cmp.sum||'')&&!/lb/.test(cmp.sum||''),'weight delta omitted when one photo has no weight: '+JSON.stringify(cmp));
 await page.click('#back');await sleep(300);
 // viewer + delete
 await page.click('.ph-card');await sleep(400);
 let vw=await page.evaluate(()=>{const v=document.querySelector('.ph-viewer');return v?{text:v.innerText,img:!!v.querySelector('img')}:null});
 check(vw&&vw.img&&/Delete photo/.test(vw.text),'tapping a photo opens the full-size viewer with Delete photo: '+JSON.stringify(vw));
 await page.screenshot({path:path.join(SHOTS,'viewer-390.png')});
 await page.click('.ph-viewer [data-act="phDelete"]');await sleep(300);
 check(await page.evaluate(()=>/Delete this photo\?/.test(document.querySelector('.sheet-bg')?.innerText||'')),'delete asks for confirmation');
 await page.evaluate(()=>[...document.querySelectorAll('.sheet-acts .btn')].find(b=>b.textContent.trim()==='Cancel').click());await sleep(300);
 check((await idbAll(page)).filter(r=>r.state!=='deleted').length===3,'cancelling keeps the photo');
 await page.click('.ph-viewer [data-act="phDelete"]');await sleep(300);
 await page.evaluate(()=>[...document.querySelectorAll('.sheet-acts .btn')].find(b=>b.textContent.trim()==='Delete photo').click());await sleep(800);
 cards=await page.evaluate(()=>[...document.querySelectorAll('.ph-card')].length);
 check(cards===2&&await page.evaluate(()=>!document.querySelector('.ph-viewer')),'confirmed delete removes the photo and closes the viewer ('+cards+')');
 check(API.users.get(TOKEN).photos.size===2&&API.users.get(TOKEN).deleted.size===1,'delete reached the account API');
 // reload persistence + entry count
 await page.reload({waitUntil:'domcontentloaded'});await sleep(900);
 await page.evaluate(()=>tab('history'));await sleep(800);
 const cnt=await page.evaluate(()=>document.querySelector('#phEntry .ph-entry-n')?.textContent);
 check(cnt==='2','after reload the Progress row shows the photo count 2 ('+cnt+')');
 await page.click('#phEntry');await sleep(700);
 check(await page.evaluate(()=>document.querySelectorAll('.ph-card').length===2&&[...document.querySelectorAll('.ph-card img')].every(i=>i.naturalWidth>0)),'photos survive a page reload and render from the cache');
 // second device: clear local cache, photos come back from the account
 await page.evaluate(()=>new Promise(res=>{const r=indexedDB.deleteDatabase('simplelift_photos_v1');r.onsuccess=r.onerror=r.onblocked=()=>res()}));
 await page.reload({waitUntil:'domcontentloaded'});await sleep(700);
 await page.evaluate(()=>tab('history'));await sleep(300);await page.click('#phEntry');await sleep(1500);
 const restored=(await idbAll(page)).filter(r=>r.state!=='deleted').length;
 check(restored===2&&await page.evaluate(()=>document.querySelectorAll('.ph-card').length===2),'photos re-download from the account when the local cache is empty ('+restored+')');
 await page.click('#back');await sleep(300);
 check(await page.evaluate(()=>route.v==='history'),'Back from Progress photos returns to Progress');
 check(page.errs.length===0,'no page errors '+page.errs.join('; '));
 // layout at 360 / 390, blue and black
 for(const w of [360,390]){
  await page.setViewport({width:w,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  for(const theme of ['blue','black']){
   await page.evaluate(th=>{document.body.classList.toggle('theme-black',th==='black')},theme);
   await page.evaluate(()=>tab('history'));await sleep(400);
   let o=await overflow(page);check(!o.doc&&!o.over.length,w+' '+theme+': Progress no overflow '+JSON.stringify(o));
   await page.evaluate(()=>go('photos'));await sleep(400);
   o=await overflow(page);check(!o.doc&&!o.over.length,w+' '+theme+': photos page no overflow '+JSON.stringify(o));
   await page.screenshot({path:path.join(SHOTS,'grid-'+w+'-'+theme+'.png'),fullPage:true});
   await page.click('[data-act="phAdd"]');await sleep(400);
   o=await overflow(page);check(!o.doc&&!o.over.length,w+' '+theme+': add sheet no overflow '+JSON.stringify(o));
   await page.screenshot({path:path.join(SHOTS,'add-'+w+'-'+theme+'.png')});
   await page.evaluate(()=>document.querySelector('.sheet-bg').remove());
   await page.evaluate(()=>go('photoCompare'));await sleep(400);
   o=await overflow(page);check(!o.doc&&!o.over.length,w+' '+theme+': compare no overflow '+JSON.stringify(o));
   await page.screenshot({path:path.join(SHOTS,'compare-'+w+'-'+theme+'.png'),fullPage:true});
  }
 }
 await page.close();
 // languages
 const codes=['en','es','fr','de','pt','it','nl','ru','tr','pl','zh','ja','ko','ar','hi','id'];
 const keys=['ph.title','ph.private','ph.add','ph.compare','ph.needTwo','ph.all','ph.front','ph.side','ph.back','ph.empty','ph.delete','ph.take','ph.gallery','ph.save','ph.before','ph.after','ph.storedNote'];
 for(const lang of codes){
  const p=await openApp(browser,port,360,lang);
  const r=await p.evaluate(async(lang,keys)=>{if(lang!=='en')await I18N.use(lang);tab('history');await new Promise(r=>setTimeout(r,300));
   const e=document.querySelector('#phEntry');const d=I18N.dict(lang)||{};
   return {row:e?e.innerText.trim():'',vals:keys.map(k=>t(k)),own:keys.map(k=>d[k]!==undefined),priv:t('ph.private')}},lang,keys);
  const missing=r.vals.some((v,i)=>!v||v===keys[i])||r.own.some(x=>!x);
  const translated=lang==='en'||r.vals[0]!=='Progress photos';
  check(!missing&&translated&&r.row.includes(r.vals[0]),lang+': photo strings present and translated ('+r.vals[0]+' / '+r.priv+')');
  await p.evaluate(()=>go('photos'));await sleep(400);
  const o=await overflow(p);check(!o.doc&&!o.over.length,lang+': photos page at 360 px no overflow '+JSON.stringify(o));
  if(['de','ar','ja'].includes(lang))await p.screenshot({path:path.join(SHOTS,'photos-'+lang+'.png'),fullPage:true});
  await p.close();
 }
 // key placement: new keys sit before __ex in every lang file
 for(const lang of codes.filter(c=>c!=='en')){const s=fs.readFileSync(path.join(ROOT,'lang-'+lang+'.js'),'utf8');check(s.indexOf('"ph.title"')>0&&s.indexOf('"ph.title"')<s.indexOf('"__ex"'),lang+': ph keys are before __ex')}
 await browser.close();srv.close();
 console.log('screenshots: '+SHOTS);
 console.log(failed?'FAILED '+failed:'ALL OK');
 process.exit(failed?1:0);
}
main().catch(e=>{console.error(e);process.exit(1)});
