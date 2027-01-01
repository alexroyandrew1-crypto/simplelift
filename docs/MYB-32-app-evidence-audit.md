# MYB-32 App evidence audit (v1, Market Researcher, 2027-01-01)

Scope reviewed on branch `release/v52`: `generator.js` (plan rules), `library.js` (rest bank), `prebuilt-data.js`, `coach.js` + `worker/src/ai-safety.js` (weight suggestion, AI safety prompt), `worker/src/ai.js` (plan prompt), RPE code, warm-up reminder, `i18n.js` (EN strings), `worker/src/plan-blueprints.js`.

**Not covered yet:** per-exercise form cues in all 16 languages (only the EN `note` field and `g.*` strings checked), store listing/website/legal text (Lawyer sub-issue), worker chat prompts beyond `ai-safety.js` and `ai.js` RULES. Every DOI below was resolved via Crossref and the title matched. Whether a study's conclusion supports a given item is my reading of it; I did not re-read every paper in full.

Status: **OK** supported, **CAVEAT** supported but needs wording or a safety note, **GAP** no source or no control yet.

## Sources
- S1 ACSM Position Stand, Progression Models in Resistance Training for Healthy Adults, 2009. https://doi.org/10.1249/MSS.0b013e3181915670
- S2 Schoenfeld et al. 2017, Low- vs high-load training, strength and hypertrophy (meta-analysis). https://doi.org/10.1519/JSC.0000000000002200
- S3 Schoenfeld et al. 2017, Weekly volume and muscle mass (meta-analysis). https://doi.org/10.1080/02640414.2016.1210197
- S4 Schoenfeld et al. 2016, Training frequency and hypertrophy (meta-analysis). https://doi.org/10.1007/s40279-016-0543-8
- S5 Schoenfeld et al. 2016, Longer interset rest, strength and hypertrophy. https://doi.org/10.1519/jsc.0000000000001272
- S6 Grgic et al. 2017, Rest interval duration and muscular strength (review). https://doi.org/10.1007/s40279-017-0788-x
- S7 Grgic et al. 2018, Short vs long inter-set rest and hypertrophy (review). https://doi.org/10.1080/17461391.2017.1340524
- S8 Henselmans & Schoenfeld 2014, Inter-set rest and hypertrophy. https://doi.org/10.1007/s40279-014-0228-0
- S9 Helms et al. 2016, Repetitions-in-reserve RPE scale. https://doi.org/10.1519/SSC.0000000000000218
- S10 Zourdos et al. 2016, Resistance-training-specific RPE scale (RIR). https://doi.org/10.1519/JSC.0000000000001049
- S11 Fradkin et al. 2010, Warm-up and performance (meta-analysis). https://doi.org/10.1519/jsc.0b013e3181c643a0
- S12 Bell et al. 2023, Deloading in strength and physique sports, Delphi consensus. https://doi.org/10.1186/s40798-023-00633-0
- S13 Grgic et al. 2021, Training to failure vs non-failure. https://doi.org/10.1016/j.jshs.2021.01.007
- GAP: general physical-activity guidance and pre-participation screening (ACSM/AHA). Edition and link to be added once confirmed.

## Findings
| # | Item (where) | Status | Evidence / note | Suggested wording or action |
|---|---|---|---|---|
| 1 | Goal rep schemes: strength 3-4 sets of 4-10 at 90-180 s; muscle 3 sets of 6-15 at 60-120 s (`generator.js` scheme) | OK | S1 (heavier loads for strength, moderate for hypertrophy); S2 (hypertrophy is similar across a wide rep range when sets are hard) | Call these "general guidelines", not "optimal". |
| 2 | Rest defaults: heavy compounds 150-210 s, accessories 45-90 s (`library.js` REST_BY_NAME) | OK | S5, S6: longer rest (about 2-3+ min) gives equal or better strength and hypertrophy on compounds. S7, S8: shorter rest can still build muscle on isolation work. | Keep. Note in Help that rest is adjustable. |
| 3 | "Fat loss" / endurance scheme, 12-15 reps, 45-75 s rest, plan goal "lose" with fire emoji (`generator.js`, `prebuilt-data.js`) | CAVEAT | Supported as a higher-rep, shorter-rest muscular-endurance style (S1). Not shown as a fat-loss method, and lifting does not remove fat from the worked area. | Relabel to "Lean / higher-rep" or "General fitness". Never say it burns fat or gives results. If a fat-loss label stays, a source is needed (GAP). |
| 4 | Weight suggestion after 2 straight sessions hitting every set at the top of the rep range (`coach.js` cnWeightCandidates) | OK | S1 "2-for-2" rule: raise load 2-10% when the lifter beats the target by 1-2 reps over two sessions. | Keep. |
| 5 | Increment caps: +5 lb / 2.5 kg upper, +10 lb / 5 kg lower, at most 5% of load (`ai-safety.js` asMaxIncrease, `coach.js` cnStep) | OK / usability | Conservative and within S1's 2-10%. But 5% of a light load is smaller than real plate steps (45 lb bar: 2.25 lb), so a suggestion may be unloadable. | Engineering: if the capped step is below the smallest plate step, say "stay at this weight" instead of showing an odd number. |
| 6 | Optional RPE, 6-10 in 0.5 steps (`app-shell.js` RPE_VALUES) | CAVEAT | RIR-based RPE is validated for resistance training (S9, S10), but accuracy is lower for beginners. The app shows no definition. | Add: "RPE 10 = no reps left, RPE 8 = about 2 reps left. Estimates improve with practice." |
| 7 | Warm-up reminder "Start each session warmed up" (`wu.tip`) | OK | S11: warm-up improves performance in most studies. An injury-prevention benefit is not firmly shown. | Keep the performance framing. Do not say warm-up prevents injury. |
| 8 | Superset note on plans of 30 min or less, "no rest between" (`generator.js`) | CAVEAT / GAP | The generator pairs by list position, not by muscle, so competing pairs are possible. I have no verified source for it. | Engineering: pair only non-competing muscles, else keep the rest. Research follow-up for a source. |
| 9 | Plank "Seconds, not reps", 30-60 s (`g.plank`) | OK | Time-based core holds are standard practice; the range is a convention, not a trial result. | Call it a "starting target". |
| 10 | Active recovery "Easy effort. Add a 20-30 min walk or bike." (`g.easy`) | CAVEAT | A light-activity suggestion is reasonable. Claims it speeds recovery are mixed. | Keep as a suggestion. Avoid "boosts recovery". |
| 11 | Split layouts, PPL 3-6 days, 7-day plan with one active-recovery day (`generator.js` WEEK, plan-blueprints) | OK | S4: hitting a muscle twice a week is at least as good as once. S3: weekly volume matters. 3-day PPL gives 1x per muscle: fine, not superior. | Describe 3-day PPL as a simple starting point. |
| 12 | Session sizes up to 120 min, 10 exercises x 4 sets (`generator.js` SIZE) | CAVEAT | S3: more weekly sets tend to give more growth up to a point. Very high volume for beginners is not supported. Beginners already get one set fewer. | Show a "start smaller" hint to beginners who pick 105 or 120 min. |
| 13 | AI safety prompt: gradual increases, no promised results, refer pain/injury/medical to a doctor, no diet or supplement advice (`ai-safety.js` AS_PROMPT) | OK | Conservative and the right pattern. | Keep. Extend per #15. |
| 14 | AI plan prompt rest: "heavy compounds 120-240, accessories 45-90" (`ai.js` RULES) | OK | Matches #1-2 (S5, S6). | Keep. |
| 15 | AI report and chat free text (e.g. "Do I need a deload?", "Am I progressing well?") | GAP | Only weight increases and health keywords are constrained. Nothing makes the model cite a vetted source or say "I don't know". Deload evidence is expert consensus, not trials (S12). | Add to system prompts: answer only from the user's logged data and a vetted facts list, say "not enough data / I don't know" otherwise, and describe deloads as "commonly used, evidence is limited". Ban: injury prevention, fat loss or spot reduction, guaranteed results, "optimal", "proven". |
| 16 | Coach notes ("Volume up X%", PR notes, "Every session adds up.") | OK | Computed from the user's own log, not scientific claims. | Keep. |
| 17 | AI plan exercise `note` cues ("short cue", model-written) | GAP | Free-form cues are unvetted. | Use a vetted, sourced cue bank and restrict the model to it. Follow-up task for Research. |
| 18 | Store short description (`docs/store-listing.md`) | OK / CAVEAT | No health claim found. Avoid "stronger/bigger in X weeks". | Lawyer to confirm. |

## Summary
No item found to be false. Biggest risks: #3 (fat-loss framing), #15 and #17 (model output not constrained to evidence), #6 (RPE undefined).

## Next actions
1. Lawyer sub-issue: review #3, #6, #7, #10, #18 wording and disclaimers.
2. Founding Engineer, after approval: wording fixes #3, #6, #7, #10; plate-step guard #5; beginner hint #12; superset pairing #8; prompt constraints #15. No merge or deploy without Alex.
3. Research follow-up: vetted cue bank (#17), sources for #8 and #3.
