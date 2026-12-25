package in.oshwetank.traintrack;

import android.Manifest;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.location.LocationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import java.io.File;
import java.io.FileOutputStream;

/* What a web page cannot do by itself: see and open the phone's location switch, and send a picture. */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {
    private ActivityResultLauncher<IntentSenderRequest> dialog;
    private PluginCall waiting;

    @Override
    public void load() {
        dialog = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall call = waiting;
            waiting = null;
            if (call != null) location(call);
        });
    }

    /* The phone's own "Turn on location?" question. One tap, and the person never leaves the app. */
    @PluginMethod
    public void turnOnLocation(PluginCall call) {
        LocationRequest want = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000).build();
        LocationSettingsRequest ask = new LocationSettingsRequest.Builder().addLocationRequest(want).setAlwaysShow(true).build();
        LocationServices.getSettingsClient(getContext()).checkLocationSettings(ask).addOnSuccessListener(ok -> location(call)).addOnFailureListener(e -> {
            if (!(e instanceof ResolvableApiException) || waiting != null) {
                call.reject("No dialog on this phone");
                return;
            }
            waiting = call;
            try {
                dialog.launch(new IntentSenderRequest.Builder(((ResolvableApiException) e).getResolution()).build());
            } catch (Exception x) {
                waiting = null;
                call.reject("The dialog could not be opened");
            }
        });
    }

    private boolean allowed(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void location(PluginCall call) {
        LocationManager m = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        JSObject o = new JSObject();
        o.put("on", m != null && LocationManagerCompat.isLocationEnabled(m));
        o.put("allowed", allowed(Manifest.permission.ACCESS_FINE_LOCATION) || allowed(Manifest.permission.ACCESS_COARSE_LOCATION));
        call.resolve(o);
    }

    @PluginMethod
    public void openLocation(PluginCall call) {
        open(call, new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        open(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
    }

    /* Answers when the person comes back, so that the app can try again by itself. */
    private void open(PluginCall call, Intent intent) {
        try {
            startActivityForResult(call, intent, "back");
        } catch (Exception e) {
            call.reject("Settings could not be opened");
        }
    }

    @ActivityCallback
    private void back(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve();
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", ""), image = call.getString("image", "");
        try {
            Intent send = new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT, text).setType("text/plain");
            if (image != null && !image.isEmpty() && image.length() < 8_000_000) {
                File dir = new File(getContext().getCacheDir(), "share");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException();
                File file = new File(dir, "my-train.jpg");
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(Base64.decode(image, Base64.DEFAULT)); }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".share", file);
                send.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri("", uri));
            }
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share");
        }
    }
}
