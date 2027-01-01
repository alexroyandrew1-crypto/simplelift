/* Saved AI conversations. The server keeps them per account; this file holds only what is on screen. */
let aihList={owner:'',chats:[],next:null,loading:false,error:false,seq:0};
let aihCoach=null;
let aihDeleting=false;
let aihGeneration=0;

const aihSession=()=>{const a=typeof Sync!=='undefined'&&Sync.a;return a&&a.token?a.token:''};
const aihAvailable=()=>typeof API_URL==='string'&&!!API_URL&&!!aihSession();
const aihCurrent=kind=>kind==='plan'?pcState():pgAiState();
const aihGet=kind=>kind==='plan'?planChat:pgAi;
function aihSet(kind,c){if(kind==='plan')planChat=c;else pgAi=c}
function aihRender(kind){
 if(kind==='plan'){if(route.v==='planChat'||route.v==='planChatPreview')pcRender();}
 else if(route.v==='progressAi')pgAiRender();
}
function aihFresh(kind,old){
 const c=kind==='plan'?pcFresh():pgAiFresh();
 if(old){if(old.ctl)old.ctl.abort();c.quota=old.quota;c.historyEpoch=old.historyEpoch}
 c.aihLoaded=true;
 return c;
}
function aihId(){
 try{if(window.crypto&&crypto.randomUUID)return crypto.randomUUID()}catch(e){}
 return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
}
async function aihApi(method,path,body){
 const tok=aihSession();
 if(!tok||typeof API_URL!=='string'||!API_URL){const e=new Error('signin');e.status=401;throw e}
 const headers={Authorization:'Bearer '+tok};
 if(body!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(API_URL.replace(/\/+$/,'')+path,{method,headers,body:body!==undefined?JSON.stringify(body):undefined,cache:'no-store'});
 const j=await r.json().catch(()=>null);
 if(tok!==aihSession()){const e=new Error('account changed');e.stale=true;throw e}
 if(!r.ok){const e=new Error((j&&(j.message||j.error))||'request failed');e.status=r.status;e.code=j&&j.error;throw e}
 return j;
}
function aihKindName(kind){return t(kind==='progress'?'pgai.title':kind==='coach'?'aih.coach':'pc.title')}
function aihDate(ms){
 try{return new Date(ms).toLocaleString(I18N.locale(),{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
 catch(e){return new Date(ms).toLocaleDateString()}
}
function aihMessage(m){
 if(!m||(m.role!=='user'&&m.role!=='assistant')||typeof m.content!=='string')return null;
 const out={role:m.role,content:m.content};
 if(m.id)out.id=m.id;
 if(m.type==='plan'||m.type==='adjust')out.type=m.type;
 return out;
}
function aihContent(m){
 const label=m&&m.type==='plan'?t('aih.built'):m&&m.type==='adjust'?t('aih.adjusted'):'';
 return (label?label+'\n':'')+String(m&&m.content||'');
}

function aihEnsure(kind){
 const c=aihCurrent(kind);
 if(c.aihLoaded||c.aihLoading||!aihAvailable())return;
 if(typeof navigator!=='undefined'&&navigator.onLine===false)return;
 queueMicrotask(()=>{if(aihGet(kind)===c&&!c.aihLoaded&&!c.aihLoading)aihRestore(kind)});
}
// Reopening an existing screen checks that another device has not deleted or updated the saved chat.
function aihReopen(kind){
 const c=aihCurrent(kind);
 if(c.aihRetry){c.aihLoaded=false;c.aihRetry=false;c.aihError=false;return}
 if(!c.chatId||c.busy||c.aihChecking||!aihAvailable())return;
 if(typeof navigator!=='undefined'&&navigator.onLine===false)return;
 const tok=aihSession(),gen=aihGeneration,id=c.chatId,count=c.messages.length;
 c.aihChecking=true;
 aihApi('GET','/ai/chats/'+encodeURIComponent(id)).then(d=>{
   if(aihGet(kind)!==c||tok!==aihSession()||gen!==aihGeneration||c.busy||c.chatId!==id||!d||!d.chat)return;
  
   // Pick up messages added on another device; otherwise keep local previews and undo state.
   const incoming=(d.messages||[]).map(aihMessage).filter(Boolean);
   const lastServer=incoming[incoming.length-1],lastLocal=c.messages[c.messages.length-1];
   const newer=lastServer&&lastLocal&&(lastServer.role!==lastLocal.role||lastServer.content!==lastLocal.content);
   const changed=Number.isInteger(d.epoch)&&Number.isInteger(c.historyEpoch)&&d.epoch!==c.historyEpoch;
   if(changed&&kind==='plan')c.known=d.chat.known||{};
   if(newer&&!c.aihUnsaved&&c.messages.length===count&&!c.undoPlan){
     const restored=aihFromData(d);restored.quota=c.quota;restored.text=c.text;aihSet(kind,restored);aihRender(kind);
   }else if(Number.isInteger(d.epoch))c.historyEpoch=d.epoch;
 }).catch(e=>{
   if(e.status===404&&aihGet(kind)===c&&tok===aihSession()&&gen===aihGeneration&&!c.busy){
     aihSet(kind,aihFresh(kind,c));
     const n=aihGet(kind);n.historyEpoch=undefined;
     aihRender(kind);
   }
 }).finally(()=>{c.aihChecking=false});
}

async function aihRestore(kind){
 const c=aihCurrent(kind);
 if(c.aihLoading)return c.aihLoading;
 if(c.aihLoaded||!aihAvailable())return;
 const tok=aihSession(),owner=pcOwner(),gen=aihGeneration;
 const valid=()=>aihGet(kind)===c&&c.owner===owner&&pcOwner()===owner&&tok===aihSession()&&gen===aihGeneration;
 c.aihLoading=(async()=>{
  try{
   const l=await aihApi('GET','/ai/chats?kind='+kind+'&limit=1');
   if(!valid())return;
   if(!l||!Array.isArray(l.chats)){c.aihLoaded=true;return}
   c.historyEpoch=Number.isInteger(l.epoch)?l.epoch:undefined;
   c.aihError=false;
   if(l.chats.length&&!c.messages.length&&!c.busy){
    const d=await aihApi('GET','/ai/chats/'+encodeURIComponent(l.chats[0].id));
    if(!valid())return;
    if(d&&d.chat&&!c.messages.length&&!c.busy){
     const restored=aihFromData(d);
     restored.quota=c.quota;restored.quotaSeq=c.quotaSeq;
     const input=document.getElementById(kind==='plan'?'pcInput':'pgAiInput');
     restored.text=input&&(route.v===(kind==='plan'?'planChat':'progressAi'))?input.value:c.text;
     restored.selected=c.selected&&c.selected.length?[]:restored.selected||[];
     aihSet(kind,restored);
    }
   }
   c.aihLoaded=true;
  }catch(e){
   if(valid()){
    // Old servers have no history endpoint. Network failures can be retried the next time the screen opens.
    if(e.status===404||e.status===403)c.aihLoaded=true;
    else{c.aihLoaded=true;c.aihRetry=true;c.aihError=true}
   }
  }finally{
   c.aihLoading=null;
  }
 })();
 await c.aihLoading;
 if(tok===aihSession()&&pcOwner()===owner)aihRender(kind);
}

function aihFromData(d){
 const ch=d.chat,st=ch.state||{},plan=ch.kind==='plan';
 const c=plan?pcFresh():pgAiFresh();
 c.aihLoaded=true;c.chatId=ch.id;c.historyEpoch=Number.isInteger(d.epoch)?d.epoch:undefined;
 c.messages=(d.messages||[]).map(aihMessage).filter(Boolean);
 c.aihMore=!!d.hasMore;
 c.options=Array.isArray(st.options)?st.options.filter(x=>typeof x==='string'&&x.trim()).slice(0,plan?6:4):[];
 c.multiSelect=st.multiSelect===true&&c.options.length>0;
 let p=null;
 if(st.plan){try{p=pcDedupe(aiToPlan(JSON.parse(JSON.stringify(st.plan))))}catch(e){p=null}}
 if(p&&!(p.days||[]).some(x=>!x.rest&&x.exercises&&x.exercises.length))p=null;
 c.suggestionId=st.suggestionId||null;
 if(plan){
  c.known=ch.known&&typeof ch.known==='object'?ch.known:{};
  c.ready=st.ready===true;
  if(p){p.schedule=p.days.length===7?'week':'rotate';p.next=Math.max(0,p.days.findIndex(x=>!x.rest));
   c.plan=p;c.planCurrent=!!st.planCurrent;c.day=p.next;}
 }else{
  c.canAdjust=st.canAdjust===true;
  if(p&&st.planCurrent&&st.suggestionStatus==='given'&&Store.activePlan()){
   const ap=Store.activePlan();
   const lines=typeof PB!=='undefined'&&PB.diffLines?PB.diffLines(clone(ap.days),p.days):[];
   c.preview={plan:p,lines,note:p.notes||''};
  }
  if(p&&st.planCurrent&&st.suggestionStatus==='applied')c.applied=true;
 }
 return c;
}

// Wait for the initial restore before sending, so a new message continues the saved conversation.
function aihWait(kind){
 const c=aihCurrent(kind);
 if(!c.aihLoading&&!c.aihLoaded&&aihAvailable()&&!(typeof navigator!=='undefined'&&navigator.onLine===false)){
   aihRestore(kind);
 }
 const cur=aihCurrent(kind);
 return !!(cur.aihLoading);
}

function aihRequest(c,body,newUser){
 const out=Object.assign({},body,{history:true,newUser:!!newUser,turnId:aihId()});
 if(c.chatId){
   out.chatId=c.chatId;
   if(!c.aihUnsaved)out.messages=body.messages.slice(-8).map(m=>({role:m.role,content:m.content}));
 } 
 if(Number.isInteger(c.historyEpoch))out.historyEpoch=c.historyEpoch;
 if(c.aihUnsaved&&!c.chatId)out.unsaved=true;
 c.aihTurn=out.turnId;
 // Keep the last unsaved suggestion state from being lost.
 return out;
}

// Record the server's saved chat. Returns false when the chat was deleted while the request was running.
function aihSaved(kind,c,r,newText){
 const j=r&&r.j;
 if(r&&!r.ok&&j&&(j.error==='history_changed')){
   aihResetChanged(kind,c,newText);return false;
 }
 if(!r||!r.ok||!j)return true;
 if(j.historyChanged){aihResetChanged(kind,c,newText);return false}
 if(typeof j.chatId==='string'&&j.chatId){
   c.chatId=j.chatId;c.aihLoaded=true;c.aihUnsaved=false;c.aihError=false;
   if(Number.isInteger(j.historyEpoch))c.historyEpoch=j.historyEpoch;
   if(j.suggestionId)c.suggestionId=j.suggestionId;
 }else if(j.saved===false){
   c.aihUnsaved=true;
   if(typeof toast==='function')toast(t('aih.saveFail'),'err');
 }
 return true;
}
function aihResetChanged(kind,c,text){
 const f=aihFresh(kind,c);
 f.historyEpoch=undefined;
 f.text=typeof text==='string'?text.slice(0,1500):'';
 f.error=t('aih.changed');
 aihSet(kind,f);
 aihRender(kind);
 // Get the current revision for the next new conversation without restoring another chat.
 const tok=aihSession(),owner=pcOwner();
 aihApi('GET','/ai/chats?limit=1').then(l=>{
   if(aihGet(kind)===f&&tok===aihSession()&&owner===pcOwner()&&l&&Number.isInteger(l.epoch))f.historyEpoch=l.epoch;
 }).catch(()=>{});
}
function aihPlanSaved(kind,c,r,action){
 if(!r||!r.j||!r.j.chatId||!r.j.plan)return;
 const p=r.j.plan;
 const content=[String(p.name||'').slice(0,100),String(p.notes||'').slice(0,500)].filter(Boolean).join('\n')||'Plan';
 c.messages.push({role:'assistant',content,type:action==='build'?'plan':'adjust'});
}
function aihFeedback(c,status){
 if(!c||!c.chatId||!c.suggestionId||!aihAvailable())return;
 const path='/ai/chats/'+encodeURIComponent(c.chatId)+'/feedback';
 aihApi('POST',path,{suggestionId:c.suggestionId,status}).catch(()=>{});
}

function aihTools(kind,c){
 if(!aihAvailable())return '';
 return '<button type="button" class="linkbtn pc-subtle" data-act="aihOpenList" data-kind="'+kind+'"'+(c.busy?' disabled':'')+'>'+esc(t('aih.history'))+'</button>';
}
function aihNotice(kind,c){
 if(c.aihMore)return '<button type="button" class="btn sm aih-more" data-act="aihOlder" data-kind="'+kind+'">'+esc(t('aih.older'))+'</button>';
 if(c.aihError)return '<div class="pc-error warn-txt" role="status">'+esc(t('aih.loadFail'))+' <button type="button" class="linkbtn" data-act="aihRetry" data-kind="'+kind+'">'+esc(t('aih.retry'))+'</button></div>';
 return '';
}

async function aihLoadList(more){
 if(!aihAvailable())return;
 const owner=aihSession(),seq=++aihList.seq;
 if(aihList.owner!==owner)aihList={owner,chats:[],next:null,loading:false,error:false,seq};
 const prev=more?aihList.chats:[];
 const cursor=more?aihList.next:null;
 if(more&&!cursor)return;
 aihList.loading=true;aihList.error=false;
 try{
   const j=await aihApi('GET','/ai/chats?limit=30'+(cursor?'&cursor='+encodeURIComponent(cursor):''));
   if(seq!==aihList.seq||owner!==aihSession())return;
   if(!j||!Array.isArray(j.chats))throw new Error('bad response');
   aihList.chats=prev.concat(j.chats);aihList.next=j.next||null;
 }catch(e){
   if(seq!==aihList.seq||owner!==aihSession())return;
   aihList.error=true;
 }finally{
   if(seq===aihList.seq&&owner===aihSession()){aihList.loading=false;if(route.v==='aiHistory')render()}
 }
}
function aihCheckList(){
 if(aihList.owner!==aihSession())aihList={owner:aihSession(),chats:[],next:null,loading:false,error:false,seq:aihList.seq+1};
}
VIEWS.aiHistory=()=>{
 aihCheckList();
 if(!aihAvailable())return '<div class="card mut">'+esc(t('ai.signin'))+'</div>';
 const kind=route.p&&route.p.kind==='progress'?'progress':'plan';
 const L=aihList;
 let h='<div class="aih"><div class="row wrap"><button type="button" class="btn acc" data-act="aihNew" data-kind="'+kind+'">'+esc(t('aih.new'))+'</button></div>';
 h+='<p class="mut">'+esc(t('aih.hint'))+'</p>';
 if(L.error)h+='<div class="card" role="alert"><div class="warn-txt">'+esc(t('aih.loadFail'))+'</div><button type="button" class="btn sm mt2" data-act="aihReload">'+esc(t('aih.retry'))+'</button></div>';
 if(L.loading&&!L.chats.length)h+='<div class="card mut" role="status">'+esc(t('working'))+'</div>';
 else if(!L.error&&!L.chats.length)h+='<div class="card mut" id="aihEmpty">'+esc(t('aih.empty'))+'</div>';
 h+=L.chats.map(ch=>'<div class="card aih-item" data-chat="'+esc(ch.id)+'"><button type="button" class="aih-open" data-act="aihOpen" data-id="'+esc(ch.id)+'">'+
   '<span class="aih-kind mut">'+esc(aihKindName(ch.kind))+' · '+esc(aihDate(ch.updated))+'</span>'+
   '<strong dir="auto">'+esc(ch.title||aihKindName(ch.kind))+'</strong></button>'+
   '<button type="button" class="btn sm bad aih-delete" data-act="aihDelete" data-id="'+esc(ch.id)+'" aria-label="'+esc(t('aih.delete')+': '+(ch.title||aihKindName(ch.kind)))+'"'+(aihDeleting?' disabled':'')+'>'+esc(t('delete'))+'</button></div>').join('');
 if(L.next)h+='<button type="button" class="btn full" data-act="aihListMore"'+(L.loading?' disabled':'')+'>'+esc(t('aih.more'))+'</button>';
 if(L.chats.length)h+='<button type="button" class="btn bad full mt3" data-act="aihClear"'+(aihDeleting?' disabled':'')+'>'+esc(t('aih.clear'))+'</button>';
 return h+'</div>';
};
VIEWS.aiCoachNote=()=>{
 if(!aihCoach||aihCoach.token!==aihSession())return '<div class="card mut">'+esc(t('aih.empty'))+'</div>';
 return '<div class="card"><h3 dir="auto">'+esc(aihCoach.chat.title)+'</h3>'+
  aihCoach.messages.map(m=>'<p dir="auto" class="aih-note">'+esc(aihContent(m))+'</p>').join('')+
  '<p class="mut">'+esc(t('pgai.disclaimer'))+'</p></div>';
};
TITLES.aiHistory='aih.history';TITLES.aiCoachNote='aih.coach';
ROOT.aiHistory='settings';ROOT.aiCoachNote='settings';

function aihSettingsHTML(){
 if(!aihAvailable())return '';
 return '<div class="card" id="aihSettings"><h3>'+esc(t('aih.history'))+'</h3><div class="mut">'+esc(t('aih.hint'))+'</div>'+
  '<div class="aih-settings"><button type="button" class="btn full" data-act="aihOpenList" data-kind="plan">'+esc(t('aih.manage'))+'</button>'+
  '<button type="button" class="btn bad full" data-act="aihClear"'+(aihDeleting?' disabled':'')+'>'+esc(t('aih.clear'))+'</button></div></div>';
}

function aihLocalDeleted(id,epoch){
 aihGeneration++;
 for(const kind of ['plan','progress']){
   const c=aihGet(kind);if(!c)continue;
   // An in-flight first message has no id yet; clearing all must discard it too.
   // Also discard memory loaded before a deletion, because it may contain remembered preferences.
   if(id===null||c.chatId===id){
     aihSet(kind,aihFresh(kind,c));
   }else if(!c.chatId&&(c.busy||c.aihLoading)){
     aihSet(kind,aihFresh(kind,c));
   }
   const n=aihGet(kind);
   if(n&&Number.isInteger(epoch))n.historyEpoch=epoch;
 }
 if(id!==null&&planChat&&planChat.chatId){
   // Refresh remembered answers for the remaining plan chat without losing an unsent draft.
   const c=planChat;
   aihApi('GET','/ai/chats/'+encodeURIComponent(c.chatId)).then(d=>{
     if(planChat===c&&d&&d.chat)c.known=d.chat.known||{};
   }).catch(()=>{});
 }
 if(aihCoach&&(id===null||aihCoach.chat.id===id))aihCoach=null;
 aihList.seq++;aihList.loading=false;
 aihList.chats=id===null?[]:aihList.chats.filter(c=>c.id!==id);
 if(id===null)aihList.next=null;
}

Object.assign(ACT,{
 aihOpenList:b=>{
   const kind=b&&b.dataset.kind==='progress'?'progress':'plan';
   const c=aihGet(kind);if(c&&c.busy&&(route.v==='planChat'||route.v==='progressAi'))return;
   go('aiHistory',{kind});scrollTo(0,0);
   aihCheckList();aihList.chats=[];aihList.next=null;
   aihLoadList(false);render();
 },
 aihReload:()=>{aihLoadList(false);render()},
 aihListMore:()=>aihLoadList(true),
 aihOpen:async b=>{
   const id=b.dataset.id,tok=aihSession(),owner=pcOwner(),gen=aihGeneration;
   try{
     const d=await aihApi('GET','/ai/chats/'+encodeURIComponent(id));
     if(route.v!=='aiHistory'||tok!==aihSession()||owner!==pcOwner()||gen!==aihGeneration)return;
     if(!d||!d.chat)throw new Error('bad response');
     if(d.chat.kind==='coach'){
       aihCoach={token:tok,chat:d.chat,messages:(d.messages||[]).map(aihMessage).filter(Boolean)};
       go('aiCoachNote');scrollTo(0,0);return;
     }
     const kind=d.chat.kind==='progress'?'progress':'plan';
     const old=aihGet(kind);
     if(old&&old.busy){toast(t('aih.busy'),'err');return}
     const c=aihFromData(d);
     if(old)c.quota=old.quota;
     aihSet(kind,c);
     go(kind==='plan'?'planChat':'progressAi');scrollTo(0,0);
   }catch(e){
     if(!e.stale)toast(t('aih.loadFail'),'err');
     if(e.status===404&&route.v==='aiHistory')aihLoadList(false);
   }
 },
 aihNew:b=>{
   const kind=b.dataset.kind==='progress'?'progress':'plan',old=aihCurrent(kind);
   if(old.busy){toast(t('aih.busy'),'err');return}
   const c=aihFresh(kind,old);
   if(!Number.isInteger(c.historyEpoch)){
     const other=aihGet(kind==='plan'?'progress':'plan');
     if(other&&other.owner===c.owner&&Number.isInteger(other.historyEpoch))c.historyEpoch=other.historyEpoch;
   }
   aihSet(kind,c);
   // Fetch the latest revision if this screen was opened directly from Settings.
   if(!Number.isInteger(c.historyEpoch)){
     const tok=aihSession();
     aihApi('GET','/ai/chats?limit=1').then(l=>{if(aihGet(kind)===c&&tok===aihSession()&&l&&Number.isInteger(l.epoch)&&!c.chatId)c.historyEpoch=l.epoch}).catch(()=>{});
   }
   go(kind==='plan'?'planChat':'progressAi');scrollTo(0,0);
 },
 aihDelete:async b=>{
   if(aihDeleting)return;
   const id=b.dataset.id,tok=aihSession(),owner=pcOwner();
   if(!await ask(t('aih.delete'),t('aih.deleteMsg'),t('delete'),'bad',t('cancel')))return;
   if(tok!==aihSession()||owner!==pcOwner()||aihDeleting)return;
   aihDeleting=true;
   try{
     let j;
     try{j=await aihApi('DELETE','/ai/chats/'+encodeURIComponent(id))}
     catch(e){if(e.status!==404)throw e;j=await aihApi('GET','/ai/chats?limit=1')}
     aihLocalDeleted(id,j&&j.epoch);
     toast(t('aih.deleted'));
   }catch(e){if(!e.stale)toast(t('aih.deleteFail'),'err')}
   finally{aihDeleting=false;if(tok===aihSession())render()}
 },
 aihClear:async()=>{
   if(aihDeleting)return;
   const tok=aihSession(),owner=pcOwner();
   if(!await ask(t('aih.clear'),t('aih.clearMsg'),t('aih.clear'),'bad',t('cancel')))return;
   if(tok!==aihSession()||owner!==pcOwner()||aihDeleting)return;
   aihDeleting=true;
   try{
     const j=await aihApi('DELETE','/ai/chats');
     aihLocalDeleted(null,j&&j.epoch);
     toast(t('aih.cleared'));
   }catch(e){if(!e.stale)toast(t('aih.deleteFail'),'err')}
   finally{aihDeleting=false;if(tok===aihSession())render()}
 },
 aihRetry:b=>{
   const kind=b.dataset.kind==='progress'?'progress':'plan',c=aihCurrent(kind);
   c.aihLoaded=false;c.aihError=false;c.aihRetry=false;aihRestore(kind);
 },
 aihOlder:async b=>{
   const kind=b.dataset.kind==='progress'?'progress':'plan',c=aihCurrent(kind);
   if(!c.chatId||!c.aihMore||c.aihOlderBusy)return;
   const first=c.messages.find(m=>m.id);if(!first)return;
   c.aihOlderBusy=true;
   try{
     const d=await aihApi('GET','/ai/chats/'+encodeURIComponent(c.chatId)+'?before='+encodeURIComponent(first.id));
     if(aihGet(kind)!==c||c.owner!==pcOwner())return;
     c.messages=(d.messages||[]).map(aihMessage).filter(Boolean).concat(c.messages);
     c.aihMore=!!d.hasMore;aihRender(kind);
     const log=document.getElementById('pcLog');if(log)log.scrollTop=0;
   }catch(e){if(!e.stale)toast(t('aih.loadFail'),'err')}
   finally{c.aihOlderBusy=false}
 }
});
