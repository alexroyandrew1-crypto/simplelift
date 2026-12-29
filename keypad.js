// My Bench Pad weight keypad (v49). Opens from a set's weight box on the workout screen instead of the phone keyboard.
// Two modes, one footprint: "123" (number pad, the default) and "Plates" (barbell sleeve + plate buttons).
// Every tap writes the weight into the real <input> and fires its normal 'input' event, so saving, copy-down and
// live sync work exactly as when typing. The chosen bar is remembered per exercise (localStorage simplelift_bars).
const Keypad=(()=>{
  const PLATES={lb:[45,35,25,10,5,2.5],kg:[25,20,15,10,5,2.5]};
  const COLOR={lb:{45:'#3b82f6',35:'#facc15',25:'#22c55e',10:'#e5e7eb',5:'#ef4444',2.5:'#9ca3af'},
               kg:{25:'#ef4444',20:'#3b82f6',15:'#facc15',10:'#22c55e',5:'#e5e7eb',2.5:'#9ca3af'}};
  const DARK_INK={'#facc15':1,'#e5e7eb':1,'#9ca3af':1}; // light plates get dark numbers
  const BARS={lb:[45,35,25,15,0],kg:[20,15,10,0]};
  const WSEL='input[data-bind^="set."][data-bind$=".w"]';
  const SIZE=[[30,62],[28,56],[24,48],[18,38],[15,30],[12,24]]; // [width,height] by plate rank
  const r2=n=>Math.round(n*100)/100;
  const unit=()=>(typeof U==='function'?U():'lb')==='kg'?'kg':'lb';
  const tt=(k,v)=>typeof t==='function'?t(k,v):k;
  const esc2=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  // Pure helpers (also used by the tests).
  function decompose(total,bar,mult,list){
    total=+total||0;
    if(total<bar)return{plates:[],extra:r2(total-bar)};
    let side=r2((total-bar)/mult);const plates=[];
    for(const p of list)while(side>=p-1e-9){plates.push(p);side=r2(side-p)}
    return{plates,extra:r2(side*mult)}}
  const total=(bar,mult,plates,extra)=>r2(bar+extra+mult*plates.reduce((a,b)=>a+b,0));
  const defaultBar=u=>BARS[u][0];
  function loadBars(){try{return JSON.parse(localStorage.getItem('simplelift_bars'))||{}}catch(e){return{}}}
  const barKey=(name,u)=>u+'|'+String(name||'').trim().toLowerCase();
  function getBar(name,u){const v=loadBars()[barKey(name,u)];return BARS[u].includes(v)?v:defaultBar(u)}
  function setBar(name,u,v){const o=loadBars();o[barKey(name,u)]=v;try{localStorage.setItem('simplelift_bars',JSON.stringify(o))}catch(e){}}
  const nextBar=(bar,u)=>{const l=BARS[u],i=l.indexOf(bar);return l[(i+1)%l.length]};

  let root=null,s=null,sync=false,obs=null;
  const isOpen=()=>!!s;

  function build(){
    const u=unit(),list=PLATES[u];
    const key=(v,cls='')=>`<button type="button" class="kp-key${cls}" data-kp="d" data-v="${v}">${v}</button>`;
    root.innerHTML=`<div class="kp-bar">
      <div class="kp-seg" role="group"><button type="button" data-kp="mode" data-m="123" class="on" aria-pressed="true">123</button><button type="button" data-kp="mode" data-m="plates" aria-pressed="false">${esc2(tt('kp.plates'))}</button></div>
      <span class="kp-read k123"><b id="kpRead"></b> <small>${u}</small></span>
      <span class="kp-sp"></span>
      <button type="button" class="kp-pill on kpl" data-kp="bar"></button>
      <button type="button" class="kp-pill on kpl" data-kp="mult"></button>
    </div>
    <div class="kp-body">
      <div class="kp-p123">${[1,2,3,4,5,6,7,8,9].map(v=>key(v)).join('')}${key('.')}${key(0)}<button type="button" class="kp-key fn" data-kp="back" aria-label="${esc2(tt('kp.back'))}">⌫</button>
        <div class="kp-foot"><button type="button" class="kp-clear" data-kp="clear">${esc2(tt('kp.clear'))}</button><button type="button" class="kp-go" data-kp="done">${esc2(tt('done'))} ✓</button></div></div>
      <div class="kp-ppl">
        <div class="kp-viz"><div class="kp-bb"><div class="kp-shaft"></div><div class="kp-collar"></div><div class="kp-sleeve" id="kpSleeve"></div></div>
          <div class="kp-tot">${esc2(tt('kp.remove'))}<b id="kpTot"></b></div></div>
        <div class="kp-plates">${list.map((p,i)=>`<button type="button" class="kp-plate" data-kp="add" data-p="${p}" style="--pc:${COLOR[u][p]}"><i></i><b><span class="kp-plus">+</span>${p}</b><small class="kp-sub"></small></button>`).join('')}</div>
        <div class="kp-foot"><button type="button" class="kp-clear" data-kp="clear">${esc2(tt('kp.clear'))}</button><button type="button" class="kp-go" data-kp="done">${esc2(tt('done'))} ✓</button></div>
      </div></div>`;
    root.dataset.mode='123'}

  function ensureRoot(){
    if(root)return;
    root=document.createElement('div');root.id='slkp';root.hidden=true;root.setAttribute('role','dialog');
    root.addEventListener('mousedown',e=>e.preventDefault()); // keep focus on the weight box
    root.addEventListener('click',e=>{e._kp=1;const b=e.target.closest('[data-kp]');if(b&&s)act(b)});
    root.addEventListener('pointerdown',e=>{e._kp=1});
    document.body.appendChild(root)}

  const readBuf=()=>{const v=s.el.value;return v==null?'':String(v)};
  function derive(){ // plates model from the current number
    const d=decompose(parseFloat(s.buf)||0,s.bar,s.mult,PLATES[s.u]);s.plates=d.plates;s.extra=d.extra}
  function write(str){ // into the real input, through its normal handler
    sync=true;try{s.el.value=str;s.el.dispatchEvent(new Event('input',{bubbles:true}))}finally{sync=false}}
  function commit123(){const n=parseFloat(s.buf);write(isNaN(n)?'':String(n));derive();paint()}
  function commitPl(){const v=total(s.bar,s.mult,s.plates,s.extra);s.buf=String(v);write(String(v));paint()}

  function paint(){
    if(!s)return;
    const mode=s.mode;root.dataset.mode=mode;
    root.querySelectorAll('[data-kp="mode"]').forEach(b=>{const on=b.dataset.m===mode;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
    root.querySelector('#kpRead').textContent=s.buf===''?'—':s.buf;
    const bar=root.querySelector('[data-kp="bar"]'),mu=root.querySelector('[data-kp="mult"]');
    bar.innerHTML=`${esc2(tt('kp.bar'))}: <b>${s.bar}</b>`;bar.setAttribute('aria-label',`${tt('kp.bar')} ${s.bar} ${s.u}`);
    mu.textContent=s.mult===2?'×2':'×1';mu.classList.toggle('on',s.mult===2);
    root.querySelectorAll('.kp-sub').forEach(x=>x.textContent=tt(s.mult===2?'kp.perSide':'kp.single'));
    if(mode==='plates'){
      const list=PLATES[s.u],need=s.plates.reduce((a,p)=>a+SIZE[list.indexOf(p)][0]+4,0),sc=need>125?Math.max(.4,125/need):1;
      root.querySelector('#kpSleeve').innerHTML=s.plates.map((p,i)=>{const k=list.indexOf(p),c=COLOR[s.u][p],[w,h]=SIZE[k];
        return `<button type="button" class="kp-pl${DARK_INK[c]?' dk':''}" data-kp="rm" data-i="${i}" style="--c:${c};width:${Math.round(w*sc)}px;height:${Math.round(h*.7*(sc<1?.9:1))}px" aria-label="${esc2(tt('kp.remove'))} ${p}">${w*sc>=17?p:''}</button>`}).join('')
        +(s.extra>0?`<span class="kp-ex">+${s.extra}</span>`:'');
      root.querySelector('#kpTot').textContent=`${total(s.bar,s.mult,s.plates,s.extra)} ${s.u}`}}

  function act(b){
    if(!s.el.isConnected&&!rebind())return;
    const k=b.dataset.kp;
    if(k==='d'){const v=b.dataset.v;
      if(s.fresh){s.buf='';s.fresh=false}
      if(v==='.'){if(s.buf.includes('.'))return;s.buf=s.buf===''?'0.':s.buf+'.'}
      else{if(s.buf.replace('.','').length>=7)return;s.buf=s.buf==='0'?v:s.buf+v}
      commit123()}
    else if(k==='back'){s.fresh=false;s.buf=s.buf.slice(0,-1);commit123()}
    else if(k==='clear'){
      if(s.mode==='123'){s.fresh=false;s.buf='';commit123()}
      else{if(s.plates.length||s.extra>0){s.plates=[];s.extra=0}else if(s.bar>0)s.extra=-s.bar;commitPl()}}
    else if(k==='mode'){const m=b.dataset.m;if(m===s.mode)return;s.mode=m;
      if(m==='plates'){derive();paint()}else{s.fresh=true;paint()}}
    else if(k==='add'){const p=+b.dataset.p;if(s.extra<0)s.extra=0;s.plates.push(p);const l=PLATES[s.u];s.plates.sort((a,c)=>l.indexOf(a)-l.indexOf(c));commitPl()}
    else if(k==='rm'){s.plates.splice(+b.dataset.i,1);commitPl()}
    else if(k==='bar'){s.bar=nextBar(s.bar,s.u);setBar(s.name,s.u,s.bar);if(s.extra<0)s.extra=0;commitPl()}
    else if(k==='mult'){s.mult=s.mult===2?1:2;derive();paint()}
    else if(k==='done')close()}

  function find(bind){return document.querySelector(`input[data-bind="${bind}"]`)}
  function rebind(){const n=s&&find(s.bind);if(!n){close();return false}s.el=n;return true}
  function exName(el){try{const j=+el.dataset.bind.split('.')[1];return db().active.exercises[j].name}catch(e){return''}}

  function open(el){
    if(s&&s.el===el)return;
    if(s)finish(); else {ensureRoot();build()}
    const u=unit(),name=exName(el);
    s={at:Date.now(),el,bind:el.dataset.bind,u,name,mode:'123',buf:'',fresh:true,bar:getBar(name,u),mult:2,plates:[],extra:0};
    s.buf=readBuf();derive();
    root.hidden=false;root.dataset.mode='123';
    document.body.classList.add('kp-open');paint();
    size();scrollTo2(el);
    if(!obs&&typeof MutationObserver!=='undefined'){const v=document.getElementById('view');if(v){obs=new MutationObserver(()=>{if(s&&!s.el.isConnected)rebind()});obs.observe(v,{childList:true})}}}
  function size(){document.documentElement.style.setProperty('--kph',root.offsetHeight+'px')}
  function scrollTo2(el){
    setTimeout(()=>{if(!s||s.el!==el)return;const row=el.closest('.set')||el,rc=row.getBoundingClientRect(),
      top=(document.querySelector('header')?.offsetHeight||56)+8,bottom=innerHeight-root.offsetHeight-10;
      let d=0;if(rc.bottom>bottom)d=rc.bottom-bottom+rc.height*.6;else if(rc.top<top)d=rc.top-top;
      if(d)window.scrollBy({top:d,behavior:'smooth'})},90)} // after the opening tap's own click, so the page doesn't move under the finger
  function finish(){ // push the last value through and save, without hiding
    if(!s)return;if(typeof flushNow==='function')flushNow()}
  function close(){
    if(!s)return;const el=s.el;finish();s=null;
    if(root)root.hidden=true;document.body.classList.remove('kp-open');document.documentElement.style.removeProperty('--kph');
    try{if(document.activeElement===el)el.blur()}catch(e){}}

  // Opening / closing from the page.
  const isW=el=>el&&el.matches&&el.matches(WSEL);
  document.addEventListener('focusin',e=>{if(isW(e.target))open(e.target);else if(s&&!(root&&root.contains(e.target))&&e.target.matches&&e.target.matches('input,textarea,select'))close()});
  document.addEventListener('click',e=>{
    if(e._kp)return;const el=e.target;
    if(isW(el)){open(el);return}
    if(!s)return;
    if(el.closest&&el.closest('[data-act="stp"]')){setTimeout(()=>{if(s&&s.el.isConnected){s.buf=readBuf();s.fresh=true;derive();paint()}},0);return}
    if(root.contains(el)||Date.now()-s.at<200)return; // 200 ms: the tap that opened it also ends in a click
    close()});
  // Physical keyboard (desktop / Bluetooth): the browser edits the box, we just follow it.
  document.addEventListener('input',e=>{if(sync||!s||e.target!==s.el)return;s.buf=readBuf();s.fresh=false;derive();paint()});
  document.addEventListener('keydown',e=>{if(s&&(e.key==='Escape'||e.key==='Enter')&&e.target===s.el)close()});

  // v50: inputmode="none" alone is ignored by some Android keyboards (Samsung), so the system keypad opened on top of ours.
  // A readonly box never opens any keyboard: on touch screens (and in the Android wrapper) the weight box is rendered readonly;
  // our keypad still writes its value and fires the normal 'input' event. Desktop keeps typing.
  const touch=()=>{try{return(typeof isNativeApp==='function'&&isNativeApp())||(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches)}catch(e){return false}};
  const roAttr=()=>touch()?' readonly':'';
  return{open,close,isOpen,roAttr,decompose,total,getBar,setBar,nextBar,PLATES,BARS}
})();
