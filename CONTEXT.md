# Project context (version 2)

Version 2 is a rebuild from scratch, asked for by the owner in December 2026. The 1.x code is in git history up to commit 4cfa8e4. `CODING_GUIDELINES.md` and the v1.5.x reports describe 1.x only.

Rules that still hold:
- Plain HTML, CSS and JavaScript. No frameworks, no build step.
- Light, fast and offline first. Running costs stay at or near zero.
- The RailRadar key never appears in app code or in git. It is a Cloudflare Worker secret.
- Never show a guess as live. Every position says where it comes from.
- `data/*.json` comes only from `tools/build_data.py`. Fix the source or the script, not the output.
- Change `VERSION` (js/config.js) and `CACHE` (sw.js) together.
- `js/engine.js` has no screen code, so it can be tested alone.
- Colours come from the tokens at the top of `css/app.css`. Line colours come from the data. Train liveries are in `css/app.css` and `js/coaches.js`.
- All text from data goes through `esc()`.
- Requests to outside servers time out after 8 seconds and fall back to the timetable.

- Every screen must say something the rider can act on. The city map and the scenery picture were removed in 2.1.0 because the owner found them useless. Do not bring them back.
- Going to a new screen adds one history entry, so Back always works: train, list, home. Never call `draw` from `tick` and `tick` from `draw` (that loop crashed 2.0.0).
- Coach positions are shown only with a source (`docs/RESEARCH.md`).
- Every APK must be tested as an update over 1.9.2: its service worker kept showing the old screens. `tools/android/` holds the fix (`start/` goes into the APK's web folder). Never register a service worker inside the Android app.

Decisions, sources and gaps: `docs/RESEARCH.md`.
