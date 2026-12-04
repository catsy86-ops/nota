package pl.kaczy.notki;

import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * A2 planu powiadomień: stan uprawnień, od których zależy, czy alarm przyjdzie przy zamkniętej aplikacji,
 * i otwieranie właściwego ekranu ustawień telefonu. Dokładne alarmy sprawdza wtyczka local-notifications.
 */
@CapacitorPlugin(name = "Reliability")
public class ReliabilityPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        JSObject r = new JSObject();
        r.put("notifications", nm == null || nm.areNotificationsEnabled());
        r.put("battery", pm == null || pm.isIgnoringBatteryOptimizations(ctx.getPackageName()));
        r.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        call.resolve(r);
    }

    /** `target`: "notifications" (powiadomienia aplikacji), "battery" (prośba o zwolnienie z oszczędzania), inne — ekran aplikacji. */
    @PluginMethod
    public void open(PluginCall call) {
        String target = call.getString("target", "app");
        String pkg = getContext().getPackageName();
        Intent appDetails = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
        Intent first;
        Intent fallback = appDetails;
        if ("notifications".equals(target)) {
            first = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
        } else if ("battery".equals(target)) {
            first = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg));
            fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        } else {
            first = appDetails;
        }
        if (start(first) || start(fallback)) call.resolve();
        else call.reject("Nie udało się otworzyć ustawień telefonu.");
    }

    private boolean start(Intent i) {
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }
}
