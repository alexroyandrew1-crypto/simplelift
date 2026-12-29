# GoogleSignIn (Capacitor plugin, one class)

`signin.js` calls `window.Capacitor.Plugins.GoogleSignIn.signIn({ serverClientId })` when someone taps **Continue with Google**.
The plugin shows the Android **Sign in with Google** bottom sheet (Credential Manager, `GetSignInWithGoogleOption`) and returns the Google ID token.
The app sends that token to the Worker (`POST /auth/google`), which checks the signature, issuer, audience, expiry and that Google verified the email.

JS result:
- `{ idToken }` on success
- `{ cancelled: true }` if the person closes the sheet
- rejects with `google_not_configured` if `serverClientId` is empty, or a short message if Google sign-in fails

The Android wrapper project is not in this repository. To add the plugin there:

1. Copy `GoogleSignInPlugin.java` to `android/app/src/main/java/app/simplelift/signin/`.
2. In `MainActivity.onCreate`, before `super.onCreate(...)`, add:
   ```java
   registerPlugin(app.simplelift.signin.GoogleSignInPlugin.class);
   ```
   Keep the existing `registerPlugin(PlayBillingPlugin.class);`.
3. In `android/app/build.gradle` dependencies:
   ```gradle
   implementation "androidx.credentials:credentials:1.5.0"
   implementation "androidx.credentials:credentials-play-services-auth:1.5.0"
   implementation "com.google.android.libraries.identity.googleid:googleid:1.1.1"
   ```
4. Run `npx cap sync android` after the web files change, then build as usual.

The plugin compiled with `./gradlew :app:compileReleaseJavaWithJavac` in a temporary copy of the local wrapper (compile/target SDK 36, min SDK 24). The wrapper itself was not changed.

## Google Cloud Console (you do this)

Use one Google Cloud project.

1. **OAuth consent screen**: app name "My Bench Pad", support email, and the scopes `openid`, `email`, `profile`. Publish it (External) so any Google account can sign in.
2. **Web application client**. This client id is the audience of the ID token. It is not a secret.
   - Put it in the Worker as `GOOGLE_CLIENT_IDS` (comma-separated if you add more than one).
   - The app reads it from `GET /auth/config`. `GOOGLE_WEB_CLIENT_ID` in `config.js` can override it; leave that empty to use the server value.
3. **Android client**, package name `app.simplelift`. Create one for each signing certificate:
   - the **upload key** SHA-1 (the key you sign uploads with)
   - the **Play App Signing** SHA-1 (Play Console → Test and release → Setup → App signing)
   - for local debug builds, the debug keystore SHA-1 as well

   SHA-1 of the upload key:
   ```sh
   keytool -list -v -keystore <upload-keystore> -alias <alias>
   ```
   Do not commit the keystore or its passwords.

Until the Web client id is set on the Worker, `GET /auth/config` reports Google as unavailable and the app tells people to use email for now. Email sign-up and log in still work.

## Worker

Apply `worker/migrations/0009_google_signin.sql` before deploying the Worker that handles `POST /auth/google`. This repository does not run that migration or deploy.
