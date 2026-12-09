package my.appwaktusolat.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity implements SensorEventListener {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    private static final int LOCATION = 10;
    private static final int CAMERA = 11;
    private static final int NOTIFICATIONS = 12;
    private static final int BACKGROUND = Color.rgb(244, 245, 238);

    private WebView web;
    private SensorManager sensors;
    private Sensor rotationSensor;
    private boolean headingEnabled;
    private double declination;
    private long lastHeading;
    private final float[] matrix = new float[9];
    private int pendingPermission;
    private GeolocationPermissions.Callback locationCallback;
    private String locationOrigin;
    private PermissionRequest cameraRequest;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        sensors = getSystemService(SensorManager.class);
        rotationSensor = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (rotationSensor == null) rotationSensor = sensors.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().setStatusBarColor(BACKGROUND);
            getWindow().setNavigationBarColor(BACKGROUND);
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }

        web = new WebView(this);
        web.setBackgroundColor(BACKGROUND);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setGeolocationEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new HeadingBridge(), "KiblatAndroid");
        web.addJavascriptInterface(new PrayerBridge(), "WaktuSolatAndroid");
        web.setWebViewClient(new LocalAssets());
        web.setWebChromeClient(new AppPermissions());
        web.loadUrl(ORIGIN + "/");
    }

    @Override public void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(lightBars, lightBars);
            }
        }
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1;
    }

    private final class LocalAssets extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!isLocal(url)) {
                if ("https".equals(url.getScheme()) && "www.e-solat.gov.my".equals(url.getHost())
                    && "/index.php".equals(url.getPath()) && url.getPort() == -1) return null;
                return missing();
            }
            String path = url.getPath();
            if (path == null || path.contains("..")) return missing();
            String asset = path.equals("/") ? "index.html" : path.substring(1);
            String mime = asset.endsWith(".js") ? "text/javascript"
                : asset.endsWith(".css") ? "text/css"
                : asset.endsWith(".json") ? "application/json"
                : asset.endsWith(".svg") ? "image/svg+xml"
                : asset.endsWith(".jpg") ? "image/jpeg" : "text/html";
            try {
                return new WebResourceResponse(mime, "UTF-8", getAssets().open(asset));
            } catch (IOException missingAsset) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (isLocal(url)) return false;
            if (!request.isForMainFrame()) return true;
            boolean email = "mailto:razordous@gmail.com".equals(url.toString());
            String host = url.getHost();
            String path = url.getPath();
            boolean externalWeb = "https".equals(url.getScheme()) &&
                ("www.e-solat.gov.my".equals(host) || "www.asyrani.com".equals(host)
                || ("github.com".equals(host) && path != null
                    && (path.equals("/RazordousJR/AppWaktuSolat") || path.startsWith("/RazordousJR/AppWaktuSolat/"))));
            if (email || externalWeb) {
                try { startActivity(new Intent(email ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, url)); }
                catch (android.content.ActivityNotFoundException ignored) { /* No external browser. */ }
            }
            return true;
        }
    }

    private final class AppPermissions extends WebChromeClient {
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!isLocal(Uri.parse(origin))) {
                cb.invoke(origin, false, false);
                return;
            }
            locationOrigin = origin;
            locationCallback = cb;
            processPermissions();
        }

        @Override public void onPermissionRequest(PermissionRequest request) {
            boolean video = false;
            for (String resource : request.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) video = true;
            }
            if (!isLocal(request.getOrigin()) || !video) {
                request.deny();
                return;
            }
            cameraRequest = request;
            processPermissions();
        }

        @Override public void onPermissionRequestCanceled(PermissionRequest request) {
            if (request == cameraRequest) cameraRequest = null;
        }
    }

    private boolean granted(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void processPermissions() {
        if (pendingPermission != 0) return;
        if (locationCallback != null) {
            if (granted(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                finishLocation(true);
            } else {
                pendingPermission = LOCATION;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION);
                return;
            }
        }
        if (cameraRequest != null) {
            if (granted(Manifest.permission.CAMERA)) {
                finishCamera(true);
            } else {
                pendingPermission = CAMERA;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
            }
        }
    }

    private void finishLocation(boolean allowed) {
        if (locationCallback == null) return;
        GeolocationPermissions.Callback reply = locationCallback;
        locationCallback = null;
        reply.invoke(locationOrigin, allowed, false);
    }

    private void finishCamera(boolean allowed) {
        if (cameraRequest == null) return;
        PermissionRequest reply = cameraRequest;
        cameraRequest = null;
        if (allowed) reply.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else reply.deny();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == NOTIFICATIONS) {
            PrayerAlarms.schedule(this);
            updatePrayerPermissions();
            return;
        }
        if (code != pendingPermission) return;
        pendingPermission = 0;
        if (code == LOCATION) finishLocation(granted(Manifest.permission.ACCESS_COARSE_LOCATION));
        if (code == CAMERA) finishCamera(granted(Manifest.permission.CAMERA));
        processPermissions();
    }

    private final class HeadingBridge {
        @JavascriptInterface public void startHeading(double latitude, double longitude, double altitude) {
            if (!Double.isFinite(latitude) || !Double.isFinite(longitude) || !Double.isFinite(altitude)
                || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return;
            runOnUiThread(() -> {
                stopHeading();
                if (rotationSensor == null) return;
                declination = new GeomagneticField((float) latitude, (float) longitude, (float) altitude,
                    System.currentTimeMillis()).getDeclination();
                lastHeading = 0;
                headingEnabled = sensors.registerListener(MainActivity.this, rotationSensor, SensorManager.SENSOR_DELAY_UI);
            });
        }

        @JavascriptInterface public void stopHeading() {
            runOnUiThread(MainActivity.this::stopHeading);
        }
    }

    private final class PrayerBridge {
        @JavascriptInterface public String getSettings() { return PrayerAlarms.settings(MainActivity.this); }

        @JavascriptInterface public void setOption(String type, boolean enabled) {
            PrayerAlarms.setOption(MainActivity.this, type, enabled);
        }

        @JavascriptInterface public void selectZone(String zone) {
            PrayerAlarms.selectZone(MainActivity.this, zone);
        }

        @JavascriptInterface public void updateSchedule(String zone, String rows) {
            PrayerAlarms.merge(MainActivity.this, zone, rows);
        }

        @JavascriptInterface public void openNotificationPermission() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)
                    && (!getPreferences(MODE_PRIVATE).getBoolean("askedNotifications", false)
                        || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    getPreferences(MODE_PRIVATE).edit().putBoolean("askedNotifications", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATIONS);
                } else {
                    startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                }
            });
        }

        @JavascriptInterface public void openExactAlarmPermission() {
            if (Build.VERSION.SDK_INT >= 31) {
                runOnUiThread(() -> {
                    try {
                        startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            Uri.parse("package:" + getPackageName())));
                    } catch (android.content.ActivityNotFoundException missing) {
                        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName())));
                    }
                });
            }
        }

        @JavascriptInterface public boolean sharePhoto(String jpeg) {
            try {
                Uri uri = PhotoShareProvider.save(MainActivity.this, jpeg);
                runOnUiThread(() -> {
                    Intent send = new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri);
                    send.setClipData(ClipData.newUri(getContentResolver(), "Waktu Solat", uri));
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, "Kongsi gambar"));
                });
                return true;
            } catch (IOException | IllegalArgumentException invalid) {
                return false;
            }
        }
    }

    private void updatePrayerPermissions() {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('prayer-permissions'))", null);
    }

    @Override protected void onResume() {
        super.onResume();
        PrayerAlarms.schedule(this);
        updatePrayerPermissions();
    }

    private void stopHeading() {
        headingEnabled = false;
        sensors.unregisterListener(this);
    }

    @Override public void onSensorChanged(SensorEvent event) {
        if (!headingEnabled || event.timestamp - lastHeading < 80_000_000) return;
        lastHeading = event.timestamp;
        SensorManager.getRotationMatrixFromVector(matrix, event.values);
        double east = -matrix[2];
        double north = -matrix[5];
        double heading = Math.toDegrees(Math.atan2(east, north)) + declination;
        boolean accurate = event.accuracy != SensorManager.SENSOR_STATUS_UNRELIABLE
            && (event.values.length < 5 || event.values[4] < 0 || event.values[4] <= Math.toRadians(25));
        String value = Math.hypot(east, north) < 0.35 ? "null" : Double.toString(heading);
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('kiblat-heading',{detail:{heading:"
            + value + ",accurate:" + accurate + "}}))", null);
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override protected void onStop() {
        stopHeading();
        super.onStop();
    }

    @Override protected void onDestroy() {
        stopHeading();
        web.destroy();
        super.onDestroy();
    }
}
