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
//     (blue circle labelled Rest). Each period allows as many rest days as the active
//     plan gives (see below). One more off-day than that in the period is a miss, breaks
//     the streak, and stays an empty circle. The allowance is never negative.
//   - Today with no workout yet is pending: it does not break the streak, does not use
//     a rest, is not counted in the length, and stays an empty circle with the today ring.
//   - Days before the first logged workout, and future days, stay empty.
//
// How rest / off days are read from a plan:
// A plan day is a rest day when `day.rest` is true (empty `exercises`). That flag is set
// by the editor's Rest toggle (`toggleRest` / `addRest`) and by the generator: a 7-day
// Mon–Sun template inserts `rest: true` slots from the WEEK pattern in generator.js
// (e.g. a 5-day plan is WWWRWWR, two rest days; a 3-day plan is WRWRWRR, four).
// A training day is any day with `rest` not set (`!day.rest`), including an "active
// recovery" day on a 7-day generated plan, which is a light workout, not a rest.
//
// Periods and the allowance — week-based vs rotation:
// Generated plans always have exactly 7 days, one Mon–Sun slot, often named
// "Monday · Push" / "Tuesday · Rest". Any plan with 0 or 7 days is week-based: the
// period is the calendar week (Monday–Sunday), and the allowance is
// (7 − training days in the plan), e.g. 5-day → 2, 4-day → 3, 6-day → 1, 2-day → 5.
// It resets each Monday. No plan (or a plan with no days) uses the week-based rule
// and the same default as the weekly goal (3 training days), so the allowance is 4.
// Any other length is a rotation (the plan's `next` pointer walks plan.days and wraps).
// The period is `plan.days.length` calendar days, anchored at the local day of the first
// logged workout, and the allowance is the number of `rest: true` days in that cycle.
// If the cycle has no explicit rest days, it is (cycle length − training days), which
// is 0 when every slot is a workout. The allowance resets when the cycle restarts.
//
// Best is the longest run of workout + counted-rest days in the log. Current is the run
// ending today (if already trained) or yesterday (if today is still pending).
//
// v48 cardio (owner rules, Dec 2026):
//   - Cardio logs are history entries with kind 'cardio' (they sync with the rest of history).
//   - A day with a logged workout OR logged cardio is active: green check. It never uses a rest.
//   - A day with BOTH a workout and cardio is a gold check ('g').
//   - The rest allowance counts lifting days only: a cardio day (`day.cardio`) is not a
//     lifting day, so its slot is part of the allowance. A scheduled cardio day with nothing
//     logged is an off day like any other: it uses a rest if one is left, otherwise it is a
//     miss and breaks the streak (the same as a skipped workout).
//   - plan.schedule 'week' forces the calendar-week rule and 'rotate' forces the rotation
//     rule; without it the old rule (0 or 7 days = week) applies, so old plans are unchanged.
// Dots: 'w' workout, 'c' cardio only, 'g' workout + cardio, 'r' rest, '' empty.
'use strict';
const pgMonday=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()};
const pgDayStart=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);return d.getTime()};
const pgAddDays=(ts,n)=>{const d=new Date(ts);d.setDate(d.getDate()+n);d.setHours(0,0,0,0);return d.getTime()};
const pgDaysBetween=(a,b)=>Math.round((pgDayStart(b)-pgDayStart(a))/864e5);
// A lifting day: not rest and not cardio. Cardio days and rest days both feed the allowance.
const pgLiftDay=d=>!!d&&!d.rest&&!d.cardio;
function pgPlanKind(plan){
  const days=plan&&Array.isArray(plan.days)?plan.days:[],n=days.length,sch=plan&&plan.schedule;
  const work=days.filter(pgLiftDay).length;
  const weekBased=sch==='week'?true:sch==='rotate'&&n>0?false:(n===0||n===7),cycle=weekBased?7:n;
  // (cycle - lifting days) is the old "rest: true count" when every non-lifting slot is flagged, and the old fallback otherwise
  const allow=weekBased?Math.max(0,7-(n===0?3:Math.min(7,work))):Math.max(0,cycle-work);
  return{weekBased,cycle,allow}}
const pgIsCardio=w=>!!w&&w.kind==='cardio';
// v49 (owner rule, Dec 2026): for streak purposes a workout counts on the local day it was STARTED, not the day it was
// finished (a workout started late on day D and finished after midnight counts as day D). Finished workouts saved from
// v49 on carry `started` (ms, copied from the active session's `started`). Older entries have no `started`, and watch
// results logged straight to history have no session start, so they fall back to `date` (the finish/log time).
// A `started` after `date` (clock change) or not a positive number is ignored.
function pgStreakTs(w){
  const st=w&&+w.started,d=w&&+w.date;
  return st>0&&Number.isFinite(st)&&!(d>0&&st>d)?st:w?w.date:0}
const pgRestAllow=plan=>pgPlanKind(plan).allow;
function pgPeriodId(dayStart,kind,anchor){
  if(kind.weekBased)return pgMonday(dayStart);
  const cycle=Math.max(1,kind.cycle|0);
  return Math.floor(pgDaysBetween(anchor,dayStart)/cycle)}
function pgDayStreak(history,plan,now){
  const kind=pgPlanKind(plan),allow=kind.allow,today=pgDayStart(now||Date.now()),workoutDays=new Set(),cardioDays=new Set(),activeDays=new Set();
  for(const w of history||[]){if(!w||!w.date)continue;const d=pgDayStart(pgStreakTs(w));(pgIsCardio(w)?cardioDays:workoutDays).add(d);activeDays.add(d)}
  const firsts=[...activeDays].sort((a,b)=>a-b);
  const dotsFor=()=>{const mon=pgMonday(today),out=[];for(let i=0;i<7;i++)out.push('');return{streak:0,best:0,dots:out,kind,allow,today:(new Date(today).getDay()+6)%7,mon}};
  if(!firsts.length)return dotsFor();
  const first=firsts[0],anchor=first,mark=new Map(),offByPeriod=new Map();
  for(let d=first;d<=today;d=pgAddDays(d,1)){
    if(activeDays.has(d)){const w=workoutDays.has(d),c=cardioDays.has(d);mark.set(d,w&&c?'g':w?'w':'c');continue}
    if(d===today){mark.set(d,'p');continue}
    const pid=pgPeriodId(d,kind,anchor);
    if(!offByPeriod.has(pid))offByPeriod.set(pid,[]);
    offByPeriod.get(pid).push(d)}
  offByPeriod.forEach(list=>list.forEach((d,i)=>mark.set(d,i<allow?'r':'m')));
  let best=0,run=0,cur=0;
  const end=mark.get(today)==='p'?pgAddDays(today,-1):today;
  if(end>=first){
    for(let d=first;d<=end;d=pgAddDays(d,1)){
      const m=mark.get(d);
      if(m==='w'||m==='c'||m==='g'||m==='r'){run++;if(run>best)best=run;if(d===end)cur=run}
      else run=0}}
  const mon=pgMonday(today),dots=[];
  for(let i=0;i<7;i++){const m=mark.get(pgAddDays(mon,i));dots.push(m==='w'||m==='c'||m==='g'||m==='r'?m:'')}
  return{streak:cur,best,dots,kind,allow,today:(new Date(today).getDay()+6)%7,mon,first}}
if(typeof module!=='undefined'&&module.exports){
  module.exports={pgStreakTs,pgLiftDay,pgIsCardio,pgMonday,pgDayStart,pgAddDays,pgDaysBetween,pgPlanKind,pgRestAllow,pgPeriodId,pgDayStreak}}
