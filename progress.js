// v47: the Progress tab (it was History). Everything here is worked out from db().history and the active plan; nothing new is stored.
// Sections, top to bottom: week summary (goal = the active plan's training days, day streak from streak.js), Pinned sets (pins.js),
// personal records (best set per exercise, est. 1RM, NEW), an 8-week trend chart, then the history list (app-views.js).
// One pass over the log per render, so a log of thousands of workouts stays quick. Names are always escaped.
'use strict';
const PG_WEEK=7*864e5,PG_EPOCH_MON=Date.UTC(1970,0,5),PG_ROWS=30;
// pgMonday lives in streak.js (loaded first); convert local Monday calendar date to an exact integer week index (immune to DST & UTC offset)
const pgWeekNo=mon=>{const d=new Date(mon);return Math.round((Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())-PG_EPOCH_MON)/PG_WEEK)};
const pgBetter=(a,b)=>a.w>b.w||(a.w===b.w&&a.r>b.r);
const pgCompact=v=>I18N.num(v,{notation:'compact',maximumFractionDigits:1});
const pgE1rm=(w,r)=>r>=1&&r<=12?(r===1?w:w*(1+r/30)):0; // Epley; beyond 12 reps it is a poor guess, so it is left out
function pgGoal(){const p=Store.activePlan(),n=p&&Array.isArray(p.days)?p.days.filter(pgLiftDay).length:0;return n>0?Math.min(7,n):3} // v48: lifting days only (not cardio)
function pgStats(){
  const d=db(),u=U(),now=Date.now(),mon=pgMonday(now),thisNo=pgWeekNo(mon),wks=new Map(),ex=new Map(),prW=new Map();
  const sorted=d.history.filter(w=>!pgIsCardio(w)).sort((a,b)=>pgStreakTs(a)-pgStreakTs(b));let first=Infinity; // v48: cardio logs feed the streak only
  for(const w of sorted){
    const ts=pgStreakTs(w),wn=pgWeekNo(pgMonday(ts)),wu=w.units||u,local=new Map();let vol=0;if(wn<first)first=wn;
    for(const e of (w.exercises||[])){const name=cnCanon(String(e.name||'').trim());
      for(const s of (e.sets||[])){const wt=r2(toUnit(s.w,wu,u)),r=+s.r||0;vol+=wt*r;
        if(!name||wt<=0)continue;const k=name.toLowerCase(),c=local.get(k);if(!c||pgBetter({w:wt,r},c))local.set(k,{name,w:wt,r})}}
    let o=wks.get(wn);if(!o){o={n:0,vol:0,min:0,minN:0};wks.set(wn,o)}
    o.n++;o.vol+=vol;if(+w.minutes>0){o.min+=+w.minutes;o.minN++}
    local.forEach((c,k)=>{const x=ex.get(k);
      if(!x){ex.set(k,{name:c.name,sessions:1,w:c.w,r:c.r,date:w.date,day:w.dayName||'',id:w.id});return}
      x.sessions++;
      if(pgBetter(c,x)){x.name=c.name;x.w=c.w;x.r=c.r;x.date=w.date;x.day=w.dayName||'';x.id=w.id;const a=prW.get(w.id)||[];a.push({name:c.name,w:c.w,r:c.r});prW.set(w.id,a)}})}
  let cardioN=0;
  for(const w of d.history){if(pgIsCardio(w)&&w.date&&pgWeekNo(pgMonday(pgStreakTs(w)))===thisNo)cardioN++}
  const st=pgDayStreak(d.history,Store.activePlan(),now);
  const tw=wks.get(thisNo)||{n:0,vol:0},lw=wks.get(thisNo-1)||{vol:0};
  const recs=[...ex.values()].sort((a,b)=>b.date-a.date||b.w-a.w);
  return{wks,recs,prW,first,thisNo,mon,dots:st.dots,streak:st.streak,best:st.best,goal:pgGoal(),n:tw.n,cardioN,vol:tw.vol,lastVol:lw.vol,today:st.today}}
function pgSummary(S){
  const done=S.n>=S.goal;
  const head=done?t('pg.headDone',{n:num(S.n),g:num(S.goal)})
    :S.n>0?t('pg.headMid',{n:num(S.n),g:num(S.goal)})
    :S.cardioN>0?t('pg.headCardio',{g:num(S.goal)})
    :S.today===0?t('pg.head0')
    :t('pg.headNone');
  // v52: 'w' lifting = green check (.on); 'c' cardio only = distinct cyan check (.cardio); 'g' workout + cardio = gold check (.on.gold); 'r' rest
  const days=S.dots.map((on,i)=>`<div class="pgd${on==='w'||on==='g'?' on':''}${on==='c'?' cardio':''}${on==='g'?' gold':''}${on==='r'?' rest':''}${i===S.today?' today':''}"><b aria-hidden="true">${on==='w'||on==='c'||on==='g'?'✓':on==='r'?esc(t('pg.rest')):''}</b><span aria-hidden="true">${esc(I18N.weekday(i).slice(0,2))}</span></div>`).join('');
  const pct=Math.min(100,Math.round(S.n/S.goal*100)),u=esc(U());
  const restN=S.dots.filter(x=>x==='r').length,goldN=S.dots.filter(x=>x==='g').length,cardN=S.dots.filter(x=>x==='c'||x==='g').length;
  const weekAria=tA('pg.tWk')+': '+S.n+' / '+S.goal+(restN?'; '+restN+' '+tA('pg.rest'):'')+(cardN?'; '+tA('cd.ariaDays',{n:cardN}):'')+(goldN?'; '+tA('cd.ariaGold',{n:goldN}):'');
  return `<div class="card pghero" id="pgSummary"><div class="pgkick"><span aria-hidden="true">🔥</span> ${S.streak?t('pg.streakN',{n:S.streak}):S.best>0?t('pg.streakEnded',{n:num(S.best)}):t('pg.streak0')}</div>
    <h2 class="pghead">${head}</h2><div class="pgdays" role="img" aria-label="${weekAria}">${days}</div>
    <div class="pgstats"><div class="pgst"><div class="pgv">${num(S.n)}<small> / ${num(S.goal)}</small></div><div class="pgl">${t('pg.tWk')}</div><div class="pgbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${tA('pg.tWk')}"><i style="width:${pct}%"></i></div></div>
      <div class="pgst"><div class="pgv">${num(S.streak)}<small> ${t('pg.day')}</small></div><div class="pgl">${t('pg.tStreak')}</div><div class="pgdl">${t('pg.best',{n:num(S.best)})}</div></div>
      <div class="pgst"><div class="pgv">${pgCompact(Math.round(S.vol))}<small> ${u}</small></div><div class="pgl">${t('pg.tVol')}</div><div class="pgdl">${t('pg.lastWk',{v:pgCompact(Math.round(S.lastVol))})}</div></div></div></div>`}
function pgRecords(S,p){
  if(!S.recs.length)return '';
  const all=!!p.recAll,list=all?S.recs:S.recs.slice(0,3),week=Date.now()-7*864e5,u=esc(U());
  const rows=list.map(x=>{const fresh=x.sessions>=2&&x.date>=week,e=x.w>0?pgE1rm(x.w,x.r):0;
    const metric=x.w>0
      ?`<span class="pgrw"><b>${esc(fmtN(x.w))} × ${esc(x.r)} ${u}</b>${e?`<small> · ${t('pg.e1rm',{v:num(Math.round(e))})}</small>`:''}</span>`
      :`<span class="pgrw"><b>${esc(t('pg.bw'))} × ${esc(x.r)}</b></span>`;
    return `<button type="button" class="pgrec" data-act="openPin" data-name="${esc(x.name)}"><span class="pgmedal" aria-hidden="true">${fresh?'🏆':'🥇'}</span>
      <span class="pgrn"><b>${esc(I18N.exName(x.name))}${fresh?` <span class="pgpill">${t('pg.new')}</span>`:''}</b><span class="mut">${esc(fmtDate(x.date))}${x.day?' · '+esc(x.day):''}</span>${metric}</span></button>`}).join('');
  return `<h2 class="sec">${t('pg.records')}</h2><div class="card" id="pgRecords">${rows}${S.recs.length>3?`<button type="button" class="btn full" data-act="recAll" aria-expanded="${all}">${all?t('pg.fewer'):t('pg.seeAll')}</button>`:''}</div>`}
const PG_M={v:{k:'vol',u:'pg.uVol'},w:{k:'n',u:'pg.uWk'},m:{k:'min',u:'pg.uTime'},c:{k:'cardio',u:'cd.minTotal'}};
function pgTrends(S,p){
  const m=PG_M[p.trend]?p.trend:'v',cur=S.thisNo,rows=[];
  const seg=[['v','pg.mVol'],['w','pg.mWk'],['m','pg.mTime'],['c','g.cardio']].map(([x,l])=>`<button type="button" data-act="pgTrend" data-v="${x}" aria-pressed="${x===m}">${t(l)}</button>`).join('');
  const head=`<h2 class="sec">${t('pg.trends')}</h2><div class="card" id="pgTrends"><div class="seg modes pgseg" role="group" aria-label="${tA('pg.trends')}">${seg}</div>`;
  if(m==='c')return head+pgCardioTrend(S)+'</div>';
  const val=(o,k)=>!o?0:k==='min'?(o.minN?o.min/o.minN:0):o[k];
  for(let i=7;i>=0;i--){const no=cur-i,d=new Date(S.mon);d.setDate(d.getDate()-7*i);rows.push({no,o:S.wks.get(no),ts:d.getTime()})}
  const k=PG_M[m].k,vals=rows.map(r=>val(r.o,k)),mx=Math.max(...vals,1e-9);
  // headline average: finished weeks since the first workout (the running week only when nothing else exists)
  const avg=(from,to)=>{let sum=0,n=0,cnt=0;for(let no=from;no<=to;no++){if(no<S.first)continue;const o=S.wks.get(no);n++;if(k==='min'){if(o){sum+=o.min;cnt+=o.minN}}else sum+=o?o[k]:0}
    return k==='min'?(cnt?sum/cnt:0):(n?sum/n:0)};
  let now=avg(cur-7,cur-1);if(cur-1<S.first)now=avg(cur,cur);
  const prev=avg(cur-15,cur-8),has=cur-8>=S.first&&prev>0,pc=has?Math.round((now-prev)/prev*100):0;
  const big=k==='vol'?pgCompact(Math.round(now)):k==='min'?num(Math.round(now)):num(Math.round(now*10)/10);
  const unit=t(PG_M[m].u,{u:esc(U())}),sub=t('pg.last8')+(has&&pc?' · '+t(pc>0?'pg.up':'pg.down',{p:num(Math.abs(pc))}):'');
  const lab=r=>r.no===cur?t('pg.now'):new Date(r.ts).toLocaleDateString(I18N.locale(),{month:'short',day:'numeric'});
  const fv=v=>k==='vol'?pgCompact(Math.round(v)):k==='min'?num(Math.round(v)):num(Math.round(v*10)/10);
  const bars=rows.map((r,i)=>`<div class="${r.no===cur?'cur':''}"><span>${v0(vals[i])?fv(vals[i]):''}</span><i style="height:${vals[i]>0?Math.max(4,Math.round(vals[i]/mx*78)):2}px"></i><em>${esc(lab(r))}</em></div>`).join('');
  return head+`
    <div class="pgbig">${big} <small>${unit}</small></div><div class="mut">${sub}</div><div class="pgwk" role="img" aria-label="${tA('pg.chartAria',{m:t(['pg.mVol','pg.mWk','pg.mTime'][['v','w','m'].indexOf(m)])})}">${bars}</div></div>`}
const v0=v=>v>0;
// history rows: a heading per month and the records set in that workout
function pgRows(list,S,p){
  const n=Math.max(PG_ROWS,+p.n||PG_ROWS),shown=list.slice(0,n);let mk='';
  const html=shown.map(w=>{
    const d=new Date(w.date),k=d.getFullYear()+'-'+d.getMonth();let head='';
    if(k!==mk){mk=k;head=`<div class="pgmonth">${esc(d.toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'}))}</div>`}
    if(pgIsCardio(w))return head+cardioRow(w);
    const prs=S.prW.get(w.id),pr=prs&&prs.length?`<div class="pgprl"><span aria-hidden="true">🏆</span> ${t('pg.newPR',{x:esc(prs.slice(0,2).map(x=>`${I18N.exName(x.name)} ${fmtN(x.w)}×${x.r}`).join(', '))+(prs.length>2?' '+t('pg.more',{n:prs.length-2}):'')})}</div>`:'';
    return head+`<button class="card plain hrow" data-act="openHist" data-id="${esc(w.id)}"><div class="between"><div><div class="mut">${fmtDate(w.date)}</div><h3>${esc(w.dayName)}</h3></div><span aria-hidden="true">›</span></div>
    <div class="mut">${t('n.exercise',{n:w.exercises.length})} · ${t('n.set',{n:sets(w)})} · ${t('h.volume',{v:num(Math.round(vol(w))),u:esc(w.units)})}${w.minutes?` · ${t('unit.min',{n:w.minutes})}`:''}</div>${pr}</button>`}).join('');
  return (html?`<div class="card grouped-list mt2" id="trackedWorkouts">${html}</div>`:'')+(list.length>n?`<button type="button" class="btn full" data-act="histMore">${t('pg.showMore')}</button>`:'')}
ACT.pgTrend=b=>{route.p=Object.assign({},route.p,{trend:b.dataset.v});
  const card=route.v==='history'?document.querySelector('#pgTrends'):null;
  if(!card){render();return}
  const focused=document.activeElement===b,tmp=document.createElement('div');
  tmp.innerHTML=pgTrends(pgStats(),route.p);card.replaceWith(tmp.querySelector('#pgTrends'));
  if(focused){const n=document.querySelector('#pgTrends [data-act="pgTrend"][aria-pressed="true"]');if(n)n.focus({preventScroll:true})}};
ACT.recAll=()=>{route.p=Object.assign({},route.p,{recAll:!route.p.recAll});render()};
ACT.histMore=()=>{route.p=Object.assign({},route.p,{n:(Math.max(PG_ROWS,+route.p.n||PG_ROWS))+PG_ROWS});render()};

// ===== v48 cardio logger =====
// My Bench Pad is not a cardio app: a cardio log is a time (stopwatch or typed min:sec), an optional type and notes.
// It is saved as a history entry with kind 'cardio' and exercises: [] (so it syncs, backs up and deletes like a workout),
// and counts toward the streak (streak.js). v50: plans have no cardio days; the logger opens in a sheet from the "+ Add cardio" button on any day of Today (rest or workout). The stopwatch keeps running across re-renders and
// reloads (start time in localStorage); a typed time wins over the stopwatch when the stopwatch is stopped.
const CARDIO_TYPES=['run','bike','row','walk','swim','other'];
const CD_KEY='simplelift_cardio_sw';
let cdTick=null;
const cdBlank=()=>({t0:0,acc:0,type:'',notes:'',min:'',sec:''});
function cdState(){try{const s=JSON.parse(localStorage.getItem(CD_KEY)||'null');if(s&&typeof s==='object')return Object.assign(cdBlank(),s)}catch(e){}return cdBlank()}
function cdPut(s){try{localStorage.setItem(CD_KEY,JSON.stringify(s))}catch(e){}}
const cdElapsed=s=>Math.max(0,Math.floor(((+s.acc||0)+(s.t0?Date.now()-s.t0:0))/1000));
const cdFmt=sec=>{sec=Math.max(0,Math.floor(+sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),x=sec%60;return(h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
const cdManual=s=>(s.min!==''&&s.min!=null)||(s.sec!==''&&s.sec!=null);
function cdToday(){const d0=pgDayStart(Date.now());return db().history.filter(w=>pgIsCardio(w)&&pgDayStart(w.date)===d0).sort((a,b)=>a.date-b.date)}
function cdDesc(w){const c=w.cardio||{};return[c.sec?cdFmt(c.sec):'',CARDIO_TYPES.includes(c.type)?t('cd.t.'+c.type):''].filter(Boolean).join(' · ')||t('g.cardio')}
// history list row and the detail page for a cardio log
function cardioRow(w){const c=w.cardio||{};
  return `<button class="card plain hrow" data-act="openHist" data-id="${esc(w.id)}"><div class="between"><div><div class="mut">${fmtDate(w.date)}</div><h3>${esc(w.dayName||t('g.cardio'))} <span class="tag cardio">${t('g.cardio')}</span></h3></div><span aria-hidden="true">›</span></div>
  <div class="mut">${esc(cdDesc(w))}</div>${c.notes?`<div class="mut hnote"><span aria-hidden="true">📝</span> ${esc(c.notes)}</div>`:''}</button>`}
function cardioHist(w){const c=w.cardio||{};
  return `<div class="mut">${fmtDate(w.date)}${w.planName?' · '+esc(w.planName):''}</div><h2>${esc(w.dayName||t('g.cardio'))}</h2>
  <div class="card"><div class="cardio-time"><div class="tlab">${t('g.cardio')}${CARDIO_TYPES.includes(c.type)?' · '+esc(t('cd.t.'+c.type)):''}</div><b>${cdFmt(c.sec||0)}</b></div>
  ${c.notes?`<div class="hnote"><span aria-hidden="true">📝</span> ${esc(c.notes)}</div>`:`<div class="mut">${t('cd.noNotes')}</div>`}</div>
  <button class="btn bad full" data-act="delHist" data-id="${esc(w.id)}">${t('cd.del')}</button>`}
// o.day = plan day index (inline on a cardio day), o.sheet = inside the + Cardio sheet (its Save is the sheet button)
function cardioLoggerHTML(o){o=o||{};const s=cdState(),sec=cdElapsed(s),run=!!s.t0,man=!run&&cdManual(s);
  const mv=man?s.min:sec?Math.floor(sec/60):'',sv=man?s.sec:sec?String(sec%60).padStart(2,'0'):'';
  const done=cdToday();
  return `<div class="cardio-log" id="cardioLog">
  <div class="cardio-time"><div class="tlab">${t('cd.timer')}</div><b id="cdClock">${cdFmt(sec)}</b>
  <button type="button" class="btn acc full cd-go" data-act="cardioGo" aria-pressed="${run}">${run?t('cd.stop'):sec?t('cd.resume'):t('cd.start')}</button>
  ${!run&&sec?`<button type="button" class="linkbtn" data-act="cardioReset">↺ ${t('cd.reset')}</button>`:''}</div>
  <div class="mut">${t('cd.manual')}</div>
  <div class="timepick"><div><label for="cdMin">${t('cd.min')}</label><input id="cdMin" type="number" inputmode="numeric" min="0" max="999" value="${esc(mv)}" placeholder="0"></div><div class="colon" aria-hidden="true">:</div><div><label for="cdSec">${t('cd.sec')}</label><input id="cdSec" type="number" inputmode="numeric" min="0" max="59" value="${esc(sv)}" placeholder="00"></div></div>
  <div class="mut" id="cdTypeL">${t('cd.type')} <span class="mut">(${t('optionalLc')})</span></div>
  <div class="chips" role="group" aria-labelledby="cdTypeL">${CARDIO_TYPES.map(v=>`<button type="button" class="chip ${s.type===v?'on':''}" data-act="cardioType" data-v="${v}" aria-pressed="${s.type===v}">${t('cd.t.'+v)}</button>`).join('')}</div>
  <label for="cdNotes">${t('cd.notes')} <span class="mut">(${t('optionalLc')})</span></label><textarea id="cdNotes" rows="3" placeholder="${tA('cd.notesPh')}">${esc(s.notes||'')}</textarea>
  ${o.sheet?'':`<div class="sheet-err cd-err" role="alert"></div><button type="button" class="btn acc full mt3" data-act="cardioSave"${o.day!=null?` data-i="${o.day}"`:''}>${t('cd.save')}</button>`}
  ${done.length?`<div class="cdlogged"><div class="mut">${t('cd.loggedToday')}</div>${done.map(w=>`<div class="between lrow"><span>${esc(w.dayName||t('g.cardio'))}</span><span class="right">${esc(cdDesc(w))}</span></div>`).join('')}</div>`:''}
  </div>`}
// keep typed values across re-renders
function cdSync(){const s=cdState(),mi=$('#cdMin'),se=$('#cdSec'),no=$('#cdNotes');if(!mi&&!no)return s;
  if(no)s.notes=no.value.slice(0,500);if(mi&&!s.t0){s.min=mi.value;s.sec=se?se.value:''}cdPut(s);return s}
function cdTickNow(){const s=cdState(),c=$('#cdClock');if(!c||!s.t0){clearInterval(cdTick);cdTick=null;return}
  const sec=cdElapsed(s);c.textContent=cdFmt(sec);const mi=$('#cdMin'),se=$('#cdSec');
  if(mi&&document.activeElement!==mi)mi.value=Math.floor(sec/60);if(se&&document.activeElement!==se)se.value=String(sec%60).padStart(2,'0')}
// render() calls this: run the clock while a logger is on screen and the stopwatch is going
function cdAfterRender(){cdDaySync();if(cdState().t0&&$('#cdClock')){if(!cdTick)cdTick=setInterval(cdTickNow,1000)}else if(cdTick){clearInterval(cdTick);cdTick=null}}
// save the log; returns true or an error message
function cdSave(day){const s=cdSync(),mi=$('#cdMin'),se=$('#cdSec'),no=$('#cdNotes');
  const notes=String(no?no.value:s.notes||'').trim().slice(0,500);
  const m=Math.max(0,Math.min(999,Math.floor(+(mi&&mi.value)||0))),x=Math.max(0,Math.min(59,Math.floor(+(se&&se.value)||0)));
  const sec=s.t0?cdElapsed(s):(m*60+x)||cdElapsed(s);
  if(!sec&&!notes)return t('cd.need');
  const plan=Store.activePlan();
  Store.addHistory({id:Store.uid(),date:Date.now(),kind:'cardio',planId:plan?plan.id:'',planName:plan?plan.name:'',dayName:t('g.cardio'),units:U(),minutes:Math.round(sec/60),
    cardio:{sec,type:CARDIO_TYPES.includes(s.type)?s.type:'',notes},exercises:[]});
  cdPut(cdBlank());clearInterval(cdTick);cdTick=null;return true}
ACT.cardioGo=()=>{const s=cdSync();if(s.t0){s.acc=(+s.acc||0)+(Date.now()-s.t0);s.t0=0;s.min='';s.sec=''}else{if(cdManual(s)&&!s.acc){const m=Math.floor(+s.min||0),x=Math.floor(+s.sec||0);s.acc=(m*60+x)*1000}s.t0=Date.now();s.min='';s.sec=''}
  cdPut(s);cdRefresh()};
ACT.cardioReset=()=>{const s=cdSync();s.t0=0;s.acc=0;s.min='';s.sec='';cdPut(s);cdRefresh()};
// type chips toggle in place (no re-render, so a half-typed note is kept)
ACT.cardioType=b=>{const s=cdSync(),v=b.dataset.v;if(!CARDIO_TYPES.includes(v))return;s.type=s.type===v?'':v;cdPut(s);
  b.closest('.chips').querySelectorAll('.chip').forEach(c=>{const on=c.dataset.v===s.type;c.classList.toggle('on',on);c.setAttribute('aria-pressed',on)})};
ACT.cardioSave=b=>{const r=cdSave(b.dataset.i!=null?+b.dataset.i:null);if(r!==true){const e=document.querySelector('.cd-err');if(e)e.textContent=r;return}toast(t('cd.saved'));cdRefreshView()};
// + Cardio chip: the same logger in a sheet
ACT.cardioOpen=async()=>{
  const p=sheet({title:t('g.cardio'),msg:t('cd.hint'),html:cardioLoggerHTML({sheet:true}),actions:[{v:'save',label:t('cd.save'),cls:'acc',run:()=>cdSave(null)},{v:null,label:t('cancel')}]});
  const sh=document.querySelector('.sheet-bg .sheet');if(sh){sh.classList.add('cardio-sheet');const go=sh.querySelector('.cd-go');if(go)go.focus()}cdAfterRender(); // focus Start, not the minutes box (no keyboard pop-up)
  const v=await p;if(v==='save'){toast(t('cd.saved'));cdRefreshView()}else{cdAfterRender()}};
// re-draw only the logger (inline or in the sheet) after Start/Stop/Reset
function cdRefresh(){const box=$('#cardioLog');if(!box){render();return}const inSheet=!!box.closest('.sheet');
  const day=box.querySelector('[data-act="cardioSave"]');const w=document.createElement('div');w.innerHTML=cardioLoggerHTML(inSheet?{sheet:true}:{day:day&&day.dataset.i!=null?+day.dataset.i:null});
  box.replaceWith(w.firstElementChild);cdAfterRender()}
document.addEventListener('input',e=>{const id=e.target&&e.target.id;if(id==='cdNotes'||id==='cdMin'||id==='cdSec')cdSync()});

// ===== v52: cardio shown in active workouts and Progress. Read-only views of the existing standalone cardio history entries. =====
function cdLogs(){const seen=new Set();return (db().history||[]).filter(w=>{
  if(!pgIsCardio(w)||!w.date||!Number.isFinite(new Date(w.date).getTime()))return false;
  if(w.id!=null){if(seen.has(w.id))return false;seen.add(w.id)}return true}).sort((a,b)=>a.date-b.date)}
function cdSeconds(w){const c=w.cardio||{};
  const n=c.sec!=null&&c.sec!==''?+c.sec:(+w.minutes||0)*60;return Number.isFinite(n)&&n>0?n:0}
function cdDuration(w){const s=Math.floor(cdSeconds(w));if(!s)return '';
  const m=Math.floor(s/60),x=s%60;
  return [m?t('unit.min',{n:num(m)}):'',x?t('unit.sec',{n:num(x)}):''].filter(Boolean).join(' ')}
const cdName=w=>{const c=w.cardio||{};return CARDIO_TYPES.includes(c.type)?t('cd.t.'+c.type):t('g.cardio')};
function cdSummary(w){const c=w.cardio||{},d=cdDuration(w),type=CARDIO_TYPES.includes(c.type)?t('cd.t.'+c.type):'';
  if(d&&type)return d+' '+type;
  if(d)return d;
  if(type)return type;
  return String(c.notes||'').trim()||t('g.cardio')}
function cdByDay(){const m=new Map();for(const w of cdLogs()){const k=pgDayStart(w.date);if(!m.has(k))m.set(k,[]);m.get(k).push(w)}return m}
// Same local calendar day as the date shown on the log. For a workout that crossed midnight, also include cardio logged during that workout.
function cdForLog(r,m){if(!r||!r.date)return [];
  const end=pgDayStart(r.date),out=(m.get(end)||[]).slice(),st=+r.started;
  if(st>0&&st<+r.date){const start=pgDayStart(st);
    if(start!==end)for(const [day,list] of m){if(day!==end&&day>=start&&day<end)for(const c of list)if(+c.date>=st&&+c.date<=+r.date)out.push(c)}}
  return out.sort((a,b)=>a.date-b.date)}
function cdDayLine(r,m){const list=cdForLog(r,m);if(!list.length)return '';
  return '<span class="ex-cardio"><span aria-hidden="true">♥</span> <bdi>'+esc(t('cd.day',{v:list.map(cdSummary).join(', ')}))+'</bdi></span>'}
function cdSessionList(a){const d0=pgDayStart(Date.now()),st=a&&+a.started;
  return cdLogs().filter(w=>pgDayStart(w.date)===d0||(st>0&&+w.date>=st))}
function cdEntryHTML(w,removable,confirmed=false){const c=w.cardio||{},d=cdDuration(w),today=pgDayStart(Date.now());
  const meta=[d,removable&&pgDayStart(w.date)!==today?fmtDate(w.date):''].filter(Boolean).join(' · ');
  return '<div class="cd-entry" data-cd="'+esc(w.id)+'">'+(confirmed?'<span class="today-cardio-check" aria-hidden="true">✓</span>':'')+'<div class="cd-entry-main"><div class="cd-entry-title"><b>'+esc(cdName(w))+'</b>'+(meta?'<span>'+esc(meta)+'</span>':'')+'</div>'+
    (c.notes?'<div class="cd-entry-note" dir="auto">'+esc(c.notes)+'</div>':'')+'</div>'+
    (removable?'<button type="button" class="cd-remove" data-act="sessCardioDel" data-id="'+esc(w.id)+'" aria-label="'+esc(t('cd.del')+': '+cdSummary(w))+'"><span aria-hidden="true">×</span></button>':'')+'</div>'}
function cdSessionHTML(a){const list=cdSessionList(a);if(!list.length)return '';
  return '<div class="card cd-session"><div class="cd-session-head">'+esc(t('g.cardio'))+'</div>'+list.map(w=>cdEntryHTML(w,true)).join('')+'</div>'}
function cdHistoryHTML(w){const list=cdForLog(w,cdByDay());if(!list.length)return '';
  return '<div class="card cd-session" id="histCardio"><div class="cd-session-head">'+esc(t('g.cardio'))+'</div>'+list.map(c=>cdEntryHTML(c,false)).join('')+'</div>'}
// v52: Today's separate Cardio card. Entries remain in history after the local day ends.
const cdLocalDay=ts=>{const d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function cdTodayHTML(){const day=cdLocalDay(Date.now()),list=cdLogs().filter(w=>cdLocalDay(w.date)===day);
  return '<section class="card today-cardio" id="todayCardio" aria-labelledby="todayCardioTitle" data-day="'+day+'">'+
    '<div class="today-cardio-head"><h3 id="todayCardioTitle">'+esc(t('g.cardio'))+'</h3>'+cardioBtn()+'</div>'+
    (list.length?'<div class="today-cardio-list">'+list.map(w=>cdEntryHTML(w,true,true)).join('')+'</div>':'')+'</section>'}
let cdDayTimer=null;
function cdDaySync(){
  clearTimeout(cdDayTimer);cdDayTimer=null;
  const box=document.querySelector('#todayCardio');if(!box)return;
  if(box.dataset.day!==cdLocalDay(Date.now())){
    const focused=box.contains(document.activeElement),tmp=document.createElement('div');
    tmp.innerHTML=cdTodayHTML();const next=tmp.firstElementChild;box.replaceWith(next);
    if(focused)next.querySelector('.add-cardio-btn').focus({preventScroll:true});
  }
  const now=Date.now(),next=new Date(now);next.setDate(next.getDate()+1);next.setHours(0,0,0,0);
  // Recheck periodically too, in case the device clock or time zone changes.
  cdDayTimer=setTimeout(cdDaySync,Math.max(50,Math.min(next.getTime()-now+50,60000)));
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')cdDaySync()});
window.addEventListener('pageshow',cdDaySync);
window.addEventListener('focus',cdDaySync);

// Update only the cardio list while a workout is open, leaving the exercise inputs and scroll position untouched.
function cdRefreshView(){const box=route.v==='session'&&db().active?document.querySelector('#sessCardioList'):null;
  if(box){box.innerHTML=cdSessionHTML(db().active);cdAfterRender();return}
  const today=route.v==='home'&&document.querySelector('#todayCardio');
  if(today){const tmp=document.createElement('div');tmp.innerHTML=cdTodayHTML();today.replaceWith(tmp.firstElementChild);cdAfterRender();return}
  render()}
ACT.sessCardioDel=async b=>{const id=b.dataset.id,w=cdLogs().find(x=>String(x.id)===String(id));if(!w)return;
  if(!await ask(t('cd.del'),cdSummary(w)+' — '+t('h.delMsg'),t('delete'),'bad'))return;
  const cur=cdLogs().find(x=>String(x.id)===String(id));if(!cur)return;
  Store.deleteHistory(cur.id);toast(t('cd.deleted'));cdRefreshView();
  const add=route.v==='session'?document.querySelector('.sess-cardio .add-cardio-btn'):route.v==='home'?document.querySelector('#todayCardio .add-cardio-btn'):null;if(add)add.focus({preventScroll:true})};

// Cardio tab of the main Trends card: total cardio time and sessions over the same 8 weeks.
function cdTrendMin(sec){sec=+sec||0;if(sec<=0)return num(0);if(sec<60)return '<'+num(1);return num(Math.round(sec/60))}
function pgCardioTrend(S){
  const list=cdLogs();
  if(!list.length)return '<div class="mut" id="pgCardio">'+esc(t('cd.empty'))+'</div>';
  const cur=S.thisNo,weeks=new Map();
  let total=0,sessions=0;
  for(const w of list){const no=pgWeekNo(pgMonday(pgStreakTs(w)));if(no<cur-7||no>cur)continue;
    const sec=cdSeconds(w);total+=sec;sessions++;weeks.set(no,(weeks.get(no)||0)+sec)}
  const rows=[];for(let i=7;i>=0;i--){const d=new Date(S.mon);d.setDate(d.getDate()-7*i);rows.push({no:cur-i,ts:d.getTime(),v:weeks.get(cur-i)||0})}
  const mx=Math.max(...rows.map(r=>r.v),1e-9);
  const lab=r=>r.no===cur?t('pg.now'):new Date(r.ts).toLocaleDateString(I18N.locale(),{month:'short',day:'numeric'});
  const barLab=sec=>!sec?'':sec>=60000?pgCompact(Math.round(sec/60)):cdTrendMin(sec);
  const bars=rows.map(r=>'<div class="'+(r.no===cur?'cur':'')+'"><span><bdi>'+esc(barLab(r.v))+'</bdi></span><i style="height:'+(r.v>0?Math.max(4,Math.round(r.v/mx*78)):2)+'px"></i><em>'+esc(lab(r))+'</em></div>').join('');
  const aria=t('pg.chartAria',{m:t('g.cardio')})+': '+rows.map(r=>new Date(r.ts).toLocaleDateString(I18N.locale(),{month:'short',day:'numeric'})+' '+t('unit.min',{n:cdTrendMin(r.v)})).join('; ');
  return '<div id="pgCardio"><div class="pgbig"><bdi id="cdTotalMin">'+esc(cdTrendMin(total))+'</bdi> <small>'+esc(t('cd.minTotal'))+'</small></div>'+
    '<div class="mut">'+esc(t('pg.last8'))+' · <span id="cdTotalSessions">'+esc(t('cd.sessions',{n:num(sessions)}))+'</span></div>'+
    '<div class="pgwk" role="img" aria-label="'+esc(aria)+'">'+bars+'</div></div>';
}
