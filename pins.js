// v42: Pinned sets on Progress (was History). Pin any exercise from your history; each row shows a sparkline of its top-set weight
// (green) and its volume per workout (blue), each on its own scale. Tapping a row opens the exercise page with a larger
// chart and every workout of that exercise, newest first, with set notes. Pins live in settings.pins (synced with the
// account backup like the rest of settings). Names are always escaped.
'use strict';
const PIN_MAX=20,PIN_BLUE='#60a5fa';
// "Barbell Row or Dumbbell Row" (or "A / B") lists alternatives. A single name matches a variant name that offers it.
const exAlts=n=>String(n||'').toLowerCase().split(/\s+or\s+|\s*\/\s*/).map(x=>x.trim()).filter(Boolean);
function exMatch(a,b){const A=String(a||'').trim().toLowerCase(),B=String(b||'').trim().toLowerCase();if(!A||!B)return false;if(A===B)return true;
  const xa=exAlts(A),xb=exAlts(B);if(xa.length===1&&xb.length>1)return xb.includes(xa[0]);if(xb.length===1&&xa.length>1)return xa.includes(xb[0]);return false}
function pinList(){const p=db().settings&&db().settings.pins;return Array.isArray(p)?p.filter(x=>typeof x==='string'&&x.trim()).slice(0,PIN_MAX):[]}
function savePins(list){const out=[];list.forEach(n=>{n=String(n||'').trim().slice(0,80);if(n&&!out.some(x=>x.toLowerCase()===n.toLowerCase()))out.push(n)});db().settings.pins=out.slice(0,PIN_MAX);Store.save()}
const isPinned=n=>pinList().some(x=>x.toLowerCase()===String(n||'').toLowerCase());
// every exercise name in history, most recent first
function historyExNames(){const seen=new Map();db().history.slice().sort((a,b)=>b.date-a.date).forEach(w=>(w.exercises||[]).forEach(e=>{const n=String(e.name||'').trim();if(n&&!seen.has(n.toLowerCase()))seen.set(n.toLowerCase(),n)}));return[...seen.values()]}
const toUnit=(v,from,to)=>{v=+v||0;if(!from||from===to)return v;return to==='kg'?v*0.45359237:v/0.45359237};
const r2=v=>Math.round(v*100)/100;
// one point per workout that has this exercise: top-set weight and volume, in the units shown now
function pinSeries(name){const u=U(),rows=[];
  db().history.slice().sort((a,b)=>a.date-b.date).forEach(w=>{const ex=(w.exercises||[]).filter(e=>exMatch(e.name,name));if(!ex.length)return;
    const sets=[];ex.forEach(e=>(e.sets||[]).forEach(s=>sets.push({w:r2(toUnit(s.w,w.units||u,u)),r:+s.r||0,note:setNote(s)})));if(!sets.length)return;
    rows.push({id:w.id,date:w.date,day:w.dayName||'',name:ex[0].name,sets,top:Math.max(...sets.map(s=>s.w)),vol:Math.round(sets.reduce((a,s)=>a+s.w*s.r,0))})});
  return rows}
// index of the workout with the highest value (the most recent one on a tie)
function bestAt(rows,key){let b=-1;rows.forEach((r,i)=>{if(b<0||r[key]>=rows[b][key])b=i});return b}
function scale(vals,lo,hi){const mn=Math.min(...vals),mx=Math.max(...vals);return v=>mx===mn?(lo+hi)/2:hi-(v-mn)/(mx-mn)*(hi-lo)}
function line(rows,key,x,y,color,w){if(!rows.length)return '';const sy=scale(rows.map(r=>r[key]),y[0],y[1]);
  if(rows.length===1)return `<circle cx="${x(0).toFixed(1)}" cy="${sy(rows[0][key]).toFixed(1)}" r="${w+1}" fill="${color}"/>`;
  const pts=rows.map((r,i)=>`${x(i).toFixed(1)},${sy(r[key]).toFixed(1)}`).join(' ');
  return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`}
function sparkline(rows){const W=96,H=30,P=3,n=rows.length,x=i=>n<2?W/2:P+i*(W-2*P)/(n-1);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${line(rows,'vol',x,[P,H-P],PIN_BLUE,1.6)}${line(rows,'top',x,[P,H-P],'var(--acc)',2)}</svg>`}
const fmtN=v=>num(Math.round(v*100)/100);
function bigChart(rows){const W=340,H=190,L=40,R=46,T=12,B=26,n=rows.length,x=i=>n<2?(L+W-R)/2:L+i*(W-L-R)/(n-1),y=[T,H-B];
  const ext=k=>{const v=rows.map(r=>r[k]);return[Math.min(...v),Math.max(...v)]},[w0,w1]=ext('top'),[v0,v1]=ext('vol'),u=esc(U());
  const grid=[0,.5,1].map(f=>`<line x1="${L}" x2="${W-R}" y1="${(T+f*(H-T-B)).toFixed(1)}" y2="${(T+f*(H-T-B)).toFixed(1)}" stroke="var(--line)"/>`).join('');
  const lab=(xp,yp,txt,col,anc)=>`<text x="${xp}" y="${yp}" fill="${col}" font-size="10" text-anchor="${anc}">${txt}</text>`;
  const d=ts=>esc(new Date(ts).toLocaleDateString(I18N.locale(),{month:'short',day:'numeric'}));
  return `<svg class="pinchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tA('pin.chartAria',{name:I18N.exName(rows[0].name)})}">${grid}
    ${lab(L-4,T+4,fmtN(w1),'var(--acc)','end')}${lab(L-4,H-B+3,fmtN(w0),'var(--acc)','end')}${lab(L-4,(T+H-B)/2+3,u,'var(--acc)','end')}
    ${lab(W-R+4,T+4,num(v1),PIN_BLUE,'start')}${lab(W-R+4,H-B+3,num(v0),PIN_BLUE,'start')}
    ${lab(L,H-8,d(rows[0].date),'var(--faint)','start')}${n>1?lab(W-R,H-8,d(rows[n-1].date),'var(--faint)','end'):''}
    ${line(rows,'vol',x,y,PIN_BLUE,2)}${line(rows,'top',x,y,'var(--acc)',2.5)}${ring(rows,'vol',x,y,PIN_BLUE,'pinmax-v')}${ring(rows,'top',x,y,'var(--acc)','pinmax-w')}</svg>`}
// v42: a soft ring on the best point of each line
function ring(rows,key,x,y,color,cls){if(rows.length<2)return '';const i=bestAt(rows,key);const sy=scale(rows.map(r=>r[key]),y[0],y[1]),cx=x(i).toFixed(1),cy=sy(rows[i][key]).toFixed(1);
  return `<g class="${cls}"><circle cx="${cx}" cy="${cy}" r="8" fill="${color}" opacity=".18"/><circle cx="${cx}" cy="${cy}" r="4.5" fill="var(--card)" stroke="${color}" stroke-width="2"/></g>`}
const legend=()=>`<div class="pinleg mut"><span><i style="background:var(--acc)"></i>${t('pin.weight',{u:esc(U())})}</span><span><i style="background:${PIN_BLUE}"></i>${t('pin.volume',{u:esc(U())})}</span></div>`;
// v45: Progress layout. Each row: name (PR tag when the latest workout set a new top weight), last and best top set,
// the change since the first workout, and the two-line sparkline.
function pinTop(r){const s=r.sets.filter(x=>x.w===r.top);return s.reduce((a,x)=>x.r>a?x.r:a,0)}
function pinCard(){const pins=pinList(),any=historyExNames().length;
  const rows=pins.map(n=>{const s=pinSeries(n),last=s[s.length-1];let meta='',trend='',tag='';
    if(last){const prev=s.slice(0,-1),best=Math.max(...s.map(r=>r.top)),d=r2(last.top-s[0].top);
      meta=`${t('pg.lastBest',{a:esc(fmtN(last.top))+' × '+esc(pinTop(last)),b:'<em>'+esc(fmtN(best))+' '+esc(U())+'</em>'})}`;
      if(prev.length&&last.top>Math.max(...prev.map(r=>r.top)))tag=` <span class="pgpill">${t('pg.pr')}</span>`;
      if(s.length>1&&d)trend=`<span class="pgtrend${d<0?' dn':''}">${d>0?'▲ +':'▼ −'}${esc(fmtN(Math.abs(d)))} ${esc(U())} ${t('pg.since')}</span>`}
    return `<button type="button" class="pinrow" data-act="openPin" data-name="${esc(n)}"><span class="pinname"><span class="pgnm"><b>${esc(I18N.exName(n))}</b>${tag}</span><span class="mut">${last?meta:t('pin.noData')}</span>${trend}</span>${s.length?sparkline(s):''}<span class="chev" aria-hidden="true">›</span></button>`}).join('');
  return `<div class="card" id="pinCard"><div class="between"><h3>📌 ${t('pin.title')}</h3>${any?`<button type="button" class="btn sm" data-act="pinPick">${pins.length?t('pin.edit'):'+ '+t('pin.add')}</button>`:''}</div>
    ${pins.length?legend()+rows+(any?`<button type="button" class="pgadd" data-act="pinPick">+ ${t('pg.pinMore')}</button>`:''):`<div class="mut">${t('pin.empty')}</div>`}</div>`}
VIEWS.pin=function({name}){const rows=pinSeries(name),nm=I18N.exName(name);
  const head=`<div class="between"><h2 class="m0">${esc(nm)}</h2><button type="button" class="btn sm" data-act="pinToggle" data-name="${esc(name)}" aria-pressed="${isPinned(name)}">${isPinned(name)?t('pin.unpin'):'📌 '+t('pin.pin')}</button></div>`;
  if(!rows.length)return head+`<div class="card mut">${t('pin.noData')}</div>`;
  const chart=`<div class="card">${legend()}${bigChart(rows)}${rows.length===1?`<div class="mut">${t('pin.one')}</div>`:''}</div>`;
  // v42: the best top-set weight gets a soft green ring, the best volume a soft blue glow (both when one workout holds both)
  const bw=rows.length>1?rows[bestAt(rows,'top')].id:null,bv=rows.length>1?rows[bestAt(rows,'vol')].id:null;
  const list=rows.slice().reverse().map(r=>{const W=r.id===bw,V=r.id===bv;
    const badges=(W?`<span class="pinbadge w">${t('pin.topW')}</span>`:'')+(V?`<span class="pinbadge v">${t('pin.topV')}</span>`:'');
    return `<div class="card pinwo${W?' best-w':''}${V?' best-v':''}">${badges?`<div class="pinbadges">${badges}</div>`:''}<div class="between"><span><span class="mut">${fmtDate(r.date)}</span>${r.day?` · ${esc(r.day)}`:''}</span><span class="${V?'hl-v':'mut'}">${t('h.volume',{v:num(r.vol),u:esc(U())})}</span></div>
    <div>${r.sets.map(s=>{const txt=`${esc(fmtN(s.w))}×${esc(s.r)}`;return W&&s.w===r.top?`<span class="hl-w">${txt}</span>`:txt}).join(', ')} <span class="mut">${esc(U())}</span></div>
    ${[...new Set(r.sets.map(s=>s.note).filter(Boolean))].map(n=>`<div class="mut hnote"><span aria-hidden="true">📝</span> ${esc(n)}</div>`).join('')}</div>`}).join('');
  return head+chart+`<h2 class="sec">${t('pin.all')}</h2>`+list};
TITLES.pin='pin.title';ROOT.pin='history';
ACT.openPin=b=>go('pin',{name:b.dataset.name||''});
ACT.pinToggle=b=>{const n=b.dataset.name||'';savePins(isPinned(n)?pinList().filter(x=>x.toLowerCase()!==n.toLowerCase()):pinList().concat(n));render()};
ACT.pinPick=async()=>{const names=historyExNames(),pins=pinList();
  const html=`<div class="pinpick">${names.map((n,i)=>`<label class="between"><span>${esc(I18N.exName(n))}</span><input type="checkbox" name="pin${i}"${pins.some(x=>exMatch(x,n)&&x.toLowerCase()===n.toLowerCase())?' checked':''}></label>`).join('')}</div>`;
  const v=await sheet({title:t('pin.pickT'),msg:t('pin.pickM'),html,actions:[{v:'save',label:t('pin.save'),cls:'acc'},{v:null,label:t('cancel')}]});
  if(v!=='save')return;const keep=pins.filter(p=>!names.some(n=>n.toLowerCase()===p.toLowerCase())); // pins whose name left history stay
  savePins(keep.concat(names.filter((n,i)=>sheetVals['pin'+i])));render()};
