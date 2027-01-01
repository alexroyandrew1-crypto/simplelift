# MYB-32 follow-up (MYB-52): vetted cue bank and sources for audit #3, #8, #17
Market Researcher, 2027-01-01. INTERNAL DRAFT. Every DOI below resolved via Crossref (title and first author matched). For papers marked "abstract read" I also read the PubMed abstract. I did NOT read full texts, and I could not open the NSCA textbook, so no textbook-only cue is marked usable.

## 1. Cue bank (audit #17)
Rule for the Engineer: the AI `note` field may only use a "usable" cue below, word for word, for the listed exercises, and otherwise must return "". Framing: a cue is a general tip, never "prevents injury" or "safe".

| Exercises (`library.js`) | Usable cue (exact) | Source | Basis |
|---|---|---|---|
| Barbell Back Squat, Front Squat, Goblet Squat, Bodyweight Squat | "Let your knees move forward in line with your toes." | Fry 2003, https://doi.org/10.1519/1533-4287(2003)017<0629:eokpoh>2.0.co;2 (abstract read) | Blocking the knees from passing the toes shifted torque from the knees to the hips and leaned the trunk forward (n=7, bodyweight load). Supports "not forbidden", not "required". |
| Same four squats | "Squat to a depth you can control." | Hartmann 2013, https://doi.org/10.1007/s40279-013-0073-6 (abstract read) | Review: concerns that deep squats harm healthy knees or spine are "unfounded" per the authors. Says nothing on individual mobility. |
| Incline Barbell Bench Press, Incline Dumbbell Press | "A steeper bench shifts more work to the upper chest and shoulders." (fact, not a form cue) | Trebs 2010, https://doi.org/10.1519/JSC.0b013e3181ddfae7 (abstract read) | n=15 men: upper-chest (clavicular) activation higher at 44 and 56 degrees than flat. |
| Pull-Up, Chin-Up | "A chin-up (palms facing you) works the biceps and chest more than a pull-up." (fact, not a form cue) | Youdas 2010, https://doi.org/10.1519/JSC.0b013e3181f1598c (abstract read, partly: text was cut after the biceps/pectoralis sentence) | EMG, 25 adults. Human to confirm direction from the full abstract before shipping. |

**Not usable (no source I could verify): every other exercise and cue**, including bench bar path, scapular retraction, "ribs down", "flat back", "elbows pinned", "chest to bar", hip-hinge cues for deadlifts/RDLs, and all core, calf, glute, curl and machine cues. "Use a weight you can move with control" is also not listed: ACSM 2009 (https://doi.org/10.1249/MSS.0b013e3181915670, cited in the MYB-32 audit) is the likely source, but I have not confirmed the sentence.
MYB-31 lists NSCA textbook support for many cues, but I could not open the book to confirm page and wording, and its PubMed links are search links, not verified papers. To make any usable: a human opens NSCA *Essentials of Strength Training and Conditioning* (4th ed., Haff & Triplett 2016), technique chapter, and records edition, page and sentence.
Fallback where no cue is usable: show the exercise name only. Never let the model write a cue.

## 2. Superset pairing (audit #8): source found
- Zhang et al. 2025, Sports Medicine, systematic review and meta-analysis, 19 studies, 313 participants. https://doi.org/10.1007/s40279-025-02176-8 (abstract read). Supersets vs traditional sets gave similar total reps and volume load in a shorter session, higher perceived exertion, and similar strength and hypertrophy gains. Agonist-antagonist pairs allowed more reps than traditional sets; same-muscle ("similar biomechanical") pairs gave less volume load.
- Robbins 2010, J Strength Cond Res, brief review of agonist-antagonist paired sets. https://doi.org/10.1519/jsc.0b013e3181f00bfc (title and DOI verified; no abstract available, not read).
- Allowed wording: "Supersets save time. Pair exercises that work different muscles (for example biceps with triceps)." Not allowed: "better results", "burns more fat", "builds more muscle".
- Action for the Engineer: pair only opposing or unrelated muscle groups (push with pull, upper with lower); otherwise keep normal rest. Supersets raise perceived effort, so say so.
- Not found: evidence for a specific pairing beyond agonist-antagonist vs same-muscle, or that supersets suit beginners.

## 3. Fat-loss framing (audit #3): no source supports it
- Willis 2012, randomized trial, 119 overweight adults, 8 months. https://doi.org/10.1152/japplphysiol.01370.2011 (abstract read). Aerobic training reduced fat mass more than resistance training alone; resistance training increased lean mass more.
- Vispute 2011, RCT, 24 adults, 6 weeks of abdominal exercise. https://doi.org/10.1519/jsc.0b013e3181fb4a46 (abstract read). No effect on abdominal fat or body composition; muscular endurance improved. Supports "no spot reduction" (small, short study).
- ACSM weight-loss position stand, Donnelly 2009. https://doi.org/10.1249/mss.0b013e3181949333 (DOI and title verified; abstract not read).
- Conclusion: **no usable source for a fat-loss claim from this 12-15 rep lifting scheme.** Confirms audit #3 and MYB-37 L1: rename to "Lean / higher reps" or "General fitness"; remove "burn", "Lose fat" and the fire emoji. Allowed: "Higher reps, shorter rest: builds muscular endurance." Not allowed: anything implying fat loss from the workouts or from a body area.

## 4. General physical-activity and pre-participation source (audit GAP)
- Riebe et al. 2015, Updating ACSM's Recommendations for Exercise Preparticipation Health Screening, Med Sci Sports Exerc. https://doi.org/10.1249/mss.0000000000000664 (DOI and title verified; abstract not read). A 2016 record with the same title also exists (10.1249/mss.0000000000000851), likely a reprint; cite the 2015 one.
- Garber et al. 2011, ACSM Position Stand, quantity and quality of exercise in adults. https://doi.org/10.1249/mss.0b013e318213fefb (title verified; abstract not read).
- Warburton et al. 2011, consensus document on risk assessment and clearance (PAR-Q+ basis). https://doi.org/10.1139/h11-060 (title verified; abstract not read).
- Use: one line such as "Talk to a doctor before starting if you have a health condition or symptoms, or are unsure", with these as background. A WHO 2020 guideline DOI was not confirmed this run, so it is omitted.
- Not verified: the screening thresholds in Riebe 2015. Do not state any threshold in the app.

## Caveats
- Small EMG and kinetics samples (n=7 to 25, mostly young men); none measure injury outcomes.
- Abstracts only. Lawyer reviews wording before it ships (MYB-37).
