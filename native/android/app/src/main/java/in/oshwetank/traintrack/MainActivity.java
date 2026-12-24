package in.oshwetank.traintrack;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import java.io.File;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private static long lastRestart = -60000;
    private static boolean cleaned = false;

    /* When Android stops the page's process (low memory, or a page that hangs), the whole
       app would close. Open the screen again instead. Twice within 30 seconds: close. */
    @Override
    public void onCreate(Bundle state) {
        if (!cleaned) { cleaned = true; removeOldScreens(new File(getApplicationInfo().dataDir)); }
        registerPlugin(PhonePlugin.class);
        super.onCreate(state);
        if (getBridge() == null) return;
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = SystemClock.elapsedRealtime();
                if (now - lastRestart < 30000) { finish(); return true; }
                lastRestart = now;
                runOnUiThread(MainActivity.this::recreate);
                return true;
            }
        });
    }

    /* Version 1.x left a service worker that keeps showing its old screens after an update.
       This app never uses one, so delete it before the browser engine starts. Saved routes
       are kept elsewhere ("Local Storage") and are not touched. */
    private static void removeOldScreens(File data) {
        File[] all = data.listFiles();
        if (all == null) return;
        for (File web : all) {
            if (!web.getName().startsWith("app_webview")) continue;
            delete(new File(web, "Service Worker"));
            delete(new File(web, "Default/Service Worker"));
        }
    }

    private static void delete(File f) {
        File[] in = f.listFiles();
        if (in != null) for (File x : in) delete(x);
        f.delete();
    }
}
