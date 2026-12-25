// Simple Lift config. Set DONATE_URL to a real link (e.g. Ko-fi, Buy Me a Coffee, PayPal.me) to show the
// optional Donate button in Settings → Support. While it's empty, only the message is shown.
const DONATE_URL='https://paypal.me/simplelift';
// Support email shown in Settings > Support (mailto link). Empty = hidden.
const SUPPORT_EMAIL='simpleliftsupport@gmail.com';
// Shown in Settings > About. Bump together with the cache name in sw.js.
const APP_VERSION='52';
// Fallback rest (seconds) for exercises not in the library's per-exercise defaults.
const DEFAULT_REST_SEC=120;
// v49: one switch for every watch feature in the phone app (Wear OS, Galaxy, Garmin, Apple pairing, watch settings, live link
// to a watch, watch sync). false = all watch UI is hidden and nothing starts watch sync or the Wear/Garmin message listener.
// The code stays in place (watch.js, sync.js, live.js, app-views.js, app-actions.js, translations); set true to bring it all back.
const WATCH_ENABLED=false;
// Simple Lift account server (simplelift-api Cloudflare Worker), e.g. 'https://simplelift-api.<you>.workers.dev'.
// Empty = accounts and watch sync are hidden and the app never contacts any server.
const API_URL='https://simplelift-api.alexroyandrew1.workers.dev';
// Required subscription (Google Play Billing). true = the Android app shows the full-screen paywall until Google Play
// reports an active subscription or free trial. Everyone pays (no allowlist). The website/PWA cannot use Play Billing, so it shows a Google Play landing page instead (weblock.js).
const PAYWALL_REQUIRED=true;
// Play Console subscription product id (one product, two base plans: monthly + yearly, each with a 7-day free-trial offer).
const BILLING_PRODUCT_ID='simplelift_pro';
// Android application id, used for the Manage subscription link.
const BILLING_PACKAGE='app.simplelift';
// true = also ask the Simple Lift server (POST /billing/google/verify) to confirm the purchase with the Play Developer API.
// Leave false until the Worker has BILLING_ENABLED=true and the Google service-account secret (see docs/SUBSCRIPTION-SETUP.md).
const BILLING_SERVER_VERIFY=false;
// Shared plan links: base of the short link sent by Share (link = SHARE_BASE + '/p/<id>'). Empty = the API server (API_URL).
// Set to the app's own https domain once /p/<id> and /.well-known/assetlinks.json are served there (see docs/PLAN-SHARING.md).
const SHARE_BASE='';
