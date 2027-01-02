// v52: toggling a setting / on-off control on the same screen must not replay the page fade-in
// (render() used to restart main's "fade" animation on every redraw, so the whole screen flashed).
// Opening a different screen still fades in. Friends privacy layout is unchanged.
import {createRequire} from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import {fileURLToPath} from 'url';
import {chromePath} from './browser-env.mjs';
const require=createRequire(import.meta.url);
const puppeteer=require('puppeteer-core');
const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.resolve(HERE,'..');
let failed=0;
const check=(c,m)=>{if(!c){failed++;console.error('FAIL:',m)}else console.log('ok:',m)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PLAN={id:'p1',name:'PPL',created:1,next:0,days:[0,1,2,3,4,5,6].map(i=>({id:'d'+i,name:'Day '+i,rest:false,exercises:[{id:'e'+i,name:'Barbell Bench Press',sets:3,repMin:6,repMax:8,weight:155,rest:150,note:''}]}))};
function serve(){
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
 const s=http.createServer((req,res)=>{let u=decodeURIComponent(req.url.split('?')[0]);if(u==='/')u='/index.html';const f=path.join(ROOT,u);
  if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res)});
 return new Promise(r=>s.listen(0,'127.0.0.1',()=>r(s)));
}
// Click a control and report whether #view replayed its entrance animation, its opacity mid-way, and scroll.
async function tap(page,sel,scroll){
 return page.evaluate(async(sel,scroll)=>{
  const v=document.querySelector('#view');
  if(scroll!=null)scrollTo(0,scroll);
  await new Promise(r=>setTimeout(r,60));
  const anims=[];const h=e=>{if(e.target===v)anims.push(e.animationName)};
  document.addEventListener('animationstart',h,true);
  const el=document.querySelector(sel);if(!el)return {missing:sel};
  const y0=scrollY,was=el.getAttribute('aria-checked')??el.getAttribute('aria-pressed')??el.getAttribute('aria-selected');
  el.click();
  const now=()=>{const n=document.querySelector(sel);return n?(n.getAttribute('aria-checked')??n.getAttribute('aria-pressed')??n.getAttribute('aria-selected')):null};
  const justAfter=now();
  await new Promise(r=>setTimeout(r,60));
  const op=getComputedStyle(v).opacity;
  const running=v.getAnimations().some(a=>a.animationName==='fade');
  await new Promise(r=>setTimeout(r,400));
  document.removeEventListener('animationstart',h,true);
  return {anims,op,running,y0,y1:scrollY,maxY:Math.max(0,document.documentElement.scrollHeight-innerHeight),was,justAfter,after:now(),route:route.v};
 },sel,scroll??null);
}
async function go(page,fn){await page.evaluate(fn);await sleep(450)}
async function navFade(page,src){
 return page.evaluate(async src=>{
  const v=document.querySelector('#view');const anims=[];const h=e=>{if(e.target===v)anims.push(e.animationName)};
  document.addEventListener('animationstart',h,true);
  eval(src);await new Promise(r=>setTimeout(r,80));
  document.removeEventListener('animationstart',h,true);
  return anims;
 },src);
}
async function main(){
 const srv=await serve();
 const browser=await puppeteer.launch({executablePath:chromePath(),headless:'new',userDataDir:fs.mkdtempSync(path.join(os.tmpdir(),'sl-flash-')),args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
 const port=srv.address().port;
 const page=await browser.newPage();
 const errs=[];page.on('pageerror',e=>errs.push(e.message));
 await page.evaluateOnNewDocument(()=>{try{if(!localStorage.getItem('simplelift_auth')){localStorage.setItem('simplelift_auth',JSON.stringify({token:'a'.repeat(64),email:'tester@example.test',verified:true,plan:'paid'}));localStorage.setItem('simplelift_owner','tester@example.test')}}catch(e){}});
 await page.setViewport({width:390,height:600,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 await page.goto('http://127.0.0.1:'+port+'/?dev=1',{waitUntil:'domcontentloaded'});
 await page.evaluate(PLAN=>{localStorage.setItem('simplelift_terms',JSON.stringify({v:LEGAL.v,at:new Date().toISOString()}));
  localStorage.setItem('simplelift_lang','en');localStorage.setItem('simplelift_bgalert_asked','1');
  localStorage.setItem('simplelift_v1',JSON.stringify({version:1,settings:{units:'lb',unitsChosen:true,themeVer:46},plans:[PLAN],activePlanId:'p1',history:[],active:null,updatedAt:1}));},PLAN);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#title')&&document.body.innerText.length>20);
 await sleep(500);

 const noFlash=(r,name)=>{check(!r.missing&&r.anims.length===0&&!r.running&&+r.op>0.99,name+' does not replay the page fade '+JSON.stringify(r))};

 // Friends privacy
 await page.evaluate(()=>{Friends.S.data={profile:{name:'Tester',code:'SL-AAAA',privacy:{share:true,workouts:true,streak:true,prs:true,prWeights:true,plan:true}},friends:[],requests:[],feed:[]};Friends.S.at=Date.now()+1e9;go('frPrivacy')});
 await sleep(500);
 check(await page.evaluate(()=>!!document.querySelector('.fr-master')&&document.querySelectorAll('.fr-tlist .fr-trow').length===5),'Friends privacy layout unchanged (master card + 5 sharing rows)');
 for(const k of ['streak','workouts','prWeights','prs','plan']){
  const r=await tap(page,'[data-act="frToggle"][data-k="'+k+'"]');
  noFlash(r,'Friends privacy '+k+' toggle');
  check(r.justAfter!==r.was,'Friends privacy '+k+' toggle switches '+r.was+' -> '+r.justAfter);
 }
 let r=await tap(page,'[data-act="frToggle"][data-k="share"]');
 noFlash(r,'Friends privacy master switch');

 // Settings > Workout (scrolled down so a jump would show)
 await go(page,()=>{stack=[];route={v:'settings',p:{sec:'workout'}};afterNav()});
 await sleep(3500); // let any earlier error toast (Friends privacy save failing offline) finish hiding
 for(const sel of ['[data-act="toggleRpeSetting"]','[data-act="copyW"]','[data-act="keepAwake"]','[data-act="toggleWarmupSetting"]','#modePicker button[data-v="none"]','[data-act="endT"][data-k="snd"]','[data-act="startT"]','[data-act="restT"]','[data-act="restT"]']){
  r=await tap(page,sel,250);
  noFlash(r,'Settings Workout '+sel);
  // Turning the rest timer off removes its option rows, so the page gets shorter and the scroll position is clamped to the new bottom; that is not a jump.
  const clamped=r.y1<r.y0&&Math.abs(r.y1-r.maxY)<=1;
  check(r.y1===r.y0||clamped,'Settings Workout '+sel+' keeps the scroll position ('+r.y0+' -> '+r.y1+(clamped?', clamped to the shorter page':'')+')');
 }
 // Settings > Customize
 await go(page,()=>{go('settings',{sec:'customize'})});
 for(const sel of ['[data-act="units"][data-v="kg"]','[data-act="units"][data-v="lb"]','[data-act="setAppearance"][data-v="light"]','[data-act="setAppearance"][data-v="dark"]','[data-act="setAccent"][data-v="blue"]','[data-act="setAccent"][data-v="mint"]']){
  r=await tap(page,sel);noFlash(r,'Settings Customize '+sel);
 }
 r=await tap(page,'[data-act="setFs"][data-v="l"]');noFlash(r,'Settings text size');
 // Settings > Account
 await go(page,()=>{go('settings',{sec:'account'})});
 if(await page.$('[data-act="wifiOnly"]')){r=await tap(page,'[data-act="wifiOnly"]');noFlash(r,'Settings Account Wi-Fi only')}

 // Today day tabs, Edit day rest/colour
 await go(page,()=>{stack=[];route={v:'home',p:{}};afterNav()});
 r=await tap(page,'.daytab[data-act="selDay"][data-i="3"]');noFlash(r,'Today day tab');
 await page.evaluate(()=>{stack=[];route={v:'editor',p:{id:'p1'}};draft=clone(Store.plan('p1'));afterNav()});await sleep(450);
 await page.evaluate(()=>{go('day',{i:1})});await sleep(450);
 r=await tap(page,'[data-act="toggleRest"]');noFlash(r,'Edit day Rest day toggle');
 r=await tap(page,'[data-act="toggleRest"]');noFlash(r,'Edit day Rest day toggle back');
 r=await tap(page,'[data-act="setColor"]:not(.on)');noFlash(r,'Edit day colour');

 // Day strip keeps its horizontal scroll when the same screen redraws
 await go(page,()=>{stack=[];route={v:'home',p:{}};afterNav()});
 const strip=await page.evaluate(async()=>{
  const s=document.querySelector('.daytabs');if(!s)return null;
  s.scrollLeft=60;const before=s.scrollLeft;render();await new Promise(r=>setTimeout(r,50));
  const s2=document.querySelector('.daytabs');return {before,after:s2.scrollLeft,same:s===s2};
 });
 check(strip&&strip.before>0&&Math.abs(strip.after-strip.before)<=1,'Day strip keeps its horizontal scroll on a same-screen redraw '+JSON.stringify(strip));

 // Opening another screen still fades in
 await go(page,()=>{stack=[];route={v:'settings',p:{}};afterNav()});
 let a=await navFade(page,"go('settings',{sec:'workout'})");
 check(a.includes('fade'),'Opening a Settings section still fades in '+JSON.stringify(a));
 a=await navFade(page,"back()");
 check(a.includes('fade'),'Back to the Settings list still fades in '+JSON.stringify(a));
 a=await navFade(page,"tab('plans')");
 check(a.includes('fade'),'Switching tabs still fades in '+JSON.stringify(a));
 a=await navFade(page,"go('frPrivacy')");
 check(a.includes('fade'),'Opening Friends privacy still fades in '+JSON.stringify(a));

 check(errs.length===0,'no page errors '+errs.join(' | '));
 await browser.close();srv.close();
 console.log(failed?failed+' failed':'all passed');
 process.exit(failed?1:0);
}
main().catch(e=>{console.error(e);process.exit(1)});
