# TrainTrack

Mumbai locals, metro and outstation trains in one light app that works offline. Pick two stations and see every train: platform, fast or slow, AC or not, how late, and where it is. Choose one to follow it to your station and be told when to get off.

Open it at https://oshwetank.github.io/TrainTrack/ (it updates when `main` is updated), or install the APK from this repository.

Not an official railway app. Positions follow the timetable unless the screen says they are live. What the data covers, and its gaps, is in [docs/RESEARCH.md](docs/RESEARCH.md).

## Run it on your computer

```
python3 -m http.server 3737
```
Then open http://localhost:3737. There is nothing to install or build. Add `?at=2026-12-23T08:20` to the address to see the app at another time (only on your own computer).

## What is where

| Folder | What it does |
|---|---|
| `js/engine.js` | The railway: which trains run, where they are, trip planning. No screen code |
| `js/views/` | The screens |
| `js/world/` | The moving window: sky, landmarks, trains, the eleven styles, words about each place, sounds |
| `js/ride.js` | The train you chose: get-off alert, GPS |
| `js/coaches.js` | Train shapes and the coach guide |
| `js/live.js`, `js/config.js` | Live delays, and the settings for them |
| `data/` | The timetables (made by `tools/build_data.py`, do not edit by hand) |
| `proxy/` | Small Cloudflare server that keeps the RailRadar key secret |
| `tools/subset_marathi.py` | Trims the Marathi font to the names in use. Run it again when you add a Marathi name |
| `native/` | The Android and iPhone apps (Capacitor 8) |
| `store/` | Texts, pictures and steps for Google Play and the App Store |
| `tests/` | Checks |

## Live running

Live running is on by default and comes from the server in `proxy/`. The version running there today works for most stations. It refuses about 35 codes (for example Matunga, Kalwa, Ulhasnagar and Karjat side stations) until you deploy the version in this repository. For those, the app asks a nearby station, so it knows the delay but not the platform.

The key goes on the server, never in the app or in GitHub.

1. In the `proxy` folder run `npx wrangler secret put RAILRADAR_API_KEY` and paste the key when it asks.
2. Run `npx wrangler deploy`.

An open list asks once every 3 minutes, and an open train every 2 to 4 minutes. RailRadar's free plan is 500 requests a month for all users together, so check your plan before sharing the app widely.

If the live server fails or its free limit runs out, the app goes back to the timetable and says so.

## Test

```
node --test tests/*.test.mjs
node tests/app.e2e.cjs        # needs Playwright and the local server above
node tests/android-update.cjs  # new Android app over the old one
node tests/stress.cjs         # tries hard to break it, about 2 minutes
```

## The look

Eleven styles: Clear Line comic, Mewar Court miniature, Pattachitra, Horn OK Please truck art, Monsoon Print woodblock, and three superhero-comic styles with our own Mumbai heroes (Pop Dhamaka, Midnight Ink, Sky Deco), and three clean ones with no pictures and nothing moving (Timetable, Executive, Control Room). All painted by code, so the pictures add no image files. The window behind each screen shows the station, hour and train you are looking at. Why it looks this way, and the sources: [docs/DESIGN.md](docs/DESIGN.md).

## Release a new version

Change the version in `js/config.js`, `CACHE` in `sw.js`, `native/android/app/build.gradle` and the Xcode project together. If you add a file, add it to the list in `sw.js`.

## Phones

Android: install the APK. iPhone, iPad, Windows, Mac, Linux: open the web address and choose Add to Home Screen or Install. An APK never works on an iPhone. Store releases: [store/README.md](store/README.md). Security check: [docs/SECURITY.md](docs/SECURITY.md). Privacy: [privacy.html](privacy.html).

## Licence

Code: see `LICENSE`. Data: see [data/LICENSE.md](data/LICENSE.md). Keep the credits in Settings.
