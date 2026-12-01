// v45: the Progress tab (it was History). Everything here is worked out from db().history and the active plan; nothing new is stored.
// Sections, top to bottom: week summary (goal = the active plan's training days, weekly streak), Pinned sets (pins.js),
// personal records (best set per exercise, est. 1RM, NEW), an 8-week trend chart, then the history list (app-views.js).
// One pass over the log per render, so a log of thousands of workouts stays quick. Names are always escaped.
'use strict';
const PG_WEEK=7*864e5,PG_ROWS=30;
const pgMonday=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()};
const pgWeekNo=mon=>Math.round(mon/PG_WEEK); // Monday timestamp -> week number (rounding absorbs daylight-saving hours)
const pgBetter=(a,b)=>a.w>b.w||(a.w===b.w&&a.r>b.r);
const pgCompact=v=>I18N.num(v,{notation:'compact',maximumFractionDigits:1});
const pgE1rm=(w,r)=>r>=1&&r<=12?(r===1?w:w*(1+r/30)):0; // Epley; beyond 12 reps it is a poor guess, so it is left out
function pgGoal(){const p=Store.activePlan(),n=p&&Array.isArray(p.days)?p.days.filter(d=>d&&!d.rest).length:0;return n>0?Math.min(7,n):3}
function pgStats(){
  const d=db(),u=U(),now=Date.now(),mon=pgMonday(now),thisNo=pgWeekNo(mon),wks=new Map(),ex=new Map(),prW=new Map(),dots=[0,0,0,0,0,0,0];
  const sorted=d.history.slice().sort((a,b)=>a.date-b.date);let first=Infinity;
  for(const w of sorted){
    const wn=pgWeekNo(pgMonday(w.date)),wu=w.units||u,local=new Map();let vol=0;if(wn<first)first=wn;
    for(const e of (w.exercises||[])){const name=String(e.name||'').trim();
      for(const s of (e.sets||[])){const wt=r2(toUnit(s.w,wu,u)),r=+s.r||0;vol+=wt*r;
        if(!name||wt<=0)continue;const k=name.toLowerCase(),c=local.get(k);if(!c||pgBetter({w:wt,r},c))local.set(k,{name,w:wt,r})}}
    let o=wks.get(wn);if(!o){o={n:0,vol:0,min:0,minN:0};wks.set(wn,o)}
    o.n++;o.vol+=vol;if(+w.minutes>0){o.min+=+w.minutes;o.minN++}
    if(wn===thisNo)dots[(new Date(w.date).getDay()+6)%7]=1;
    local.forEach((c,k)=>{const x=ex.get(k);
      if(!x){ex.set(k,{name:c.name,sessions:1,w:c.w,r:c.r,date:w.date,day:w.dayName||'',id:w.id});return}
      x.sessions++;
      if(pgBetter(c,x)){x.name=c.name;x.w=c.w;x.r=c.r;x.date=w.date;x.day=w.dayName||'';x.id=w.id;const a=prW.get(w.id)||[];a.push({name:c.name,w:c.w,r:c.r});prW.set(w.id,a)}})}
  // weekly streak: a week counts when it has at least one workout; the running week does not break it until it is over
  const nos=[...wks.keys()].filter(k=>wks.get(k).n>0).sort((a,b)=>a-b);let best=0,run=0,cur=0;
  nos.forEach((k,i)=>{run=i&&k===nos[i-1]+1?run+1:1;if(run>best)best=run;if(i===nos.length-1&&(k===thisNo||k===thisNo-1))cur=run});
  const tw=wks.get(thisNo)||{n:0,vol:0},lw=wks.get(thisNo-1)||{vol:0};
  const recs=[...ex.values()].sort((a,b)=>b.date-a.date||b.w-a.w);
  return{wks,recs,prW,first,thisNo,mon,dots,streak:cur,best,goal:pgGoal(),n:tw.n,vol:tw.vol,lastVol:lw.vol,today:(new Date().getDay()+6)%7}}
function pgSummary(S){
  const done=S.n>=S.goal,head=!S.n?t('pg.head0'):done?t('pg.headDone',{n:S.n}):t('pg.headMid',{n:S.n,g:S.goal});
  const days=S.dots.map((on,i)=>`<div class="pgd${on?' on':''}${i===S.today?' today':''}"><b aria-hidden="true">${on?'✓':''}</b><span aria-hidden="true">${esc(I18N.weekday(i).slice(0,2))}</span></div>`).join('');
  const pct=Math.min(100,Math.round(S.n/S.goal*100)),u=esc(U());
  return `<div class="card pghero" id="pgSummary"><div class="pgkick"><span aria-hidden="true">🔥</span> ${S.streak?t('pg.streakN',{n:S.streak}):t('pg.streak0')}</div>
    <h2 class="pghead">${head}</h2><div class="pgdays" role="img" aria-label="${tA('pg.tWk')}: ${S.n} / ${S.goal}">${days}</div>
    <div class="pgstats"><div class="pgst"><div class="pgv">${num(S.n)}<small> / ${num(S.goal)}</small></div><div class="pgl">${t('pg.tWk')}</div><div class="pgbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${tA('pg.tWk')}"><i style="width:${pct}%"></i></div></div>
      <div class="pgst"><div class="pgv">${num(S.streak)}<small> ${t('pg.wk')}</small></div><div class="pgl">${t('pg.tStreak')}</div><div class="pgdl">${t('pg.best',{n:num(S.best)})}</div></div>
      <div class="pgst"><div class="pgv">${pgCompact(Math.round(S.vol))}<small> ${u}</small></div><div class="pgl">${t('pg.tVol')}</div><div class="pgdl">${t('pg.lastWk',{v:pgCompact(Math.round(S.lastVol))})}</div></div></div></div>`}
function pgRecords(S,p){
  if(!S.recs.length)return '';
  const all=!!p.recAll,list=all?S.recs:S.recs.slice(0,5),week=Date.now()-7*864e5,u=esc(U());
  const rows=list.map(x=>{const fresh=x.sessions>=2&&x.date>=week,e=pgE1rm(x.w,x.r);
    return `<button type="button" class="pgrec" data-act="openPin" data-name="${esc(x.name)}"><span class="pgmedal" aria-hidden="true">${fresh?'🏆':'🥇'}</span>
      <span class="pgrn"><b>${esc(I18N.exName(x.name))}${fresh?` <span class="pgpill">${t('pg.new')}</span>`:''}</b><span class="mut">${esc(fmtDate(x.date))}${x.day?' · '+esc(x.day):''}</span></span>
      <span class="pgrw">${esc(fmtN(x.w))} × ${esc(x.r)}<small>${u}${e?' · '+t('pg.e1rm',{v:num(Math.round(e))}):''}</small></span></button>`}).join('');
  return `<h2 class="sec">${t('pg.records')}</h2><div class="card" id="pgRecords">${rows}${S.recs.length>5?`<button type="button" class="btn full" data-act="recAll">${all?t('pg.fewer'):t('pg.seeAll')}</button>`:''}</div>`}
const PG_M={v:{k:'vol',u:'pg.uVol'},w:{k:'n',u:'pg.uWk'},m:{k:'min',u:'pg.uTime'}};
function pgTrends(S,p){
  const m=PG_M[p.trend]?p.trend:'v',cur=S.thisNo,rows=[];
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
  const seg=[['v','pg.mVol'],['w','pg.mWk'],['m','pg.mTime']].map(([x,l])=>`<button type="button" data-act="pgTrend" data-v="${x}" aria-pressed="${x===m}">${t(l)}</button>`).join('');
  return `<h2 class="sec">${t('pg.trends')}</h2><div class="card" id="pgTrends"><div class="seg modes pgseg" role="group" aria-label="${tA('pg.trends')}">${seg}</div>
    <div class="pgbig">${big} <small>${unit}</small></div><div class="mut">${sub}</div><div class="pgwk" role="img" aria-label="${tA('pg.chartAria',{m:t(['pg.mVol','pg.mWk','pg.mTime'][['v','w','m'].indexOf(m)])})}">${bars}</div></div>`}
const v0=v=>v>0;
// history rows: a heading per month and the records set in that workout
function pgRows(list,S,p){
  const n=Math.max(PG_ROWS,+p.n||PG_ROWS),shown=list.slice(0,n);let mk='';
  const html=shown.map(w=>{
    const d=new Date(w.date),k=d.getFullYear()+'-'+d.getMonth();let head='';
    if(k!==mk){mk=k;head=`<div class="pgmonth">${esc(d.toLocaleDateString(I18N.locale(),{month:'long',year:'numeric'}))}</div>`}
    const prs=S.prW.get(w.id),pr=prs&&prs.length?`<div class="pgprl"><span aria-hidden="true">🏆</span> ${t('pg.newPR',{x:esc(prs.slice(0,2).map(x=>`${I18N.exName(x.name)} ${fmtN(x.w)}×${x.r}`).join(', '))+(prs.length>2?' '+t('pg.more',{n:prs.length-2}):'')})}</div>`:'';
    return head+`<button class="card plain hrow" data-act="openHist" data-id="${esc(w.id)}"><div class="between"><div><div class="mut">${fmtDate(w.date)}</div><h3>${esc(w.dayName)}</h3></div><span aria-hidden="true">›</span></div>
    <div class="mut">${t('n.exercise',{n:w.exercises.length})} · ${t('n.set',{n:sets(w)})} · ${t('h.volume',{v:num(Math.round(vol(w))),u:esc(w.units)})}${w.minutes?` · ${t('unit.min',{n:w.minutes})}`:''}</div>${pr}</button>`}).join('');
  return html+(list.length>n?`<button type="button" class="btn full" data-act="histMore">${t('pg.showMore')}</button>`:'')}
ACT.pgTrend=b=>{route.p=Object.assign({},route.p,{trend:b.dataset.v});render()};
ACT.recAll=()=>{route.p=Object.assign({},route.p,{recAll:!route.p.recAll});render()};
ACT.histMore=()=>{route.p=Object.assign({},route.p,{n:(Math.max(PG_ROWS,+route.p.n||PG_ROWS))+PG_ROWS});render()};
