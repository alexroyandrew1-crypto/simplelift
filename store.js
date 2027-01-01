// Data layer. Everything goes through Store so accounts/cloud sync can replace localStorage later
// (e.g. swap load()/save() for API calls and keep the same shape).
const Store=(()=>{
  const KEY='simplelift_v1';
  const blank=()=>({version:1,settings:{units:'lb'},plans:[],activePlanId:null,history:[],active:null});
  let db;
  // v50: plans no longer have scheduled cardio days. An older plan (or a synced one) with day.cardio loads as a rest day; logged cardio history is untouched.
  function noCardioDays(d){(d&&d.plans||[]).forEach(p=>(p&&p.days||[]).forEach(x=>{if(!x)return;if(x.cardio){x.rest=true;x.exercises=[];if(/cardio/i.test(x.name||''))x.name=String(x.name).replace(/cardio[^·\-–]*/i,'Rest').trim()}delete x.cardio;delete x.cardioType;delete x.cardioMin}));return d}
  // Appearance update: background presets and photo backgrounds are gone. Everyone gets the default dark blue
  // gradient (or the light theme). Drop the old settings.bg and the stored photo on load, import and sync.
  function dropBg(d){if(d&&d.settings&&typeof d.settings==='object')delete d.settings.bg;if(d&&typeof d==='object')delete d.bgImage;
    try{localStorage.removeItem('simplelift_bg_img')}catch(e){}return d}
  function load(){let hadBg=false;try{const raw=JSON.parse(localStorage.getItem(KEY));hadBg=!!(raw&&((raw.settings&&'bg' in raw.settings)||'bgImage' in raw))}catch(e){}
    try{db=dropBg(noCardioDays(Object.assign(blank(),JSON.parse(localStorage.getItem(KEY))||{})))}catch(e){db=blank()}
    if(hadBg){try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){}}
    // lb is the default; only an explicit tap on the Settings unit toggle (unitsChosen) keeps kg
    if(!db.settings||typeof db.settings!=='object')db.settings={};if(!db.settings.unitsChosen)db.settings.units='lb';return db}
  function save(quiet){if(!quiet)db.updatedAt=Date.now();localStorage.setItem(KEY,JSON.stringify(db));if(!quiet&&typeof onStoreSave==='function')onStoreSave()}
  const tomb=id=>{db.deleted=(db.deleted||[]);db.deleted.push(id);if(db.deleted.length>2000)db.deleted=db.deleted.slice(-2000)};
  const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  load();
  return{
    uid,get db(){return db},save,
    activePlan(){return db.plans.find(p=>p.id===db.activePlanId)||null},
    plan(id){return db.plans.find(p=>p.id===id)},
    upsertPlan(p){const i=db.plans.findIndex(x=>x.id===p.id);if(i<0)db.plans.push(p);else db.plans[i]=p;if(!db.activePlanId)db.activePlanId=p.id;save()},
    deletePlan(id){tomb(id);db.plans=db.plans.filter(p=>p.id!==id);if(db.activePlanId===id)db.activePlanId=db.plans[0]?.id||null;save()},
    setActive(id){db.activePlanId=id;save()},
    addHistory(w){if(w&&db.history.some(h=>h.id===w.id))return;db.history.push(w);save()},
    deleteHistory(id){tomb(id);db.history=db.history.filter(h=>h.id!==id);save()},
    lastFor(name,oldId,exact){const k=name.toLowerCase();const h=db.history.slice().sort((a,b)=>b.date-a.date);for(const w of h){const e=w.exercises.find(x=>x.name.toLowerCase()===k||(!exact&&x.base&&String(x.base).toLowerCase()===k)||(oldId&&x.oldId===oldId));if(e)return e}return null},
    exportJSON(){const o=Object.assign({},db);if(o.settings){o.settings=Object.assign({},o.settings);delete o.settings.bg}return JSON.stringify(o,null,2)},
    importJSON(t){const d=JSON.parse(t);if(!d||!Array.isArray(d.plans)||!Array.isArray(d.history))throw new Error('Not a My Bench Pad backup');dropBg(d);db=dropBg(noCardioDays(Object.assign(blank(),d)));save()},
    replace(d){const keepUnits=db.settings;db=dropBg(noCardioDays(Object.assign(blank(),d)));if(!db.settings||typeof db.settings!=='object')db.settings=keepUnits;if(!db.settings.unitsChosen)db.settings.units='lb';save(true)},
    reset(){localStorage.removeItem(KEY);load()},
    // Erase everything but remember every id as deleted, with a fresh timestamp, so the next sync clears the cloud copy too
    // (the server merge unions plans/history by id and drops tombstoned ids; a plain reset would be pulled back).
    wipeEverywhere(){const del=[...new Set([...(db.deleted||[]),...db.plans.map(p=>p.id),...db.history.map(h=>h.id)])].slice(-2000);
      localStorage.removeItem(KEY);load();db.deleted=del;save()}
  };
})();
