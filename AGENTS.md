# My Bench Pad

My Bench Pad is a free workout log. This repository is the static progressive web app plus the watch apps that talk to it. The PWA has no build step and no bundler. GitHub Pages publishes the `main` branch root with the legacy Jekyll build (`https://alexroyandrew1-crypto.github.io/simplelift/`).

Do not merge to `main`, deploy, or upload a store build without the owner's review. Pages deploys from `main`. That includes `wrangler deploy`, the Play Store / APK, and the Connect IQ store. Open a pull request and stop.

## Parts

### PWA (this repo, site root)

Vanilla JavaScript, one HTML shell, and one stylesheet. Since v45 the look is "Theme B": a fixed purple-to-blue gradient layer (`body::before`, `--grad`) with dark tinted glass cards (`--card`), opaque surfaces for sheets, toasts and menus (`--surf`, `--surf2`), and the green primary gradient. Only the header, the tab dock and the first-run panel blur; `html.lite` (set in `app-shell.js` on phones with 3 GB or less, 4 cores or fewer, or reduced transparency) turns the blur off. Scripts are classic globals, not ES modules. `app.js` is split by area into `app-shell.js`, `app-views.js`, `app-workout.js`, `app-session.js`, `app-actions.js`, and `app-boot.js`, loaded in that order from `index.html`. They stay classic scripts because `live.js` and `sync.js` call the same globals and there is no bundler. Data stays in `localStorage` (`simplelift_v1`) through `Store` in `store.js`. The app works offline.

The service worker in `sw.js` precaches the shell (`C`, currently `simplelift-v50`) and keeps OCR files in a separate cache (`simplelift-ocr-1`). `APP_VERSION` in `config.js` is `49` and must stay in step with `C`. `delete.html` is the account-deletion page and is in that precache list.

English strings live in `i18n.js`. The other languages are `lang-es.js`, `lang-fr.js`, `lang-de.js`, `lang-pt.js`, `lang-it.js`, `lang-nl.js`, `lang-ru.js`, `lang-tr.js`, `lang-pl.js`, `lang-zh.js`, `lang-ja.js`, `lang-ko.js`, `lang-ar.js`, `lang-hi.js`, and `lang-id.js`. Arabic is RTL.

applinks.js (v50) holds the Settings rows Rate My Bench Pad (Android: Play in-app review via the wrapper plugin, else the Play Store app link, else the https Play page; web: the https page; button only, no automatic prompt) and Share My Bench Pad (native share sheet, else navigator.share, else copy the Play link with a toast), plus the Android hardware Back handler: with a backButton listener registered, Capacitor gives every Back press to the page, so it repeats the old behaviour (open sheet: ignored; keypad open: closed; otherwise in-app Back) except on the main screen (root tab, empty stack), where it asks Exit My Bench Pad? and Exit calls App.exitApp(). An in-progress workout is saved on every change, and the question says so. Needs the App, Share and in-app-review plugins in the wrapper. Test: test/app-links.mjs. `restalert.js` (v42, native scheduling v50) hands the rest end to the wrapper's Capacitor LocalNotifications plugin as soon as a rest starts (cancelled in-app just before the end), or to the service worker while the page is hidden, so rest still alerts with the app closed; see `docs/REST-ALERTS.md` for the flow and the iPhone/Android limits. `pins.js` is the Pinned sets card on Progress (the tab was History until v45) and its exercise page (`settings.pins`). `progress.js` builds the rest of the Progress tab from `db().history` only (week summary with the plan's training days as the weekly goal and a day streak from `streak.js`: rest days allowed per calendar week, or per rotation cycle, come from the active plan, personal records with an est. 1RM, the 8-week trend chart; no new stored data). `keepawake.js` keeps the screen on while a workout is open (`settings.keepAwake`, default on): the Screen Wake Lock API on the web, and the wrapper's `KeepAwake` plugin (`capacitor/keep-awake`, `FLAG_KEEP_SCREEN_ON`) in the Android app. `alts.js` is the exercise variant chips ("A or B") and the Alternate page (`settings.exAlts`); the logged exercise is the variant done, with `base` = the plan name. Sets may carry an optional `note` (max 140 characters, always escaped). None of these change the watch formats.

`errors.js` keeps a local ring buffer of `window.onerror` and `unhandledrejection`, shown and exported from Settings. Since v44 it uploads nothing (`Errors.upload=false`); the `/errors` route in `docs/ERRORS.md` is not implemented, and Play Data safety says crash logs are not collected. No third-party tracker.

**Watch switch (v49).** `WATCH_ENABLED` in `config.js` is `false`: every watch entry point is hidden in the phone app (Settings > Devices, Pair a watch, watch settings, the workout menu's pair row, the welcome row, the link status line, the strings that mention a watch use their `.nw` variants via `tw()`), the old `pair` / `watch` / `watchSettings` routes redirect to Settings, and `live.js` / `sync.js` start no Wear or Garmin listener, live polling or watch code upload. All watch code and translations stay in place; set the flag to `true` to bring it back. Browser tests that cover the dormant watch code serve `config.js` with the flag on (`pipeFile` in `test/browser-env.mjs`); `test/watch-hidden.mjs` checks the shipped flag-off app.

**Weight keypad (v49).** `keypad.js` opens a bottom keypad from a set's weight box (`inputmode="none"`, so no phone keyboard). Default tab `123` (number pad); `Plates` shows a barbell sleeve with plate buttons (lb 45/35/25/10/5/2.5, kg 25/20/15/10/5/2.5), a `Bar` pill (lb 45→35→25→15→0, kg 20→15→10→0, remembered per exercise in `simplelift_bars`) and a `×2`/`×1` pill. Every tap writes the real input and fires its normal `input` event, so saving and copy-down are unchanged. Styles at the end of `style.css` (`#slkp`, opaque `--surf`), strings `kp.*`, test `test/keypad.mjs`.

Run the site locally with `python3 -m http.server 8000`.

### Tests

`npm test` runs, in order:

- `node --test worker/watch-settings.test.mjs test/streak.mjs` (no browser; day-streak rules)
- `node test/live-snap.mjs` (snapshot rules, including exact kilogram weights)
- `node test/errors.mjs` (the local error log)
- `node test/session-persist.mjs` (Puppeteer)
- `node test/check-mode.mjs` (Puppeteer)
- `node test/watch-settings-ui.mjs` (Puppeteer)
- `node test/pair-entry.mjs` (Puppeteer)
- `node test/rest-alert-sw.mjs` (service worker rest alert, no browser)
- `node test/timer-notes.mjs` (Puppeteer: background rest alert and per-set notes)
- `node test/pins.mjs` (Puppeteer: Pinned sets on Progress)
- `node test/alts.mjs` (Puppeteer: exercise variants and alternates)
- `node test/no-dupes.mjs`
- `node test/play-fixes.mjs` (v44 Play policy fixes: AI Report link, no PayPal link in the Android app, developer name in the privacy policy, error log not uploaded)
- `node test/progress.mjs` (v45 Progress tab, 15 translations of its strings, keep-screen-awake incl. the Android plugin path)
- `node test/theme-b.mjs` (v45 Theme B: the first-run welcome, gradient + glass theme, WCAG AA text on the brightest gradient corner, the `html.lite` no-blur fallback, opaque sheets and toasts, all 16 languages at 360 px)

The Puppeteer files need `puppeteer-core` and Chrome (`CHROME`, or `/usr/local/bin/google-chrome`).

Wear OS unit tests: `cd wear && ./gradlew :app:testDebugUnitTest`.

There is no Monkey C test runner in this repo. Garmin snapshot behaviour is covered by the phone and Wear tests plus review of `garmin/source/LiftModel.mc`.

### Android wrapper

A separate Android APK wraps this PWA. It is not in this repository. Do not add Gradle files for that wrapper, manifests, or signing config here. `capacitor/garmin-link` is the optional Capacitor plugin that wrapper includes. `capacitor/keep-awake/KeepAwakePlugin.java` is a one-class plugin the wrapper copies into its app module and registers in `MainActivity` (see its README); without it `keepawake.js` falls back to the Wake Lock API. `live.js` calls `Capacitor.Plugins.GarminLink` when the plugin is present (live snapshots, watch settings, and pairing over Garmin Bluetooth and the Wear OS data layer). In the browser the plugin is missing and the phone uses the server. Use `isNativeApp()` (app-shell.js) to tell the wrapper from the website; the PayPal donate link is hidden in the wrapper (Play payments policy). A web change that the wrapper loads still has to follow the service-worker and translation rules below.

### Cloudflare Workers + D1 API

Optional accounts and sync. `API_URL` in `config.js` points at the public Worker. With an empty `API_URL` the client never contacts a server. `localStorage` stays the source of truth, including while offline.

`worker/` is the Cloudflare Worker source (`src/index.js` and the modules it imports). It is not deployed from a pull request. Do not put Worker secrets, D1 credentials, or API keys in this repo. `wrangler.toml` may contain the public database id; that id is not a secret. The client already ships the public Worker URL, the PayPal donate link, and the support email. Do not add new ones.

The account backup is still one JSON blob per user, re-uploaded on each change, with tombstones capped at 2000 in `store.js`. The replacement is planned in `docs/SYNC-REDESIGN.md` and is not built yet.

### Watches in this repo

Both watch apps live here. They are not a separate checkout.

- `garmin/` is the Connect IQ app (Monkey C) for the Forerunner 955 (`fr955`), `minApiLevel` 3.3.0. `garmin/source/Workout.mc` parses `SL1`. `garmin/source/LiftModel.mc` reads and writes the live snapshot.
- `wear/` is the Galaxy Watch / Wear OS app (Kotlin, Jetpack Compose). `wear/app/src/main/kotlin/app/simplelift/wear/model/` parses the same snapshot and the `SL1` / `SR1` codes.

The PWA talks to a watch in two ways:

- Manual codes: `SL1~…` (day sent to the watch) and `SR1~…` (result pasted back). Weights in those codes are still whole pounds. Do not change that shape unless both watch apps change with it.
- Live snapshot: JSON on Bluetooth and on `/live`. Each set keeps legacy whole pounds in `w` for an older watch, plus `u` (`kg` or `lb`) and `v` (the value to the hundredth). New readers use `u` and `v`. A snapshot with only `w` still plate-rounds the way it used to. `61.25` kg round-trips.
- Pairing: the watch asks `POST /pair/request` and polls `POST /pair/status`. The phone claims the 6-digit code from Settings → Watch with `POST /pair/claim` (`Sync.pairClaim`). The old phone call `POST /pair/start` is gone.

## Working rules

- Reproduce a bug before fixing it. State what you did to see it fail, then show it passing.
- Keep each fix small and scoped to one bug. Do not mix a drive-by refactor into a bugfix.
- Run the existing test, or add a test that covers the bug, before calling the fix done. `npm test` is the PWA check. A UI-only change that the script cannot reach still needs the screenshots below. A Wear logic change also needs `./gradlew :app:testDebugUnitTest`.
- For any UI change, take before and after screenshots and attach them to the pull request. Check a narrow phone width as well as a desktop width. Arabic (`dir="rtl"`) matters when layout changes.
- Bump the service worker cache version on any change to a file the site ships. That means `C` in `sw.js` and `APP_VERSION` in `config.js`, together. If you add a new file the app loads, add it to the `FILES` list in `sw.js` and bump both. Language files are cached by version too; a new string still needs a version bump so updated clients download it. Files that are not part of the shipped app (this file, `docs/**`, `.cursor/**`) do not need a bump.
- Never publish, deploy, or merge without the owner's review. That includes merging to `main` (Pages deploys from `main`), `wrangler deploy`, the Play Store / APK, and the Connect IQ store. Open a pull request and stop.
- Never commit secrets, keys, or passwords. No `.env`, API tokens, signing keys, or Worker secrets.
- Keep every user-facing string translated in every supported language: the English source in `i18n.js` and all fifteen `lang-*.js` files. Do not leave a new key in English only.
- No medical claims. My Bench Pad is a workout log. Do not describe it as diagnosis, treatment, rehab, or medical advice. Suggested weights and injury keyword filters are estimates, not guidance a person should follow instead of a clinician. Legal copy lives in `legal.js`; do not soften the health disclaimer.

## GitHub Pages

Pages uses Jekyll because this repo has no `.nojekyll`. Jekyll does not publish paths that start with a dot. `.cursor/` (rules, skills, `BUGBOT.md`, the ECC install) must stay a dot path. Do not add `.nojekyll`: that would turn off Jekyll and start publishing `.cursor/`, including `mcp.json`.

`AGENTS.md` and `docs/` are normal files, so Pages will serve them the same way it already serves `README.md`. Do not put secrets in them. They are not in the service worker `FILES` list and must not be added there.

Do not add agent config to `index.html`, `sw.js`, or `manifest.json`.

## Agent files in this repo

- `.cursor/` from the Everything Claude Code minimal Cursor profile (`./install.sh --profile minimal --target cursor`). That profile is large on purpose. Do not expand it to the full catalog.
- `.cursor/rules/*cursorrules*.mdc` and `security-devsecops-ssdls-appsec.mdc` are a short selection from awesome-cursorrules. Project notes at the top of each file override any stack those upstream rules assume (no Tailwind, no new auth framework, no build step).
- `.cursor/skills/clean-code/`, `code-complete/`, and `the-pragmatic-programmer/` are on-demand skills from agent-rules-books. Read the skill when the task matches. Do not paste those books into this file.
