package pl.kaczy.notki;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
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

    /**
     * A6 planu powiadomień: kanał „pilne” z dźwiękiem budzika (`USAGE_ALARM` — głośność budzika, gra też przy
     * wyciszonym dzwonku). Wtyczka local-notifications tworzy kanały tylko z dźwiękiem powiadomienia albo z pliku,
     * więc ten kanał tworzymy tu; alarmy wtyczki trafiają na niego po `channelId`. Ustawień kanału nie da się potem
     * zmienić z kodu — tylko w systemie.
     */
    @PluginMethod
    public void alarmChannel(PluginCall call) {
        String id = call.getString("id");
        String name = call.getString("name", "Pilne");
        if (id == null || id.isEmpty()) {
            call.reject("Brak identyfikatora kanału.");
            return;
        }
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            call.reject("Brak menedżera powiadomień.");
            return;
        }
        NotificationChannel ch = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(call.getString("description", ""));
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        ch.setSound(sound, attrs);
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[] { 0, 700, 300, 700, 300, 700 });
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(ch);
        call.resolve();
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
            Intent list = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            // Wersja z Google Play nie ma tego uprawnienia: prośba zamknęłaby się bez śladu, więc od razu lista ustawień.
            boolean mayAsk = getContext().checkSelfPermission(Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS) == PackageManager.PERMISSION_GRANTED;
            first = mayAsk ? new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + pkg)) : list;
            if (mayAsk) fallback = list;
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
