package app.simplelift.signin;

import android.os.CancellationSignal;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.util.concurrent.Executors;

/**
 * "Continue with Google" for the My Bench Pad web app (window.Capacitor.Plugins.GoogleSignIn).
 * Shows the Sign in with Google bottom sheet through Android Credential Manager and returns the Google ID token.
 * The app sends that token to the My Bench Pad Worker (POST /auth/google), which verifies it. Nothing is decided here.
 *
 * JS: GoogleSignIn.signIn({ serverClientId }) -> { idToken } | { cancelled: true } | rejects with a message.
 * serverClientId is the OAuth "Web application" client id from Google Cloud Console (not a secret).
 */
@CapacitorPlugin(name = "GoogleSignIn")
public class GoogleSignInPlugin extends Plugin {

    @PluginMethod
    public void signIn(PluginCall call) {
        final String serverClientId = call.getString("serverClientId", "");
        if (serverClientId == null || serverClientId.isEmpty()) {
            call.reject("Google sign-in is not set up yet.", "google_not_configured");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager cm = CredentialManager.create(getContext());
                GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(serverClientId).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
                cm.getCredentialAsync(getActivity(), request, new CancellationSignal(), Executors.newSingleThreadExecutor(),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse result) {
                            try {
                                Credential c = result.getCredential();
                                if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                                    GoogleIdTokenCredential g = GoogleIdTokenCredential.createFrom(((CustomCredential) c).getData());
                                    JSObject out = new JSObject();
                                    out.put("idToken", g.getIdToken());
                                    call.resolve(out);
                                } else {
                                    call.reject("Unexpected credential type", "google_bad_credential");
                                }
                            } catch (Exception e) {
                                call.reject("Could not read the Google sign-in result", "google_bad_credential");
                            }
                        }

                        @Override
                        public void onError(GetCredentialException e) {
                            if (e instanceof GetCredentialCancellationException) {
                                JSObject out = new JSObject();
                                out.put("cancelled", true);
                                call.resolve(out);
                                return;
                            }
                            if (e instanceof NoCredentialException) {
                                call.reject("No Google account is available on this phone. Add one in Android settings, or use email.", "google_no_account");
                                return;
                            }
                            call.reject("Google sign-in did not finish: " + e.getType(), "google_failed");
                        }
                    });
            } catch (Exception e) {
                call.reject("Google sign-in is unavailable on this phone", "google_unavailable");
            }
        });
    }
}
