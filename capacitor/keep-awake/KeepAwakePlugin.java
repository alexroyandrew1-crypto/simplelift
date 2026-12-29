package app.simplelift;

import android.view.WindowManager;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the screen on while a My Bench Pad workout is open (window.Capacitor.Plugins.KeepAwake).
 * FLAG_KEEP_SCREEN_ON needs no permission, is cleared by the system when the app leaves the foreground,
 * and is more reliable than the Screen Wake Lock API inside a WebView. keepawake.js calls enable() while a
 * workout is active (and the Settings switch is on) and disable() when it ends.
 */
@CapacitorPlugin(name = "KeepAwake")
public class KeepAwakePlugin extends Plugin {
    private void set(PluginCall call, boolean on) {
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void enable(PluginCall call) { set(call, true); }

    @PluginMethod
    public void disable(PluginCall call) { set(call, false); }
}
