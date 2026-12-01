# KeepAwake (Capacitor plugin, one class)

`keepawake.js` calls `Capacitor.Plugins.KeepAwake.enable()` / `.disable()` while a workout is open. Without the plugin (the website, or an older wrapper) it uses the Screen Wake Lock API instead.

The Android wrapper is not in this repository. To add the plugin there:

1. Copy `KeepAwakePlugin.java` to `android/app/src/main/java/app/simplelift/`.
2. In `MainActivity.onCreate`, before `super.onCreate(...)`, add `registerPlugin(KeepAwakePlugin.class);` next to the other `registerPlugin` calls.

It sets `FLAG_KEEP_SCREEN_ON` on the activity window (no permission needed; the system drops it when the app is not in front). It does not touch the battery setting, and the screen sleeps normally once the workout ends.
