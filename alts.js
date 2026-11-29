// v42: exercise variants and alternates on the workout screen.
// A plan name like "Skullcrushers or Close-Grip Bench" offers each option as a chip under the exercise title.
// "Alternate" opens a page listing the options and lets you add your own (e.g. when a machine is taken); your own
// alternates are kept per plan exercise in settings.exAlts (synced with the backup) until you remove them.
// The chosen name is the session exercise's `alt`. It drives the Last line, the recommendation and the prefilled
// weights, and it is the name saved to history (with `base` = the plan name). A variant with no history yet falls
// back to the plan exercise's combined history. Watches keep seeing the plan name (live snapshot / SL1 unchanged).
'use strict';
const ALT_MAX=8,ALT_LEN=60;
const altKey=n=>String(n||'').trim().toLowerCase();
const altVariants=n=>{const v=String(n||'').split(/\s+or\s+|\s*\/\s*/i).map(x=>x.trim()).filter(Boolean);return v.length>1?v:[]};
const cleanAlt=v=>Array.from(String(v??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim()).slice(0,ALT_LEN).join('').trim();
function altCustom(name){const m=db().settings&&db().settings.exAlts,l=m&&typeof m==='object'?m[altKey(name)]:null;return Array.isArray(l)?l.filter(x=>typeof x==='string').map(cleanAlt).filter(Boolean).slice(0,ALT_MAX):[]}
function saveAltCustom(name,list){const s=db().settings;if(!s.exAlts||typeof s.exAlts!=='object')s.exAlts={};const k=altKey(name);
  if(list.length)s.exAlts[k]=list.slice(0,ALT_MAX);else delete s.exAlts[k];Store.save()}
const exNow=e=>e&&e.alt?e.alt:(e&&e.name)||'';
function altOptions(e){const v=altVariants(e.name),base=v.length?v:[e.name],out=[];
  base.concat(altCustom(e.name)).forEach(n=>{if(n&&!out.some(x=>altKey(x)===altKey(n)))out.push(n)});return out}
function planExFor(a,e){const plan=a&&Store.plan(a.planId),day=plan&&plan.days[a.dayIndex];
  return day&&day.exercises.find(x=>(e.id&&x.id===e.id)||altKey(x.name)===altKey(e.name))||null}
// Pick a variant (or '' / the plan name for the plan exercise itself) and refresh what the card remembers.
function applyAlt(j,choice){const a=db().active,e=a&&a.exercises[j];if(!e)return false;choice=cleanAlt(choice);
  if(!choice||altKey(choice)===altKey(e.name))delete e.alt;else e.alt=choice;
  const pe=planExFor(a,e)||{name:e.name,sets:e.sets.length,repMin:e.repMin,repMax:e.repMax,weight:'',type:e.type};
  let g;
  if(e.alt&&Store.lastFor(e.alt))g=suggest(Object.assign({},pe,{name:e.alt,oldId:undefined}));
  else if(e.alt&&!altVariants(e.name).some(v=>altKey(v)===altKey(e.alt)))g=suggest(Object.assign({},pe,{name:e.alt,oldId:undefined,weight:''})); // your own alternate starts fresh
  else if(e.alt)g=suggest(Object.assign({},pe,{_exact:true})); // a variant with no history yet: what was logged under the combined name
  else g=suggest(pe); // the plan exercise: its latest history, whichever variant it was
  const last=g.last;e.last=last?last.sets.map(s=>`${fmtW(s.w)||0}×${s.r}`).join(', '):'';e.sugg={guess:!!(g.guess&&g.w),w:g.w,k:g.k,inc:g.inc};
  e.sets.forEach((s,n)=>{if(s.done||s.ws==='m')return;const w=g.wAt?(g.wAt(n)||''):(g.w||'');s.w=w;s.sw=w;s.ws='s'});
  Store.save();if(typeof Live!=='undefined')Live.push();return true}
function altChips(e,j){const opts=altOptions(e);if(opts.length<2)return '';const cur=altKey(exNow(e));
  return `<div class="chips altchips" role="group" aria-label="${tA('alt.pick')}">${opts.map(n=>{const on=altKey(n)===cur;
    return `<button type="button" class="chip sm ${on?'on':''}" data-act="altChip" data-j="${j}" data-v="${esc(n)}" aria-pressed="${on}">${esc(I18N.exName(n))}</button>`}).join('')}</div>`}
VIEWS.alts=function({j}){const a=db().active,e=a&&a.exercises[+j];if(!e)return `<div class="card">${t('s.none')}</div>`;
  const cur=altKey(exNow(e)),custom=altCustom(e.name),v=altVariants(e.name),base=v.length?v:[e.name];
  const row=(n,mine)=>{const on=altKey(n)===cur;return `<div class="between altrow"><span class="grow">${esc(I18N.exName(n))}</span><span class="row" style="gap:6px">
    ${mine?`<button type="button" class="btn sm bad" data-act="altDel" data-j="${+j}" data-v="${esc(n)}" aria-label="${tA('alt.remove')}: ${esc(n)}">${t('alt.remove')}</button>`:''}
    <button type="button" class="btn sm ${on?'acc':''}" data-act="altUse" data-j="${+j}" data-v="${esc(n)}" aria-pressed="${on}">${on?t('alt.using'):t('alt.use')}</button></span></div>`};
  return `<h2 class="m0">${esc(I18N.exName(e.name))}</h2><div class="mut mt2">${t('alt.hint')}</div>
    <div class="card"><h3>${t('alt.plan')}</h3>${base.map(n=>row(n,false)).join('')}</div>
    <div class="card"><h3>${t('alt.custom')}</h3>${custom.map(n=>row(n,true)).join('')}
      <div class="row mt2"><label for="altNew" class="sr">${t('alt.custom')}</label><input id="altNew" class="grow" type="text" maxlength="${ALT_LEN}" autocomplete="off" enterkeyhint="done" placeholder="${tA('alt.addPh')}"><button type="button" class="btn acc" data-act="altAdd" data-j="${+j}">${t('alt.add')}</button></div></div>`};
TITLES.alts='alt.title';ROOT.alts='home';
ACT.altOpen=b=>go('alts',{j:+b.dataset.j});
ACT.altChip=b=>{const j=+b.dataset.j,e=db().active&&db().active.exercises[j];if(!e)return;const v=b.dataset.v||'';
  // tapping the chosen variant again goes back to the plan exercise
  applyAlt(j,altKey(exNow(e))===altKey(v)&&e.alt?'':v);render()};
ACT.altUse=b=>{if(applyAlt(+b.dataset.j,b.dataset.v||''))pop()};
ACT.altAdd=b=>{const j=+b.dataset.j,e=db().active&&db().active.exercises[j],inp=$('#altNew');if(!e||!inp)return;const n=cleanAlt(inp.value);
  if(!n){toast(t('alt.empty'));return}if(altOptions(e).some(x=>altKey(x)===altKey(n))||altKey(n)===altKey(e.name)){toast(t('alt.dup'));return}
  const l=altCustom(e.name);if(l.length>=ALT_MAX){toast(t('alt.full',{n:ALT_MAX}));return}saveAltCustom(e.name,l.concat(n));render()};
ACT.altDel=b=>{const j=+b.dataset.j,e=db().active&&db().active.exercises[j];if(!e)return;const n=b.dataset.v||'';
  saveAltCustom(e.name,altCustom(e.name).filter(x=>altKey(x)!==altKey(n)));if(e.alt&&altKey(e.alt)===altKey(n))applyAlt(j,'');render()};
