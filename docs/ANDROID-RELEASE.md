# TrainTrack Android release

TrainTrack packages its web interface, indicative timetables and disruptions inside the Android app. Online features contact the project's HTTPS Cloudflare Worker. The package ID is `in.oshwetank.traintrack`, minimum Android 8, target API 36. Confirm package ownership before the first Play upload, since Play keeps that identifier.

## Enable live data

Use a Cloudflare account with access to the existing `traintrack-proxy.oshwetank.workers.dev` service. From the repository, run:

```sh
cd proxy
npx wrangler@4 login
npx wrangler@4 secret put RAILRADAR_API_KEY
npx wrangler@4 deploy
```

Enter the key at the secret prompt. The Android package requires the updated origin allowlist even if the web app already has live access. The packaged app, browser and repository contain no provider key. If you deploy on a different hostname, update the Worker URL in js/railradar.js, index.html (CSP), sw.js and MainActivity.java before rebuilding.

Check both origins after deployment. A successful lookup includes a JSON success envelope and a matching Access-Control-Allow-Origin header.

```sh
for origin in https://traintrack.invalid https://oshwetank.github.io; do
  curl -is -H "Origin: $origin" 'https://traintrack-proxy.oshwetank.workers.dev/proxy/v1/lookup/search/stations?q=Delhi&limit=1'
done
```

The Worker limits requests per IP and Cloudflare location. Origins are a browser control, not client authentication. Set a provider usage alert or quota appropriate to your plan. Confirm production redistribution rights and endpoint access with RailRadar.

## Build and test

Use JDK 17, Android SDK platform 36 and Build Tools 35.0.0. From the repository:

```sh
node --test tests/*.mjs
cd android
./gradlew lintRelease assembleDebug bundleRelease
```

Use Android Studio or adb to install app/build/outputs/apk/debug/app-debug.apk for testing. The unsigned bundle is app/build/outputs/bundle/release/app-release.aab. For browser regression testing, serve the repository over localhost:3000 and run node tests/browser-check.cjs with Playwright and its Chromium installed. APP_URL and CHROME_BIN override the defaults.

## Play submission

1. Sign the release bundle with your upload key using Android Studio’s **Generate Signed Bundle / APK** wizard and enable Play App Signing in Play Console. Keep the upload key private. Increase versionCode for each later submission.
2. Publish privacy.html at a public HTTPS URL and open it anonymously. Confirm the maintainer contact and hosting/retention details. Include a support email in your listing. Review the Data safety form against your deployed Worker logging and the provider agreement. Online lookups transmit station, train and date selections to Cloudflare and RailRadar. Device-local preferences and recent stations stay on device.
3. Upload to internal testing first. Test fresh install offline, relaunch, journey selection, system Back, rotation, keyboard insets, privacy navigation, external dialler/sharing and live requests with your key. Check on a small handset and the latest Android. Run the Play pre-launch report and resolve device-specific failures.
4. Complete content rating, audience, ads and applicable developer-account testing requirements. Describe the service as independent. Home uses an indicative bundled timetable, including placeholder Metro data. Verify it before advertising current Metro departures. Live coverage depends on provider reports. Browser departure reminders require supported notifications; the Android WebView shows their availability.

[Google Play target API requirements](https://developer.android.com/google/play/requirements/target-sdk) · [Play App Signing](https://developer.android.com/studio/publish/app-signing) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
