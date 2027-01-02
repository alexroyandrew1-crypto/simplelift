# AppSettings (Capacitor plugin, one class)

`restalert.js` / Settings > Workout > Rest timer call `Capacitor.Plugins.AppSettings.openNotificationSettings()` when
notifications are blocked in the Android app. It opens `Settings.ACTION_APP_NOTIFICATION_SETTINGS` for this package
(app details screen on Android 7.x or if that screen cannot be opened). No permission needed.

The Android wrapper is not in this repository. To add the plugin there:

1. Copy `AppSettingsPlugin.java` to `android/app/src/main/java/app/simplelift/`.
2. In `MainActivity.onCreate`, before `super.onCreate(...)`, add `registerPlugin(AppSettingsPlugin.class);` next to the other `registerPlugin` calls.

Older wrapper builds without the plugin: the web app shows a short hint instead (Phone Settings > Apps > My Bench Pad > Notifications).
