// v52: Progress photos. A small "Progress photos" row at the bottom of the Progress tab opens a dedicated page.
// Photos are compressed on the phone (max 1080 px, JPEG, which also drops EXIF) and cached in IndexedDB
// (simplelift_photos_v1 / photos) so they open fast and work offline. They sync to the signed-in user's own account
// through /api/photos (private to that account). They are never put in localStorage, shown to Friends or sent to AI.
'use strict';
const PH_DB='simplelift_photos_v1',PH_STORE='photos',PH_MAX=1080,PH_Q=0.82,PH_TARGET=150*1024,PH_POSES=['front','side','back'];
let phList=null,phErr=false,phFilter='all',phCount=0,phDraft=null,phCmp={pose:'all',before:null,after:null};
const phUrls=new Map();
let phDbP=null;
function phOpen(){
  if(phDbP)return phDbP;
  phDbP=new Promise((res,rej)=>{
    if(typeof indexedDB==='undefined'||!indexedDB){rej(new Error('no idb'));return}
    let r;try{r=indexedDB.open(PH_DB,1)}catch(e){rej(e);return}
    r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(PH_STORE))d.createObjectStore(PH_STORE,{keyPath:'id'})};
    r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{try{d.close()}catch(e){}phDbP=null};res(d)};
    r.onerror=()=>rej(r.error||new Error('idb'));
    r.onblocked=()=>rej(new Error('blocked'));
  });
  phDbP.catch(()=>{phDbP=null});
  return phDbP}
function phReq(mode,fn){return phOpen().then(d=>new Promise((res,rej)=>{
  const tx=d.transaction(PH_STORE,mode),st=tx.objectStore(PH_STORE);let out;
  const q=fn(st);if(q)q.onsuccess=()=>{out=q.result};
  tx.oncomplete=()=>res(out);tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||new Error('abort'))}))}
const phOwner=()=>{try{return typeof Sync!=='undefined'&&Sync.a&&Sync.a.token&&Sync.a.email?String(Sync.a.email).toLowerCase():''}catch(e){return ''}};
const phCanSync=()=>{try{return !!phOwner()&&typeof API_URL==='string'&&!!API_URL&&Sync.a.verified!==false}catch(e){return false}};
const phSort=(a,b)=>a.date<b.date?1:a.date>b.date?-1:(b.createdAt||0)-(a.createdAt||0); // newest first
async function phLoad(force){
  if(phList&&!force)return phList;
  const owner=phOwner();
  try{const all=await phReq('readonly',st=>st.getAll());phList=(all||[]).filter(p=>p&&p.id&&p.blob&&p.state!=='deleted'&&(p.owner||'')===owner).sort(phSort);phErr=false}
  catch(e){phList=phList||[];phErr=true}
  phCount=phList.length;return phList}
async function phPut(rec){await phReq('readwrite',st=>st.put(rec))}
// Delete: keep a small marker (no image) until the server confirms, so the deletion reaches the account and other devices.
async function phRemove(id){const all=await phReq('readonly',st=>st.getAll());const p=(all||[]).find(x=>x.id===id);
  if(p){ // keep a marker even if it was never uploaded: an upload may be in flight, and the server tombstone stops it coming back
    await phPut({id:p.id,owner:p.owner||'',state:'deleted',deletedAt:Date.now()})}
  phDropUrl(id)}
async function phApi(method,path,body){
  const tok=Sync.a.token;let r;
  try{r=await fetch(API_URL.replace(/\/+$/,'')+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),Authorization:'Bearer '+tok},body:body?JSON.stringify(body):undefined})}catch(e){return{ok:false,status:0}}
  return r}
async function phB64(blob){const b=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s)}
let phSyncing=null,phSyncNote='';
function phSync(){if(phSyncing)return phSyncing;phSyncing=phSyncOnce().catch(()=>{}).then(()=>{phSyncing=null});return phSyncing}
async function phSyncOnce(){
  if(!phCanSync())return;const owner=phOwner();
  let all;try{all=await phReq('readonly',st=>st.getAll())}catch(e){return}
  const mine=()=>(all||[]).filter(p=>p&&(p.owner||'')===owner);
  // 1. push deletions
  for(const p of mine().filter(x=>x.state==='deleted')){
    const r=await phApi('DELETE','/api/photos/'+encodeURIComponent(p.id));
    if(r.ok||r.status===404){await phReq('readwrite',st=>st.delete(p.id));all=all.filter(x=>x!==p)}}
  // 2. push new photos
  for(const p of mine().filter(x=>x.state==='pending'&&x.blob)){
    const r=await phApi('POST','/api/photos',{id:p.id,date:p.date,pose:p.pose||'',weight:p.weight,unit:p.unit||'',image:await phB64(p.blob)});
    if(r.ok){p.state='synced';p.uploaded=true;await phPut(p)}
    else if(r.status===410){await phReq('readwrite',st=>st.delete(p.id));all=all.filter(x=>x!==p);phDropUrl(p.id)}
    else if(r.status===409||r.status===413||r.status===415){phSyncNote=r.status===409?'limit':'bad'}}
  // 3. pull the account list
  const lr=await phApi('GET','/api/photos');if(!lr.ok)return;
  let j;try{j=await lr.json()}catch(e){return}
  const gone=new Set(j.deleted||[]),server=new Map((j.photos||[]).map(x=>[x.id,x]));
  const byId=new Map(mine().map(p=>[p.id,p]));
  for(const [id,l] of byId){
    if(l.state==='deleted')continue;
    if(gone.has(id)||(l.state==='synced'&&!server.has(id))){await phReq('readwrite',st=>st.delete(id));phDropUrl(id);byId.delete(id)}}
  for(const [id,s] of server){
    if(gone.has(id))continue;const l=byId.get(id);
    if(l&&(l.state==='deleted'||l.state==='pending'))continue;
    if(l&&l.blob){if(l.date!==s.date||(l.pose||'')!==(s.pose||'')||l.weight!==s.weight){Object.assign(l,{date:s.date,pose:s.pose||'',weight:s.weight==null?null:s.weight,unit:s.unit||''});await phPut(l)}continue}
    const ir=await phApi('GET','/api/photos/'+encodeURIComponent(id)+'/image');if(!ir.ok)continue;
    const blob=await ir.blob();
    await phPut({id,owner,date:s.date,pose:s.pose||'',weight:s.weight==null?null:s.weight,unit:s.unit||'',blob,createdAt:s.createdAt||Date.now(),state:'synced',uploaded:true})}
  const before=JSON.stringify((phList||[]).map(p=>[p.id,p.date,p.pose,p.weight]));
  await phLoad(true);
  const after=JSON.stringify((phList||[]).map(p=>[p.id,p.date,p.pose,p.weight]));
  if(before!==after&&!document.querySelector('.sheet-bg')&&(route.v==='photos'||route.v==='photoCompare'||route.v==='history'))render()} 
// Account deletion / "erase all data" (wipeLocalAppData also deletes simplelift* databases; this is explicit and closes the handle first).
async function phWipeAll(){
  phRevokeAll();phList=null;phCount=0;
  try{if(phDbP){const d=await phDbP;d.close()} }catch(e){}
  phDbP=null;
  try{if(typeof indexedDB!=='undefined'&&indexedDB)indexedDB.deleteDatabase(PH_DB)}catch(e){}}
function phUrl(p){let u=phUrls.get(p.id);if(!u){try{u=URL.createObjectURL(p.blob)}catch(e){u=''}phUrls.set(p.id,u)}return u}
function phDropUrl(id){const u=phUrls.get(id);if(u){try{URL.revokeObjectURL(u)}catch(e){}}phUrls.delete(id)}
function phRevokeAll(){for(const id of [...phUrls.keys()])phDropUrl(id)}
const phFind=id=>(phList||[]).find(p=>p.id===id);
const phFiltered=(pose)=>pose&&pose!=='all'?(phList||[]).filter(p=>p.pose===pose):(phList||[]).slice();
const phPoseName=p=>p==='front'?t('ph.front'):p==='side'?t('ph.side'):p==='back'?t('ph.back'):'';
function phDateObj(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||''));return m?new Date(+m[1],+m[2]-1,+m[3],12):null}
function phFmtDate(s,year){const d=phDateObj(s);if(!d)return String(s||'');try{return d.toLocaleDateString(I18N.locale(),year?{month:'short',day:'numeric',year:'numeric'}:{month:'short',day:'numeric'})}catch(e){return s}}
function phToday(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function phDaysBetween(a,b){const x=phDateObj(a),y=phDateObj(b);if(!x||!y)return 0;
  return Math.round(Math.abs(Date.UTC(y.getFullYear(),y.getMonth(),y.getDate())-Date.UTC(x.getFullYear(),x.getMonth(),x.getDate()))/864e5)}
function phElapsed(a,b){const d=phDaysBetween(a,b);if(d===0)return t('ph.sameDay');
  if(d<14)return t(d===1?'ph.day1':'ph.days',{n:num(d)});
  if(d<105){const w=Math.round(d/7);return t(w===1?'ph.week1':'ph.weeks',{n:num(w)})}
  const mo=Math.round(d/30.44);if(mo<24)return t(mo===1?'ph.month1':'ph.months',{n:num(mo)});
  const y=Math.round(d/365.25*10)/10;return t('ph.years',{n:num(y)})}
const phHasW=p=>p&&p.weight!=null&&p.weight!==''&&isFinite(+p.weight)&&+p.weight>0;
function phW(p){if(!phHasW(p))return null;const u=U();return Math.round(convW(+p.weight,p.unit||u,u)*10)/10} // body weight keeps one decimal
function phWeightTxt(p){const w=phW(p);return w==null?'':num(w)+' '+U()}
const phMeta=p=>[phWeightTxt(p),phPoseName(p.pose)].filter(Boolean).join(' · ');
const PH_CAM='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.2-2h6.2l1.2 2h2.2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.2"/></svg>';
const PH_IMG='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8 8"/></svg>';
const PH_LOCK='<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
const phPriv=()=>'<div class="ph-priv">'+PH_LOCK+'<span>'+esc(t('ph.private'))+'</span></div>';

/* ---------- entry row at the bottom of Progress ---------- */
function phEntryHTML(){
  const n=phCount;
  return '<button type="button" class="ph-entry" id="phEntry" data-act="phOpen"><span class="ph-entry-ico" aria-hidden="true">'+PH_CAM+'</span><span class="ph-entry-lab">'+esc(t('ph.title'))+'</span>'+
    (n>0?'<span class="ph-entry-n" aria-label="'+esc(t('ph.count',{n}))+'">'+esc(num(n))+'</span>':'')+'<span class="chev ph-entry-chev" aria-hidden="true">›</span></button>'}
// The row belongs to the main Progress overview only: a tracked exercise opened inside Progress (history with p.ex) hides it.
if(typeof VIEWS!=='undefined'&&VIEWS.history){const base=VIEWS.history;VIEWS.history=p=>{const html=base(p);const exDetail=!!(p&&p.ex&&p.kind!=='workouts');return exDetail?html:html+phEntryHTML()}}
async function phSyncEntry(){const before=phCount;await phLoad();phSync();const el=$('#phEntry');if(el&&route.v==='history'&&phCount!==before)el.outerHTML=phEntryHTML()}

/* ---------- photos page ---------- */
function phChips(act,cur,withAll){
  const list=withAll?['all',...PH_POSES]:PH_POSES;
  return '<div class="chips ph-chips" role="group">'+list.map(p=>{const on=cur===p;return '<button type="button" class="chip'+(on?' on':'')+'" data-act="'+act+'" data-v="'+p+'" aria-pressed="'+on+'">'+esc(p==='all'?t('ph.all'):phPoseName(p))+'</button>'}).join('')+'</div>'}
function phCard(p){
  const meta=phMeta(p);
  return '<button type="button" class="ph-card" data-act="phView" data-id="'+esc(p.id)+'" aria-label="'+esc([phFmtDate(p.date,true),meta].filter(Boolean).join(', '))+'">'+
    '<span class="ph-thumb"><img src="'+esc(phUrl(p))+'" alt="" loading="lazy" decoding="async">'+(p.pose?'<span class="ph-badge">'+esc(phPoseName(p.pose))+'</span>':'')+'</span>'+
    '<span class="ph-card-d">'+esc(phFmtDate(p.date))+'</span>'+(phWeightTxt(p)?'<span class="ph-card-m">'+esc(phWeightTxt(p))+'</span>':'')+'</button>'}
VIEWS.photos=()=>{
  if(!phList){phLoad().then(()=>{if(route.v==='photos')render()});return '<div class="ph-page"></div>'}
  const all=phList,shown=phFiltered(phFilter),canCmp=all.length>=2;
  let body;
  if(phErr)body='<div class="card empty ph-empty"><h3>'+esc(t('ph.unavailable'))+'</h3></div>';
  else if(!all.length)body='<div class="card empty ph-empty"><div class="empty-ico" aria-hidden="true">'+PH_CAM+'</div><h3>'+esc(t('ph.empty'))+'</h3><div class="mut">'+esc(t('ph.emptyHint'))+'</div></div>';
  else if(!shown.length)body='<div class="card mut ph-empty">'+esc(t('ph.noneForPose'))+'</div>';
  else body='<div class="ph-grid">'+shown.map(phCard).join('')+'</div>';
  return '<div class="ph-page"><div class="ph-top"><h2 class="ph-h">'+esc(t('ph.title'))+'</h2>'+phPriv()+'</div>'+
    '<div class="ph-acts"><button type="button" class="btn acc" data-act="phAdd"'+(phErr?' disabled':'')+'>+ '+esc(t('ph.add'))+'</button>'+
    '<button type="button" class="btn" data-act="phCompare" aria-disabled="'+!canCmp+'">'+esc(t('ph.compare'))+'</button></div>'+
    (all.length&&!canCmp?'<div class="mut ph-hint" id="phCmpHint">'+esc(t('ph.needTwo'))+'</div>':'')+
    (all.length?phChips('phFilter',phFilter,true):'')+body+'</div>'};

/* ---------- compare ---------- */
function phCmpList(){return phFiltered(phCmp.pose).slice().sort((a,b)=>phSort(b,a))} // oldest first
function phCmpDefaults(){const L=phCmpList();if(!L.length){phCmp.before=phCmp.after=null;return}
  if(!L.some(p=>p.id===phCmp.before))phCmp.before=L[0].id;
  if(!L.some(p=>p.id===phCmp.after))phCmp.after=L[L.length-1].id}
function phSelect(which,L,cur){
  return '<label class="ph-sel"><span class="ph-sel-k">'+esc(which==='before'?t('ph.before'):t('ph.after'))+'</span><select data-phsel="'+which+'" aria-label="'+esc(which==='before'?t('ph.before'):t('ph.after'))+'">'+
    L.map(p=>'<option value="'+esc(p.id)+'"'+(p.id===cur?' selected':'')+'>'+esc(phFmtDate(p.date,true)+(p.pose?' · '+phPoseName(p.pose):''))+'</option>').join('')+'</select></label>'}
function phFrame(p,which){
  if(!p)return '<div class="ph-frame ph-frame-empty"></div>';
  return '<div class="ph-frame"><div class="ph-frame-img"><img src="'+esc(phUrl(p))+'" alt="'+esc(phFmtDate(p.date,true))+'"><span class="ph-tag'+(which==='after'?' after':'')+'">'+esc(which==='before'?t('ph.before'):t('ph.after'))+'</span></div>'+
    '<div class="ph-frame-d">'+esc(phFmtDate(p.date))+'</div>'+(phMeta(p)?'<div class="ph-frame-m">'+esc(phMeta(p))+'</div>':'')+'</div>'}
VIEWS.photoCompare=()=>{
  if(!phList){phLoad().then(()=>{if(route.v==='photoCompare')render()});return '<div class="ph-page"></div>'}
  if(phList.length<2)return '<div class="ph-page"><div class="card mut">'+esc(t('ph.needTwo'))+'</div></div>';
  phCmpDefaults();const L=phCmpList(),b=phFind(phCmp.before),a=phFind(phCmp.after);
  let sum='';
  if(b&&a){
    const wb=phW(b),wa=phW(a);let wpart='';
    if(wb!=null&&wa!=null){const d=Math.round((wa-wb)*10)/10,u=esc(U());
      wpart='<div class="ph-sum-w"><div><span class="ph-sel-k">'+esc(t('ph.before'))+'</span><b>'+esc(num(wb))+' '+u+'</b></div><span class="ph-arrow" aria-hidden="true">→</span><div><span class="ph-sel-k">'+esc(t('ph.after'))+'</span><b>'+esc(num(wa))+' '+u+'</b></div>'+
        '<span class="ph-delta'+(d>0?' up':d<0?' down':'')+'">'+(d>0?'+':d<0?'−':'')+esc(num(Math.abs(d)))+' '+u+'</span></div>'}
    sum='<div class="card ph-sum" id="phSummary"><div class="between"><b class="ph-elapsed">'+esc(phElapsed(b.date,a.date))+'</b><span class="mut">'+esc(phFmtDate(b.date)+' – '+phFmtDate(a.date))+'</span></div>'+wpart+'</div>'}
  return '<div class="ph-page ph-cmp"><div class="ph-sels">'+phSelect('before',L,phCmp.before)+'<span class="ph-vs">'+esc(t('ph.vs'))+'</span>'+phSelect('after',L,phCmp.after)+'</div>'+
    phChips('phCmpPose',phCmp.pose,true)+
    (L.length?'<div class="ph-frames">'+phFrame(b,'before')+phFrame(a,'after')+'</div>'+sum:'<div class="card mut ph-empty">'+esc(t('ph.noneForPose'))+'</div>')+
    phPriv()+'</div>'};

/* ---------- viewer ---------- */
function phCloseViewer(){document.querySelectorAll('.ph-viewer').forEach(x=>x.remove())}
ACT.phView=b=>{const p=phFind(b.dataset.id);if(!p)return;phCloseViewer();
  const o=document.createElement('div');o.className='ph-viewer';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');o.setAttribute('aria-label',t('ph.photo'));
  o.innerHTML='<div class="ph-viewer-top"><button type="button" class="icon-btn ph-x" data-act="phCloseView" aria-label="'+esc(t('ph.close'))+'">✕</button></div>'+
    '<div class="ph-viewer-img"><img src="'+esc(phUrl(p))+'" alt="'+esc(phFmtDate(p.date,true))+'"></div>'+
    '<div class="ph-viewer-info"><b>'+esc(phFmtDate(p.date,true))+'</b>'+(phMeta(p)?'<span class="mut">'+esc(phMeta(p))+'</span>':'')+
    '<button type="button" class="btn bad full" data-act="phDelete" data-id="'+esc(p.id)+'">'+esc(t('ph.delete'))+'</button></div>';
  document.body.appendChild(o)};
ACT.phCloseView=()=>phCloseViewer();
ACT.phDelete=async b=>{const id=b.dataset.id;if(!phFind(id))return;
  if(!await ask(t('ph.deleteQ'),t('ph.deleteMsg'),t('ph.delete'),'bad'))return;
  try{await phRemove(id)}catch(e){toast(t('err.generic'));return}
  phList=phList.filter(p=>p.id!==id);phCount=phList.length;if(phCmp.before===id)phCmp.before=null;if(phCmp.after===id)phCmp.after=null;
  phCloseViewer();render();toast(t('ph.deleted'));phSync()};

/* ---------- navigation ---------- */
ACT.phOpen=()=>{go('photos');phLoad(true).then(()=>{if(route.v==='photos')render();return phSync()})};
ACT.phFilter=b=>{phFilter=b.dataset.v||'all';render()};
ACT.phCompare=()=>{if(!phList||phList.length<2){toast(t('ph.needTwo'));return}phCmp={pose:phFilter,before:null,after:null};go('photoCompare')};
ACT.phCmpPose=b=>{phCmp.pose=b.dataset.v||'all';phCmp.before=phCmp.after=null;render()};
document.addEventListener('change',e=>{const s=e.target&&e.target.closest&&e.target.closest('select[data-phsel]');if(!s)return;
  if(s.dataset.phsel==='before')phCmp.before=s.value;else phCmp.after=s.value;render()});
TITLES.photos='ph.title';TITLES.photoCompare='ph.compare';ROOT.photos='history';ROOT.photoCompare='history';

/* ---------- add photo sheet ---------- */
async function phCompress(file){
  let src=null,w=0,h=0,bmp=null;
  if(typeof createImageBitmap==='function'){try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){try{bmp=await createImageBitmap(file)}catch(e2){bmp=null}}}
  if(bmp){src=bmp;w=bmp.width;h=bmp.height}
  else{const u=URL.createObjectURL(file);try{src=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error('bad image'));im.src=u});w=src.naturalWidth;h=src.naturalHeight}finally{URL.revokeObjectURL(u)}}
  if(!w||!h)throw new Error('bad image');
  const k=Math.min(1,PH_MAX/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const ctx=c.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,c.width,c.height); // transparent PNG -> black, not white noise
  ctx.drawImage(src,0,0,c.width,c.height);if(bmp&&bmp.close)bmp.close();
  const enc=q=>new Promise(res=>c.toBlob(res,'image/jpeg',q));
  let blob=await enc(PH_Q);
  for(const q of [0.74,0.66,0.58,0.5]){if(!blob||blob.size<=PH_TARGET)break;blob=await enc(q)} // aim for ~100-150 KB
  c.width=c.height=0;
  if(!blob)throw new Error('encode');
  if(blob.size>340*1024)throw new Error('too big');
  return blob}
function phDraftDrop(){if(phDraft&&phDraft.url){try{URL.revokeObjectURL(phDraft.url)}catch(e){}}if(phDraft)phDraft.url=null}
function phAddHTML(){const d=phDraft;
  return '<div class="ph-add">'+
    '<div class="ph-prev'+(d.blob?' has':'')+'">'+(d.blob?'<img src="'+esc(d.url)+'" alt="'+esc(t('ph.preview'))+'"><span class="ph-prev-tag">'+PH_CAM+' '+esc(t('ph.preview'))+'</span>':'<span class="ph-prev-empty" aria-hidden="true">'+PH_IMG+'</span>')+'</div>'+
    '<div class="ph-src"><button type="button" class="btn" data-act="phTake">'+PH_CAM+' '+esc(t('ph.take'))+'</button><button type="button" class="btn" data-act="phPick">'+PH_IMG+' '+esc(t('ph.gallery'))+'</button></div>'+
    '<input type="file" id="phCamFile" accept="image/*" capture="environment" hidden><input type="file" id="phGalFile" accept="image/*" hidden>'+
    '<div class="between ph-lab"><span>'+esc(t('ph.pose'))+'</span><span class="mut">'+esc(t('optional'))+'</span></div>'+
    '<div class="chips ph-chips ph-pose">'+PH_POSES.map(p=>'<button type="button" class="chip'+(d.pose===p?' on':'')+'" data-act="phPose" data-v="'+p+'" aria-pressed="'+(d.pose===p)+'">'+esc(phPoseName(p))+'</button>').join('')+'</div>'+
    '<div class="ph-fields"><div class="ph-field"><label for="phDate">'+esc(t('ph.date'))+'</label><input type="date" id="phDate" value="'+esc(d.date)+'" max="9999-12-31"></div>'+
    '<div class="ph-field"><label for="phWeight">'+esc(t('ph.weight'))+' ('+esc(U())+')</label><input type="text" inputmode="decimal" id="phWeight" autocomplete="off" placeholder="'+esc(t('optional'))+'" value="'+esc(d.weight)+'"></div></div>'+
    '<div class="ph-priv">'+PH_LOCK+'<span>'+esc(t('ph.storedNote'))+'</span></div>'+
    (d.err?'<div class="ph-add-err" role="alert">'+esc(d.err)+'</div>':'')+'</div>'}
function phAddRefresh(){const box=document.querySelector('.sheet.ph-sheet .ph-add');if(!box||!phDraft)return;const w=document.createElement('div');w.innerHTML=phAddHTML();box.replaceWith(w.firstElementChild)}
ACT.phAdd=async()=>{
  phDraftDrop();phDraft={blob:null,url:null,pose:'',date:phToday(),weight:'',err:''};
  const p=sheet({title:t('ph.addTitle'),html:phAddHTML(),actions:[{v:'save',label:t('ph.save'),cls:'acc',run:async()=>{
      const d=phDraft;if(!d)return true;
      const dt=document.querySelector('#phDate'),wt=document.querySelector('#phWeight');if(dt)d.date=dt.value;if(wt)d.weight=wt.value;
      if(!d.blob)return t('ph.pickFirst');
      if(!phDateObj(d.date))return t('ph.badDate');
      let weight=null;const raw=String(d.weight||'').trim().replace(',','.');
      if(raw){weight=+raw;if(!isFinite(weight)||weight<=0||weight>2000)return t('ph.badWeight');weight=Math.round(weight*10)/10}
      const rec={id:(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)),date:d.date,pose:PH_POSES.includes(d.pose)?d.pose:'',weight,unit:weight!=null?U():'',blob:d.blob,createdAt:Date.now(),owner:phOwner(),state:'pending',uploaded:false};
      try{await phPut(rec)}catch(e){return t('ph.unavailable')}
      await phLoad(true);return true}},{v:null,label:t('cancel')}]});
  const sh=document.querySelector('.sheet-bg .sheet');if(sh)sh.classList.add('ph-sheet');
  const v=await p;const saved=v==='save';phDraftDrop();phDraft=null;
  if(saved){toast(t('ph.saved'));if(route.v==='photos')render();phSync()}};
ACT.phTake=()=>{const i=$('#phCamFile');if(i){i.value='';i.click()}};
ACT.phPick=()=>{const i=$('#phGalFile');if(i){i.value='';i.click()}};
ACT.phPose=b=>{if(!phDraft)return;const v=b.dataset.v;phDraft.pose=phDraft.pose===v?'':v; // tap again to leave untagged
  b.closest('.ph-pose').querySelectorAll('.chip').forEach(c=>{const on=c.dataset.v===phDraft.pose;c.classList.toggle('on',on);c.setAttribute('aria-pressed',on)})};
document.addEventListener('change',async e=>{const i=e.target;if(!i||(i.id!=='phCamFile'&&i.id!=='phGalFile')||!phDraft)return;
  const f=i.files&&i.files[0];if(!f)return;const d=phDraft;
  const dt=$('#phDate'),wt=$('#phWeight');if(dt)d.date=dt.value;if(wt)d.weight=wt.value;
  try{const blob=await phCompress(f);if(phDraft!==d)return;phDraftDrop();d.blob=blob;d.url=URL.createObjectURL(blob);d.err=''}
  catch(err){if(phDraft!==d)return;d.err=t('ph.badImage')}
  phAddRefresh()});
document.addEventListener('input',e=>{const i=e.target;if(!phDraft||!i)return;if(i.id==='phDate')phDraft.date=i.value;if(i.id==='phWeight')phDraft.weight=i.value});
