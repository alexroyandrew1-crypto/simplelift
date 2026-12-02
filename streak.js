// Day-streak logic for the Progress tab (v47). Pure functions, no DOM, no new stored data.
//
// Why the old weekly streak was inaccurate:
// It counted a week as "on" if it had at least one workout, and kept last week's run
// alive until the current week ended. One session a week looked like a multi-week streak,
// and a mid-week gap never showed. Rest days and missed days looked the same (empty circles).
//
// Rule (documented for the owner):
// The streak is consecutive calendar days in the user's local timezone.
//   - A day with a logged workout continues the streak (green check on the Mo–Su row).
//   - A past day with no workout can be a rest day, which also continues the streak
//     (blue circle labelled Rest). Each period allows up to 2 rest days; a 3rd or later
//     off-day in that period is a miss, breaks the streak, and stays an empty circle.
//   - Today with no workout yet is pending: it does not break the streak, does not use
//     a rest, is not counted in the length, and stays an empty circle with the today ring.
//   - Days before the first logged workout, and future days, stay empty.
//
// Periods — week-based vs rotation, from the active plan:
// Generated plans always have exactly 7 days, one Mon–Sun slot, often named
// "Monday · Push" / "Tuesday · Rest" (see generator.js WEEK). Any plan with 0 or 7 days
// is treated as week-based: the period is the calendar week (Monday–Sunday), and the
// 2-rest allowance resets each Monday.
// Any other length is a rotation (the plan's `next` pointer walks plan.days and wraps).
// The period is `plan.days.length` calendar days, anchored at the local day of the first
// logged workout, and the 2-rest allowance resets when that cycle restarts.
// No plan (or a plan with no days) uses the week-based rule.
//
// Best is the longest run of workout + counted-rest days in the log. Current is the run
// ending today (if already trained) or yesterday (if today is still pending).
'use strict';
const PG_REST_ALLOW=2;
const pgMonday=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()};
const pgDayStart=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);return d.getTime()};
const pgAddDays=(ts,n)=>{const d=new Date(ts);d.setDate(d.getDate()+n);d.setHours(0,0,0,0);return d.getTime()};
const pgDaysBetween=(a,b)=>Math.round((pgDayStart(b)-pgDayStart(a))/864e5);
function pgPlanKind(plan){
  const n=plan&&Array.isArray(plan.days)?plan.days.length:0;
  if(n===0||n===7)return{weekBased:true,cycle:7};
  return{weekBased:false,cycle:n}}
function pgPeriodId(dayStart,kind,anchor){
  if(kind.weekBased)return pgMonday(dayStart);
  const cycle=Math.max(1,kind.cycle|0);
  return Math.floor(pgDaysBetween(anchor,dayStart)/cycle)}
function pgDayStreak(history,plan,now){
  const kind=pgPlanKind(plan),today=pgDayStart(now||Date.now()),workoutDays=new Set();
  for(const w of history||[]){if(w&&w.date)workoutDays.add(pgDayStart(w.date))}
  const firsts=[...workoutDays].sort((a,b)=>a-b);
  const dotsFor=()=>{const mon=pgMonday(today),out=[];for(let i=0;i<7;i++)out.push('');return{streak:0,best:0,dots:out,kind,allow:PG_REST_ALLOW,today:(new Date(today).getDay()+6)%7,mon}};
  if(!firsts.length)return dotsFor();
  const first=firsts[0],anchor=first,mark=new Map(),offByPeriod=new Map();
  for(let d=first;d<=today;d=pgAddDays(d,1)){
    if(workoutDays.has(d)){mark.set(d,'w');continue}
    if(d===today){mark.set(d,'p');continue}
    const pid=pgPeriodId(d,kind,anchor);
    if(!offByPeriod.has(pid))offByPeriod.set(pid,[]);
    offByPeriod.get(pid).push(d)}
  offByPeriod.forEach(list=>list.forEach((d,i)=>mark.set(d,i<PG_REST_ALLOW?'r':'m')));
  let best=0,run=0,cur=0;
  const end=mark.get(today)==='p'?pgAddDays(today,-1):today;
  if(end>=first){
    for(let d=first;d<=end;d=pgAddDays(d,1)){
      const m=mark.get(d);
      if(m==='w'||m==='r'){run++;if(run>best)best=run;if(d===end)cur=run}
      else run=0}}
  const mon=pgMonday(today),dots=[];
  for(let i=0;i<7;i++){const m=mark.get(pgAddDays(mon,i));dots.push(m==='w'?'w':m==='r'?'r':'')}
  return{streak:cur,best,dots,kind,allow:PG_REST_ALLOW,today:(new Date(today).getDay()+6)%7,mon,first}}
if(typeof module!=='undefined'&&module.exports){
  module.exports={PG_REST_ALLOW,pgMonday,pgDayStart,pgAddDays,pgDaysBetween,pgPlanKind,pgPeriodId,pgDayStreak}}
