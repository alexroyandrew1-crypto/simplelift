# My Bench Pad for Galaxy Watch (Wear OS)

Standalone Wear OS app. `applicationId` is `app.simplelift`, the same as the phone app (Kotlin namespace stays `app.simplelift.wear`). `minSdk` 30, `targetSdk` 35. `versionCode` is 1000 and up (1001 is the first) so it never collides with the phone's codes in the shared Play listing. The data layer only links phone and watch when both use the same package and are signed with the same key, so build releases with the upload key and the phone wrapper must include `capacitor/garmin-link` and register it (see that README). The debug APK is for ADB or Wi-Fi debugging on a watch you own.

The phone flow is unchanged: sign in, choose Samsung Galaxy Watch, then enter the 6-digit code this watch shows. The watch asks the existing Worker for that code (`POST /pair/request`) and polls `POST /pair/status` until the phone claims it. The token is stored in encrypted preferences.

## What the watch does

- Loads today's workout from `GET /watch/workout`. When `GET /watch/plans` is deployed it also lists the rest of the saved plans. Until then a missing plans route falls back to today's workout. Sample days are not shown.
- Logs sets, rest, and completion with the same live snapshot as the Garmin app (`GET`/`POST /watch/live`) and posts `SR1` to `POST /watch/result` when you finish.
- Check each set starts rest. Check each exercise does not; it shows Start rest, same as No checks. The round border drains for the original rest length.
- Heart rate is a small mark and BPM at the top edge during a workout. It uses a Health Services strength session (`ExerciseType.STRENGTH_TRAINING`), which also keeps the sensor on and records calories. The chip is hidden when there is no reading. The app asks for `BODY_SENSORS` (and activity recognition) when a workout starts.
- Auto-detect sets is off until you turn it on in Settings. In Check each set it counts reps from the accelerometer and, after at least 3 reps and about 3 seconds of stillness, logs the set and starts rest. Undo stays up for 5 seconds. The thresholds match the Garmin app (`AUTO_MIN_REPS` 3, stillness 3 s, undo 5 s, 8 s debounce, ignore counts above 30 or above planned + 8). The phone Watch settings screen stores the same object (`chime`, `vibration`, `autoDetectSets`, `showHr`, `repDetect`, `saveActivity`, `restAlert`, `rev`). The watch reads `watchSettings` on `GET /watch/workout` and applies it when `rev` is newer. A change on the watch is posted to `POST /watch/settings`. A top-level `autoDetectSets` boolean is used only when that nested object is absent.

When the Android wrapper is installed and includes `capacitor/garmin-link`, live snapshots, watch settings, and pairing travel over the Wear OS data layer (`MessageClient` plus a data item at `/simplelift/live`). If the phone app is open and the watch is paired to that phone, the watch sends its code over that link and the phone claims it. After a token is stored, opening either app, rebooting, or coming back in range sends hello again and does not show a new code. Unpair is the only way back to the code screen. The workout list shows Connected or Not connected. The server is used when that phone node is not reachable.

The live, plans, and watch-settings routes are in `worker/`. They are not on the production Worker until `migrations/0006_live_session.sql` and `migrations/0007_watch_settings.sql` are applied and the Worker is deployed. Play Console text for this app is in `docs/galaxy-play-store.md`.

## v2 screens (Theme B)

Same flow as the Garmin app, adapted to a touch + bezel round screen:

- **Workout.** Check-off mode (tap to change), exercise, `Set 2 of 3 ⋯`, then weight × reps (the phone's order, in the set's unit), the check button and set dots (tap a dot to pick a set). Scroll down (or turn the bezel) for Prev / Next and Finish. Back opens the Finish menu.
- **Edit.** Tap the weight or the reps. −/+ or one bezel detent changes it: 5 lb or 2.5 kg (exact, sent as `u`/`v`), 1 rep (1–99). A weight change copies down to later open sets, like the phone. Done or Back ends the edit.
- **Set options.** Tap `Set 2 of 3 ⋯`. + Add set copies the last set; − Remove set drops the last set and is hidden when one is left (phone rules). At most 12 sets (the Worker's limit).
- **Rest.** Countdown, draining ring (amber in the last 10 s), `Next: 75 lb × 12`, Skip rest.
- **Finish menu.** Finish & save / Keep lifting / Exit, save later (keeps the workout on the watch; Plans shows Resume).
- **Plans.** Shows a `Live with phone` pill when the phone node is reachable.
- **Incoming.** When the phone starts a workout the watch shows "Started on your phone" and opens it after 3 s (or on Open).

## Live sync and auto-open

Every change on either side is the same snapshot (`t: snap`, higher `rev` wins). The watch sends it over the Wear OS data layer first (message `/simplelift/msg` plus data item `/simplelift/live`) and falls back to `POST /watch/live` when no phone node is reachable; it also polls `GET /watch/live` every 3 s. A snapshot with a new id and an SL1 `code` opens that workout on the watch. Set counts follow the snapshot both ways (the web app's `Live.merge` drops removed sets).

When the phone sends a snapshot for a workout it started (new id, `src: p`), `capacitor/garmin-link` launches the watch app with `RemoteActivityHelper` (`simplelift://workout/open?id=…`, VIEW + BROWSABLE, matched by the filter on `MainActivity`). If that fails it sends `{"t":"open"}` and the watch posts a "Workout started on phone" notice with an Open button. Ids the watch started are remembered on the phone so it never relaunches the watch for its own workout.

## Screenshots

`./gradlew :app:recordPaparazziDebug` renders every screen in `PreviewStates` at 450 px round into `app/src/test/snapshots/images/`. Debug builds also accept `adb shell am start -n app.simplelift/app.simplelift.wear.MainActivity --es preview <name>` with any name in `PreviewStates.NAMES`.

## Build

Needs JDK 17 and the Android SDK (compile SDK 35). From this directory:

```
./gradlew :app:testDebugUnitTest :app:assembleDebug
```

The debug APK is `app/build/outputs/apk/debug/app-debug.apk`. CI (`.github/workflows/wear.yml`) builds that APK and runs the unit tests.

## Release build

Signing values are passed in, never stored in the repo:

```
export ORG_GRADLE_PROJECT_SL_STORE_FILE=/path/to/upload.jks
export ORG_GRADLE_PROJECT_SL_STORE_PASSWORD=...   # from your secret store
export ORG_GRADLE_PROJECT_SL_KEY_ALIAS=simplelift
export ORG_GRADLE_PROJECT_SL_KEY_PASSWORD=...
./gradlew :app:bundleRelease :app:assembleRelease
```

A debug APK has the same package as the Play phone app but a different key. Android will not install it over a release build of `app.simplelift` on the same device. The watch only ever has the watch build.

## Install on a watch

USB:

```
adb devices
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Wi-Fi debugging (Wear OS 3 and newer): on the watch, Settings → Developer options → Wireless debugging. Pair, then connect:

```
adb pair WATCH_IP:PAIR_PORT
adb connect WATCH_IP:DEBUG_PORT
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Developer options have to be on (Settings → About → Software → tap Build number). The watch and the computer have to be on the same network.

## Emulator

A Wear OS 5 (API 34) image is enough to see pairing, the workout, rest, and Settings. Debug builds accept a preview extra so the layout can be opened without an account. Release builds ignore it.

```
adb shell am start -n app.simplelift/app.simplelift.wear.MainActivity --es preview workout --ei bpm 78
adb shell am start -n app.simplelift/app.simplelift.wear.MainActivity --es preview rest --ei bpm 78
adb shell am start -n app.simplelift/app.simplelift.wear.MainActivity --es preview settings
```

`--ei bpm` is only a stand-in when Health Services has not produced a sample yet. A real reading replaces it. Heart rate on an emulator can also use synthetic providers:

```
adb shell am broadcast -a whs.USE_SYNTHETIC_PROVIDERS com.google.android.wearable.healthservices
```

A real Galaxy Watch is still required to confirm optical heart rate, auto-detect against a real set, and pairing over the phone's Wear OS node.
