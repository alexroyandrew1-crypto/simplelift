package app.simplelift;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens this app's Android notification settings (window.Capacitor.Plugins.AppSettings.openNotificationSettings()).
 * Settings > Workout > Rest timer shows "Open phone settings" when notifications are blocked, so someone who tapped
 * "Don't allow" can turn them back on. Falls back to the app details screen when the notification screen is missing.
 */
@CapacitorPlugin(name = "AppSettings")
public class AppSettingsPlugin extends Plugin {
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String pkg = getContext().getPackageName();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
                    getActivity().startActivity(intent);
                    call.resolve();
                    return;
                } catch (Exception ignored) {
                    // fall through to the app details screen
                }
            }
            try {
                Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                details.setData(Uri.fromParts("package", pkg, null));
                getActivity().startActivity(details);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open settings", e);
            }
        });
    }
}
