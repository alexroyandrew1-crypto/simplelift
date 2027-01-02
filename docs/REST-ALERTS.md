# Rest-over alerts while the app is in the background (v42)

## What it does

When a rest timer is running and My Bench Pad goes to the background (another app, screen off, app swiped away), the
end of the rest is handed to something that can still alert:

1. **Android wrapper with `@capacitor/local-notifications`** (v50, wrapper versionCode 31): the moment a rest starts or
   is adjusted, `restalert.js` schedules a system notification for the end time (`schedule.at`, `allowWhileIdle`,
   channel `rest-timer` with sound + vibration, id 4201), whether or not the app is on screen. The OS fires it even if
   the app was swiped away. With the app on screen the page cancels it 1.5 s before the end and beeps itself (one alert).
   Skip, adjust, a new set or finishing cancel or reschedule it; returning to the app clears a shown one.
   The wrapper (not in this repo) needs the plugin, `POST_NOTIFICATIONS` (Android 13+) and `SCHEDULE_EXACT_ALARM`
   (Android 12+; without the grant the plugin falls back to an inexact allow-while-idle alarm, which can be a few
   minutes late). v42-v49 wrappers shipped without the plugin, so only the web path ran, and that does nothing once the
   WebView is frozen or killed. Test: `test/rest-native.mjs` (fake plugin).
2. **Web (installed PWA or browser tab)**: the page posts `{type:'rest-arm', end}` to the service worker (`sw.js`).
   - If the browser has Notification Triggers (`TimestampTrigger`), the worker schedules the notification with it.
     No shipping browser has this today; it is feature-detected only.
   - Otherwise the worker sets a timer and keeps itself alive with `waitUntil`, then shows the notification
     (tag `simplelift-rest`, system sound, vibration pattern). Chrome allows roughly 5 minutes per event, which covers
     normal rests (the app caps rest at 10 minutes, and most are 1-3), but the browser may still stop the worker.

As soon as the page is visible again it takes the alert back (`rest-cancel`) and closes any rest notification that is
showing. Skip, +15 s, a new set tick and turning the rest timer off all re-arm or cancel it.

**One alert per rest:** the page only beeps/buzzes itself while it is visible. While hidden, the worker alerts. If the
page's own countdown reaches the end while hidden (or the person returns after the end), the page shows only the
"Rest over" toast. The worker also stays quiet if a My Bench Pad window is visible when it fires.

**Permission:** per device, off by default. After the first rest starts, the workout screen shows a small one-line
banner ("Alert you when rest ends?" Allow / Not now). It is also a switch in Settings, Rest timer, "Alert when the app
is closed". Blocked permission and unsupported browsers are explained there.

## Platform limits (honest version)

| Platform | Screen off / other app | App swiped away |
| --- | --- | --- |
| Android wrapper with LocalNotifications plugin | Yes, exact | Yes |
| Android Chrome, installed PWA or tab | Usually, for normal rest lengths; the OS or Chrome can stop the worker early (battery saver, Doze) | Usually, same caveat |
| Desktop Chrome / Edge / Firefox | Yes while the browser is running | Yes while the browser is running |
| iPhone / iPad Safari tab | No: `Notification` is not available in a Safari tab | No |
| iPhone / iPad installed to Home Screen (iOS 16.4+) | No local scheduling: iOS suspends the page and does not run service worker timers in the background. Only a server Web Push can wake it. | No |

So on iPhone today the in-app beep only plays when My Bench Pad is on screen. The fix for iPhone is Web Push (below).

## Web Push fallback (designed, not built)

Needed for iPhone and to make Android fully reliable without the wrapper plugin.

- Client: `registration.pushManager.subscribe({userVisibleOnly:true, applicationServerKey: VAPID_PUBLIC})`, send the
  subscription to the Worker (`POST /push/subscribe`, signed in), and on each arm/cancel send
  `POST /push/rest {end}` / `DELETE /push/rest`.
- Worker: a Durable Object per user with an alarm at `end` (Cron Triggers are minute-granular and too coarse), which
  sends an encrypted Web Push (RFC 8291, VAPID RFC 8292) to the stored subscription. The service worker's `push`
  handler shows the same `simplelift-rest` notification.
- D1: a `push_subs` table (user_id, endpoint, p256dh, auth, created) as a new migration.
- Secrets (Cloudflare, never in this repo): `VAPID_PRIVATE_KEY` (and `VAPID_SUBJECT`, a `mailto:` or https URL).
  `VAPID_PUBLIC_KEY` is public and can go in `config.js`.
- Needs: the network at the end of rest, a deploy of the Worker with a Durable Object binding, and the owner's decision
  to run per-rest server traffic.
