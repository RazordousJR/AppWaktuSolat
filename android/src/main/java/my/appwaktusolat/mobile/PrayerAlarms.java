package my.appwaktusolat.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Iterator;
import java.util.NavigableMap;
import java.util.TreeMap;

final class PrayerAlarms {
    static final String REMINDER = "reminder";
    static final String AZAN = "azan";
    static final String ACTION = "my.appwaktusolat.mobile.PRAYER_ALARM";
    static final String REMINDER_CHANNEL = "prayer_reminders";
    static final String AZAN_CHANNEL = "prayer_azan";
    static final int AZAN_NOTICE = 34;
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("prayer_alarms", Context.MODE_PRIVATE);
    }

    static boolean enabled(Context context, String type) {
        return prefs(context).getBoolean(type, false);
    }

    static boolean wanted(Context context) {
        return enabled(context, REMINDER) || enabled(context, AZAN);
    }

    static boolean exactAllowed(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static boolean notificationsAllowed(Context context) {
        return context.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    static synchronized void setOption(Context context, String type, boolean enabled) {
        if (!REMINDER.equals(type) && !AZAN.equals(type)) return;
        prefs(context).edit().putBoolean(type, enabled).apply();
        if (AZAN.equals(type) && !enabled) context.stopService(new Intent(context, AzanService.class));
        schedule(context);
        PrayerScheduleJob.configure(context, wanted(context), enabled);
    }

    static synchronized void selectZone(Context context, String zone) {
        if (!zone.matches("[A-Z]{3}[0-9]{2}") || zone.equals(prefs(context).getString("zone", ""))) return;
        prefs(context).edit().putString("zone", zone).remove("schedule").apply();
        schedule(context);
        PrayerScheduleJob.configure(context, wanted(context), true);
    }

    private static JSONObject savedSchedule(Context context) {
        try { return new JSONObject(prefs(context).getString("schedule", "{}")); }
        catch (JSONException invalid) { return new JSONObject(); }
    }

    static synchronized void merge(Context context, String zone, String json) {
        if (json.length() > 300_000 || !zone.equals(prefs(context).getString("zone", ""))) return;
        try {
            JSONObject incoming = new JSONObject(json);
            JSONObject schedule = savedSchedule(context);
            Iterator<String> dates = incoming.keys();
            while (dates.hasNext()) {
                String date = dates.next();
                JSONObject row = incoming.optJSONObject(date);
                if (row != null && date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) schedule.put(date, row);
            }
            LocalDate cutoff = LocalDate.now(PrayerPlan.MALAYSIA).minusDays(1);
            Iterator<String> saved = schedule.keys();
            while (saved.hasNext()) {
                try {
                    if (LocalDate.parse(saved.next()).isBefore(cutoff)) saved.remove();
                } catch (DateTimeParseException invalid) { saved.remove(); }
            }
            prefs(context).edit().putString("schedule", schedule.toString()).apply();
            schedule(context);
        } catch (JSONException invalid) {
            // A later e-Solat refresh can recover malformed data.
        }
    }

    private static NavigableMap<Long, String> timeline(Context context) {
        JSONObject schedule = savedSchedule(context);
        NavigableMap<Long, String> timeline = new TreeMap<>();
        Iterator<String> dates = schedule.keys();
        while (dates.hasNext()) {
            String key = dates.next();
            try {
                LocalDate date = LocalDate.parse(key);
                JSONObject row = schedule.getJSONObject(key);
                for (int i = 0; i < PrayerPlan.KEYS.length; i++) {
                    PrayerPlan.add(timeline, date, row.optString(PrayerPlan.KEYS[i]), i);
                }
            } catch (DateTimeParseException | JSONException invalid) {
                // Skip damaged rows without removing valid prayers.
            }
        }
        return timeline;
    }

    static synchronized String settings(Context context) {
        try {
            return new JSONObject()
                .put(REMINDER, enabled(context, REMINDER)).put(AZAN, enabled(context, AZAN))
                .put("notifications", notificationsAllowed(context)).put("exact", exactAllowed(context))
                .put("scheduled", timeline(context).higherKey(System.currentTimeMillis()) != null)
                .toString();
        } catch (JSONException impossible) { return "{}"; }
    }

    static synchronized void schedule(Context context) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        boolean ready = wanted(context) && exactAllowed(context) && notificationsAllowed(context);
        NavigableMap<Long, String> timeline = ready ? timeline(context) : new TreeMap<>();
        long now = System.currentTimeMillis();
        for (String type : new String[]{REMINDER, AZAN}) {
            boolean reminder = REMINDER.equals(type);
            int code = reminder ? 31 : 32;
            long advance = reminder ? PrayerPlan.FIVE_MINUTES : 0;
            Intent intent = new Intent(context, PrayerAlarmReceiver.class).setAction(ACTION);
            Long prayer = ready && enabled(context, type) ? PrayerPlan.next(timeline, now, advance) : null;
            if (prayer == null) {
                PendingIntent existing = PendingIntent.getBroadcast(context, code, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
                if (existing != null) {
                    manager.cancel(existing);
                    existing.cancel();
                }
                continue;
            }
            intent.putExtra("type", type).putExtra("zone", prefs(context).getString("zone", ""))
                .putExtra("prayer", prayer.longValue()).putExtra("label", timeline.get(prayer));
            PendingIntent pending = PendingIntent.getBroadcast(context, code, intent, FLAGS);
            try {
                manager.setAlarmClock(new AlarmManager.AlarmClockInfo(prayer - advance, launch(context)), pending);
            } catch (SecurityException revoked) {
                manager.cancel(pending);
            }
        }
    }

    static PendingIntent launch(Context context) {
        return PendingIntent.getActivity(context, 30, new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP), FLAGS);
    }

    static Notification.Builder notice(Context context, String channel, String title, String body) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(REMINDER_CHANNEL, "Peringatan 5 minit",
            NotificationManager.IMPORTANCE_DEFAULT));
        manager.createNotificationChannel(new NotificationChannel(AZAN_CHANNEL, "Azan waktu solat",
            NotificationManager.IMPORTANCE_LOW));
        return new Notification.Builder(context, channel).setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title).setContentText(body).setContentIntent(launch(context))
            .setCategory(Notification.CATEGORY_ALARM).setOnlyAlertOnce(true);
    }

    private PrayerAlarms() {}
}
