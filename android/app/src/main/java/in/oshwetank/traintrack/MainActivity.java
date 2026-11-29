package in.oshwetank.traintrack;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String APP = "https://traintrack.invalid";
    private static final String API = "https://traintrack-proxy.oshwetank.workers.dev";
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isOrigin(uri, API) && uri.getPath().startsWith("/proxy/v1/") && !request.isForMainFrame()) return null;
                String path = uri.getEncodedPath();
                if (isOrigin(uri, APP) && "GET".equals(request.getMethod()) && path != null
                        && path.matches("/[A-Za-z0-9_./-]+") && !path.contains("..")) {
                    String ext = MimeTypeMap.getFileExtensionFromUrl(path);
                    String mime = "js".equals(ext) ? "text/javascript" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    try {
                        return new WebResourceResponse(mime, "UTF-8", getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { /* Absent bundled resource. */ }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                        java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isOrigin(uri, APP)) return false;
                if (request.isForMainFrame() && request.hasGesture()) {
                    Intent external = null;
                    if (isOrigin(uri, "https://wa.me")) external = new Intent(Intent.ACTION_VIEW, uri);
                    if ("tel:139".equals(uri.toString())) external = new Intent(Intent.ACTION_DIAL, uri);
                    if (external != null) {
                        try { startActivity(external); }
                        catch (ActivityNotFoundException ignored) {
                            Toast.makeText(MainActivity.this, "No app can open this link.", Toast.LENGTH_SHORT).show();
                        }
                    }
                }
                return true;
            }
        });
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::navigateBack);
        }
        if (state == null || web.restoreState(state) == null) web.loadUrl(APP + "/index.html");
    }

    private static boolean isOrigin(Uri uri, String origin) {
        return origin.equals(uri.getScheme() + "://" + uri.getEncodedAuthority());
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    // Only older Android versions dispatch this callback. API 33+ registers above.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed() { navigateBack(); }

    private void navigateBack() {
        if (web.canGoBack()) web.goBack();
        else finish();
    }
}
