// Simple Lift config. Set DONATE_URL to a real link (e.g. Ko-fi, Buy Me a Coffee, PayPal.me) to show the
// optional Donate button in Settings → Support. While it's empty, only the message is shown.
const DONATE_URL='https://paypal.me/simplelift';
// Support email shown in Settings > Support (mailto link). Empty = hidden.
const SUPPORT_EMAIL='simpleliftsupport@gmail.com';
// Shown in Settings > About. Bump together with the cache name in sw.js.
const APP_VERSION='49';
// Fallback rest (seconds) for exercises not in the library's per-exercise defaults.
const DEFAULT_REST_SEC=120;
// v49: one switch for every watch feature in the phone app (Wear OS, Galaxy, Garmin, Apple pairing, watch settings, live link
// to a watch, watch sync). false = all watch UI is hidden and nothing starts watch sync or the Wear/Garmin message listener.
// The code stays in place (watch.js, sync.js, live.js, app-views.js, app-actions.js, translations); set true to bring it all back.
const WATCH_ENABLED=false;
// Simple Lift account server (simplelift-api Cloudflare Worker), e.g. 'https://simplelift-api.<you>.workers.dev'.
// Empty = accounts and watch sync are hidden and the app never contacts any server.
const API_URL='https://simplelift-api.alexroyandrew1.workers.dev';
