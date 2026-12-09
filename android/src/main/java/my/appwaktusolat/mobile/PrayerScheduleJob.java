package my.appwaktusolat.mobile;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.HttpsURLConnection;

public final class PrayerScheduleJob extends JobService {
    private static final int PERIODIC = 71;
    private static final int REFRESH = 72;
    private final Map<Integer, AtomicBoolean> jobs = new HashMap<>();

    static void configure(Context context, boolean enabled, boolean refresh) {
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (!enabled) {
            scheduler.cancel(PERIODIC);
            scheduler.cancel(REFRESH);
            return;
        }
        ComponentName component = new ComponentName(context, PrayerScheduleJob.class);
        if (scheduler.getPendingJob(PERIODIC) == null) {
            scheduler.schedule(new JobInfo.Builder(PERIODIC, component)
                .setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(TimeUnit.HOURS.toMillis(4)).build());
        }
        if (refresh) {
            scheduler.schedule(new JobInfo.Builder(REFRESH, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(TimeUnit.MINUTES.toMillis(1), JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
        }
    }

    @Override public boolean onStartJob(JobParameters params) {
        SharedPreferences prefs = PrayerAlarms.prefs(this);
        String zone = prefs.getString("zone", "");
        if (!PrayerAlarms.wanted(this) || !zone.matches("[A-Z]{3}[0-9]{2}")) return false;
        String refreshKey = zone + ":" + LocalDate.now(PrayerPlan.MALAYSIA);
        if (params.getJobId() == PERIODIC && refreshKey.equals(prefs.getString("lastRefresh", ""))) return false;
        AtomicBoolean stopped = new AtomicBoolean();
        jobs.put(params.getJobId(), stopped);
        new Thread(() -> {
            boolean retry = false;
            try {
                String rows = fetch(zone);
                if (!stopped.get()) {
                    PrayerAlarms.merge(this, zone, rows);
                    if (zone.equals(prefs.getString("zone", ""))) prefs.edit().putString("lastRefresh", refreshKey).apply();
                }
            } catch (Exception failure) {
                Log.w("WaktuSolat", "e-Solat refresh failed", failure);
                retry = true;
            }
            boolean result = retry;
            new Handler(getMainLooper()).post(() -> {
                if (jobs.get(params.getJobId()) == stopped) {
                    jobs.remove(params.getJobId());
                    jobFinished(params, result);
                }
            });
        }, "jakim-schedule").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        AtomicBoolean stopped = jobs.remove(params.getJobId());
        if (stopped != null) stopped.set(true);
        return PrayerAlarms.wanted(this);
    }

    private static String fetch(String zone) throws Exception {
        URL url = new URL("https://www.e-solat.gov.my/index.php?r=esolatApi/TakwimSolat&period=year&zone=" + zone);
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        connection.setConnectTimeout(12_000);
        connection.setReadTimeout(12_000);
        connection.setInstanceFollowRedirects(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("e-Solat HTTP " + connection.getResponseCode());
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream stream = connection.getInputStream()) {
                byte[] buffer = new byte[8192];
                for (int read; (read = stream.read(buffer)) != -1; ) {
                    if (body.size() + read > 1_000_000) throw new IOException("e-Solat response too large");
                    body.write(buffer, 0, read);
                }
            }
            JSONObject payload = new JSONObject(new String(body.toByteArray(), StandardCharsets.UTF_8));
            if (!zone.equals(payload.optString("zone"))) throw new IOException("e-Solat returned another zone");
            JSONArray times = payload.getJSONArray("prayerTime");
            JSONObject rows = new JSONObject();
            for (int i = 0; i < times.length(); i++) {
                JSONObject row = times.optJSONObject(i);
                if (row == null) continue;
                LocalDate date = PrayerPlan.jakimDate(row.optString("date"));
                if (date != null) rows.put(date.toString(), row);
            }
            if (!rows.has(LocalDate.now(PrayerPlan.MALAYSIA).toString())) throw new IOException("No schedule for today");
            return rows.toString();
        } finally {
            connection.disconnect();
        }
    }
}
