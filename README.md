# TrainTrack

Mumbai locals, metro and outstation trains in one light app that works offline. Pick two stations and see your next train, where it should be right now, and when to get off.

Open it at https://oshwetank.github.io/TrainTrack/ (it updates when `main` is updated), or install the APK from this repository.

Not an official railway app. Positions follow the timetable unless the screen says they are live. What the data covers, and its gaps, is in [docs/RESEARCH.md](docs/RESEARCH.md).

## Run it on your computer

```
python3 -m http.server 3737
```
Then open http://localhost:3737. There is nothing to install or build. Add `?at=2026-12-23T08:20` to the address to see the app at another time.

## What is where

| Folder | What it does |
|---|---|
| `js/engine.js` | The railway: which trains run, where they are, trip planning. No screen code |
| `js/views/` | The screens |
| `js/scene.js`, `js/map.js` | The moving train and the city map |
| `js/live.js`, `js/config.js` | Live delays, and the settings for them |
| `data/` | The timetables (made by `tools/build_data.py`, do not edit by hand) |
| `proxy/` | Small Cloudflare server that keeps the RailRadar key secret |
| `tests/` | Checks |

## Turn on live delays

The key goes on the server, never in the app or in GitHub.

1. In the `proxy` folder run `npx wrangler secret put RAILRADAR_API_KEY` and paste the key when it asks.
2. Run `npx wrangler deploy`.
3. In the app: Settings, then **Show live delays**.

If the live server fails or its free limit runs out, the app goes back to the timetable and says so.

## Test

```
node --test tests/*.test.mjs
node tests/app.e2e.cjs        # needs Playwright and the local server above
```

## Release a new version

Change the version in `js/config.js` and `CACHE` in `sw.js` together. If you add a file, add it to the list in `sw.js`.

## Licence

Code: see `LICENSE`. Data: see [data/LICENSE.md](data/LICENSE.md). Keep the credits in Settings.
