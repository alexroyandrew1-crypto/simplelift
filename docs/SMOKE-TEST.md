# Smoke test (Android wrapper + PWA)
Use test data only. Run on a 360 px phone, then desktop. Clear site data between runs.

1. First launch: welcome panel shows, no console errors, works offline after 1st load.
2. Start Push, Pull, Legs: each day lists its exercises; switching days keeps no stale sets.
3. Log sets: add weight/reps, edit, delete, add note (140 max), rest timer runs and alerts, kg/lb toggle exact.
4. Save: finish workout -> appears in History/Progress (week summary, PRs, trend); reload keeps data; mid-workout reload restores session.
5. Themes: light and dark readable (contrast), no clipped text, Arabic RTL layout OK, every language loads.
6. Subscriptions/donate: Android app hides PayPal link; no paywall dead ends; offline behaves.
7. Account: sign up/in, sync, sign out; delete.html reachable and the delete flow completes, local data behaves as stated.
8. Accessibility: tap targets >=44 px, labels on inputs/buttons, focus visible, text scales to 200%.
9. Release hygiene: sw.js `C` == config.js APP_VERSION; new strings in all 16 language files.
