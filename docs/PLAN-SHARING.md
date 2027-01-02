# Shared plan links

Share (share icon on the Plans list, the plan editor, the Today plan card and the pre-built plan preview) sends a short link.

1. The app POSTs the plan to `POST /plans/share` on the API Worker. Only plan content is sent: name, notes, days, exercises, sets, reps, rest, exercise notes. Weights, ids, history, settings and account data are never sent, and the Worker drops anything else. No account is needed and nothing about the sender is stored.
2. The Worker stores the cleaned plan in D1 (`shared_plans`, created on first use) under a random 8-character id and returns it. Limits: 32 KB request body, at most 14 days and 20 exercises per day, 30 shares per hour per IP (and 300 link reads per hour per IP). Links expire after 1 year.
3. The share sheet (Capacitor Share in the Android app, `navigator.share` on the web, copy as last resort) sends one line plus `<SHARE_BASE>/p/<id>`. `SHARE_BASE` in `config.js` is empty by default, which uses `API_URL`, so links look like `https://simplelift-api.alexroyandrew1.workers.dev/p/<id>`.
4. If the link cannot be created (offline or server error), the app shares a readable text version of the plan with the Google Play link instead.

## Opening a link

- **Without the app:** `GET /p/<id>` on the Worker returns a small branded page with the plan summary and a **Get it on Google Play** button. Unknown or expired ids get a 404 page.
- **With the app (web):** `/?share=<id>` or `/#/p/<id>` opens the "Friend shared a plan" preview.
- **With the Android app:** an Android App Link `https://<domain>/p/<id>` opens the app, and the wrapper passes the URL to the page. The page reads it from the Capacitor App plugin (`getLaunchUrl()` at startup and the `appUrlOpen` event).
- The preview shows the plan and **Add to my plans**. Adding saves a copy with fresh ids and no weights. If the person is not subscribed, adding shows the existing "Start your 7-day free trial to unlock this plan" paywall and nothing is saved.

## Deploy steps (not done on this branch)

1. Worker: `cd worker && npx wrangler deploy`. The `shared_plans` table is created automatically on the first share. Optional: `npx wrangler d1 execute simplelift --command "$(cat worker/migrations/0008_shared_plans.sql)"`.
2. PWA: publish the branch after review (Pages deploys from `main`).
3. Android App Links need all of the following, and none of it is in this repo:
   - A domain whose root serves `/.well-known/assetlinks.json`. The Worker serves it at `/.well-known/assetlinks.json` on its own host. Set the Worker variable `SHARE_APP_SHA256` to the SHA-256 fingerprint of the **Play App Signing** certificate (Play Console > Setup > App signing), comma-separated if there are several. `github.io` project pages cannot serve `/.well-known/` at the domain root, so use the Worker host or a custom domain pointed at the Worker.
   - Set `SHARE_BASE` in `config.js` to that domain if it is not the API host.
   - In the Android wrapper (separate repo), add to `MainActivity`'s manifest:
     ```xml
     <intent-filter android:autoVerify="true">
       <action android:name="android.intent.action.VIEW"/>
       <category android:name="android.intent.category.DEFAULT"/>
       <category android:name="android.intent.category.BROWSABLE"/>
       <data android:scheme="https" android:host="simplelift-api.alexroyandrew1.workers.dev" android:pathPrefix="/p/"/>
     </intent-filter>
     ```
     and include `@capacitor/app` so the page receives the launch URL. Until that wrapper build ships, tapping the link opens the web page, which still shows the plan and the Play button.
   - Optional Worker variable `SHARE_APP_URL`: the web app URL, used for an "Open in My Bench Pad" link on the web page.
4. Check: `curl https://<domain>/.well-known/assetlinks.json`, and on a device `adb shell pm verify-app-links --re-verify app.simplelift`.

## AI edits

"Edit with AI" calls the existing `POST /ai/plan` with an extra `edit: {instruction, plan}` field. This branch adds an edit prompt for that field in `worker/src/ai.js`. Until the Worker is redeployed, the live server ignores `edit` and writes a new plan instead; the app only accepts the answer if most of the original exercises survive, and otherwise (and whenever AI is unavailable, offline, signed out or over the limit) uses the built-in change requests (`applyChangeRequest`). The daily cap is `AI_EDIT_DAILY_CAP` in `prebuilt.js` (10).
