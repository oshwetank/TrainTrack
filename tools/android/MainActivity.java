package in.oshwetank.traintrack;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {
    private static long lastRestart = -60000;

    /* When Android stops the page's process (low memory, or a page that hangs), the whole
       app would close. Open the screen again instead. Twice within 30 seconds: close. */
    @Override
    public void onCreate(Bundle state) {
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
}
