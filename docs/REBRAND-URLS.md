# TODO: switch URLs to mybenchpad.com

Store title: **My Bench Pad: Workout Log**.

TODO: `mybenchpad.com` is not live yet. All URLs still use the current hosts. Once the new domain is live, attach and verify it, then switch the URLs below. Keep existing hosts available or redirect them so already-installed apps, old shared links and saved browser data continue to work.

## Website (GitHub Pages)

- [ ] `https://alexroyandrew1-crypto.github.io/simplelift/` — root website and web app. Mentioned in `AGENTS.md`.
- [ ] `https://alexroyandrew1-crypto.github.io/simplelift/privacy.html` — static privacy page (`privacy.html`). Update the Google Play and App Store privacy policy URLs.
- [ ] `https://alexroyandrew1-crypto.github.io/simplelift/delete.html` — account-deletion page. Used in `legal.js`, `worker/src/legal.js`, `privacy.html` and `docs/galaxy-play-store.md`. Update the account-deletion URL in Google Play Console and App Store Connect.
- [ ] Origin `https://alexroyandrew1-crypto.github.io` — add the new website origin to `ALLOWED_ORIGIN` in `worker/wrangler.toml` and any deployed Worker overrides. Documented in `worker/README.md`. Tests: `worker/test/flow.mjs`, `worker/test/geo.test.mjs`, `worker/test/plan-share.test.mjs`.

## API Worker

- [ ] `https://simplelift-api.alexroyandrew1.workers.dev` — API root, used for accounts, sign-in, sync, photos, AI, billing and watch services.
  - `API_URL` in `config.js`.
  - `API` in `wear/app/src/main/kotlin/app/simplelift/wear/data/ApiClient.kt`.
  - `apiUrl` in `garmin/resources/settings/properties.xml`.
  - Documentation in `README.md`, `worker/README.md`, `docs/PLAN-SHARING.md` and `worker/src/watch-settings.mjs`.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/privacy` — Worker privacy policy.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/terms` — Worker terms.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/health` — Worker health and safety disclaimer. These three links are built from the API URL in `weblock.js`. Update any store listings and OAuth consent-screen links that point to them.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/p/<id>` — shared plan links. Set `SHARE_BASE` in `config.js` or derive from the new `API_URL`.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/f/<code>` — friend invitation links.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/.well-known/assetlinks.json` — Android App Links. Update the Android intent filters documented in `docs/PLAN-SHARING.md` to the new host.
- [ ] `https://simplelift-api.alexroyandrew1.workers.dev/admin` — admin page, documented in `worker/README.md`.
- [ ] Worker variable `SHARE_APP_URL`, if set — destination of "Open in My Bench Pad" buttons, with `/?share=<id>` or `/?friend=<code>`.
- [ ] Google OAuth console: add the new domain to authorized JavaScript origins and any authorized redirect URIs.
- [ ] Google Play Real-time Developer Notifications and any other external callbacks that point to the current API Worker: check and update them.

## Staging and tests

- [ ] Decide whether to keep `https://simplelift-staging.alexroyandrew1.workers.dev` and `https://simplelift-staging.alexroyandrew1.workers.dev/test-app/` on the existing staging host. The staging configuration and live-loading test APK build scripts are maintained outside this repository.
- [ ] After rebuilding, release updated Android, Wear OS, Garmin and iOS apps so native apps use the new URLs.

Keep unchanged unless separately approved: package and bundle ID `app.simplelift`, Google Play links that use that ID, Play product IDs, Worker names, D1 database names, storage keys and the support address `simpleliftsupport@gmail.com`. The old-app import address `alexroyandrew1-crypto.github.io/workout` refers to a separate legacy app and should remain as it is.
