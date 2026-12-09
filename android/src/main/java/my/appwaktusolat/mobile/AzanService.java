package my.appwaktusolat.mobile;

import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.IBinder;
import android.os.PowerManager;

public final class AzanService extends Service {
    private MediaPlayer audio;

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        String label = intent == null ? null : intent.getStringExtra("label");
        if (label == null || !PrayerAlarms.enabled(this, PrayerAlarms.AZAN)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        PendingIntent stop = PendingIntent.getService(this, 35, new Intent(this, AzanService.class)
            .setAction("stop"), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        startForeground(PrayerAlarms.AZAN_NOTICE, PrayerAlarms.notice(this, PrayerAlarms.AZAN_CHANNEL,
            "Azan " + label, "Waktu solat sudah masuk.")
            .addAction(new android.app.Notification.Action.Builder(null, "Hentikan azan", stop).build()).build());
        releaseAudio();
        AudioAttributes attributes = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        audio = MediaPlayer.create(this, R.raw.azan, attributes, AudioManager.AUDIO_SESSION_ID_GENERATE);
        if (audio == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        audio.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
        audio.setOnCompletionListener(player -> stopSelf());
        audio.setOnErrorListener((player, what, extra) -> { stopSelf(); return true; });
        audio.start();
        return START_NOT_STICKY;
    }

    private void releaseAudio() {
        if (audio != null) {
            audio.release();
            audio = null;
        }
    }

    @Override public void onDestroy() {
        releaseAudio();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
