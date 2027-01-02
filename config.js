// My Bench Pad config.
// Support email shown in Settings > Support (mailto link). Empty = hidden.
const SUPPORT_EMAIL='support@mybenchpad.com';
// Shown in Settings > About. Bump together with the cache name in sw.js.
const APP_VERSION='59';
// Fallback rest (seconds) for exercises not in the library's per-exercise defaults.
const DEFAULT_REST_SEC=120;
// v49: one switch for every watch feature in the phone app (Wear OS, Galaxy, Garmin, Apple pairing, watch settings, live link
// to a watch, watch sync). false = all watch UI is hidden and nothing starts watch sync or the Wear/Garmin message listener.
// The code stays in place (watch.js, sync.js, live.js, app-views.js, app-actions.js, translations); set true to bring it all back.
const WATCH_ENABLED=false;
// My Bench Pad account server (simplelift-api Cloudflare Worker), e.g. 'https://simplelift-api.<you>.workers.dev'.
// Empty = accounts and watch sync are hidden and the app never contacts any server.
const API_URL='https://simplelift-api.alexroyandrew1.workers.dev';
// Required subscription (Google Play Billing). true = the Android app shows the full-screen paywall until Google Play
// reports an active subscription or free trial. Everyone pays (no allowlist). The website/PWA cannot use Play Billing, so it shows a Google Play landing page instead (weblock.js).
const PAYWALL_REQUIRED=true;
// Play Console subscription product id (one product, two base plans: monthly + yearly, each with a 7-day free-trial offer).
const BILLING_PRODUCT_ID='simplelift_pro';
// Android application id, used for the Manage subscription link.
const BILLING_PACKAGE='app.simplelift';
// true = also ask the My Bench Pad server (POST /billing/google/verify) to confirm the purchase with the Play Developer API.
// Leave false until the Worker has BILLING_ENABLED=true and the Google service-account secret (see docs/SUBSCRIPTION-SETUP.md).
const BILLING_SERVER_VERIFY=false;
// iOS StoreKit 2 paywall. false = the iOS app is not locked and never calls StoreKit (no App Store products exist yet).
// Turn on only after the subscription group exists in App Store Connect and the ids below match it (docs/IOS-SETUP.md).
const IOS_BILLING_ENABLED=false;
const IOS_PRODUCT_IDS={monthly:'simplelift_pro_monthly',yearly:'simplelift_pro_yearly'};
// Shared plan links: base of the short link sent by Share (link = SHARE_BASE + '/p/<id>'). Empty = the API server (API_URL).
// Set to the app's own https domain once /p/<id> and /.well-known/assetlinks.json are served there (see docs/PLAN-SHARING.md).
const SHARE_BASE='';
// Required sign-in (branch swe/sign-in). true = after accepting the legal terms, everyone signs in (Continue with Google,
// or email + password with a 6-digit emailed code) before using the app. Existing signed-in users stay signed in.
const SIGNIN_REQUIRED=true;
// Web client ID for Google sign-in (the OAuth "Web application" client, also used as the Android server client id).
// Must match the Worker var GOOGLE_CLIENT_IDS. Empty = the app asks the server (GET /auth/config). Not a secret.
const GOOGLE_WEB_CLIENT_ID='322886867106-hrhiqhtase72g6n9tu45tq9eku45mcul.apps.googleusercontent.com';
// Build-time flag for sideloaded test APKs ONLY. Must stay false in production; never read from URL or storage.
const TEST_BUILD=false;
// iOS version (branch ios/v1). Platform checks used to swap Play-only features on iOS.
// 'ios' / 'android' inside the Capacitor wrapper, 'web' in a browser. Android and web behaviour is unchanged.
const SL_PLATFORM=(()=>{try{const C=typeof window!=='undefined'&&window.Capacitor;return C&&typeof C.getPlatform==='function'?C.getPlatform():'web'}catch(e){return 'web'}})();
const isIOSApp=()=>SL_PLATFORM==='ios';
// App Store product page / app id for the iOS app. Empty until the App Store Connect record exists (see docs/IOS-SETUP.md).
// While empty, Settings hides "Rate My Bench Pad" on iOS and Share sends the text without a store link.
const APP_STORE_URL='';
