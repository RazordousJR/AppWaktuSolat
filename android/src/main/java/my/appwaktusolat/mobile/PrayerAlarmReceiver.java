package my.appwaktusolat.mobile;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class PrayerAlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (!PrayerAlarms.ACTION.equals(intent.getAction())) {
            PrayerAlarms.schedule(context);
            PrayerScheduleJob.configure(context, PrayerAlarms.wanted(context), true);
            return;
        }
        String type = intent.getStringExtra("type");
        String label = intent.getStringExtra("label");
        long prayer = intent.getLongExtra("prayer", 0);
        long now = System.currentTimeMillis();
        boolean reminder = PrayerAlarms.REMINDER.equals(type);
        PrayerAlarms.schedule(context);
        if (label == null || (!reminder && !PrayerAlarms.AZAN.equals(type))
            || !PrayerAlarms.enabled(context, type) || !PrayerAlarms.notificationsAllowed(context)
            || !PrayerAlarms.prefs(context).getString("zone", "").equals(intent.getStringExtra("zone"))
            || !PrayerPlan.timely(now, prayer, reminder)) return;

        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (reminder) {
            long minutes = (prayer - now + 59_999L) / 60_000L;
            manager.notify(33, PrayerAlarms.notice(context, PrayerAlarms.REMINDER_CHANNEL, label,
                minutes + " minit lagi masuk waktu " + label + ".").setAutoCancel(true).build());
        } else {
            try {
                context.startForegroundService(new Intent(context, AzanService.class).putExtra("label", label));
            } catch (IllegalStateException | SecurityException blocked) {
                manager.notify(PrayerAlarms.AZAN_NOTICE, PrayerAlarms.notice(context, PrayerAlarms.AZAN_CHANNEL,
                    "Masuk waktu " + label, "Android tidak dapat memainkan azan.").setAutoCancel(true).build());
            }
        }
    }
}
