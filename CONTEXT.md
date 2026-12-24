# Project context (version 2)

Version 2 is a rebuild from scratch, asked for by the owner in December 2026. The 1.x code is in git history up to commit 4cfa8e4. `CODING_GUIDELINES.md` and the v1.5.x reports describe 1.x only.

Rules that still hold:
- Plain HTML, CSS and JavaScript. No frameworks, no build step.
- Light, fast and offline first. Running costs stay at or near zero.
- The RailRadar key never appears in app code or in git. It is a Cloudflare Worker secret.
- Never show a guess as live. Every position says where it comes from.
- The live feed has gaps. On 24 December 2026 it left out the 10:36 Borivali to Churchgate, which was still boarding at 10:50, and its own report said "10 minutes early". So: a report more than 2 minutes early is not used, and a train the board says nothing about stays in the list for as long as others are late (`unseen` in `js/live.js`). Never hide a train because the feed is silent.
- Cards show where a train starts and ends. Local train numbers are not shown, except when someone searches by number.
- Station boards include outstation trains and locals that are only on the live board, because they use the same platforms.
- `js/platforms.js` holds platforms seen on saved live boards. They show as "usually".
- `data/*.json` comes only from `tools/build_data.py`. Fix the source or the script, not the output.
- Change `VERSION` (js/config.js), `CACHE` (sw.js) and the versions in `native/` together.
- Before a release run `tests/stress.cjs`, never against the real live server. The store answers in `store/README.md` and `privacy.html` must stay true: no trackers, no location sent.
- `js/engine.js` has no screen code, so it can be tested alone.
- Colours come from the tokens at the top of `css/app.css`. Line colours come from the data. Train liveries are in `css/app.css` and `js/coaches.js`.
- All text from data goes through `esc()`.
- Requests to outside servers time out after 8 seconds and fall back to the timetable.

- Every screen must say something the rider can act on, first. The city map with all trains was removed in 2.1.0 because the owner found it useless. Do not bring it back. A still train picture is also out.
- The moving window (`js/world/`, 3.0.0) stays because the owner asked for it. It shows the real place, hour and train type of the screen on top of it. It must never slow the app, cover a control or claim to be live. How and why: `docs/DESIGN.md`.
- The clean styles (`CLEAN` in `js/world/sky.js`, end of `css/app.css`) show no picture and no train, and must never start the drawing engine. The painted eight must be different art forms, not one drawing in new colours: the owner asked for this twice. Each has its own drawing code in `js/world/styles.js` or `heroes.js`. The heroes are our own. Never copy an artwork, character or logo.
- Small pictures and words about places live in `js/world/places.js`. Add a line only if you are sure it is true.
- Going to a new screen adds one history entry, so Back always works: train, list, home. Never call `draw` from `tick` and `tick` from `draw` (that loop crashed 2.0.0).
- Coach positions are shown only with a source (`docs/RESEARCH.md`).
- Every APK must be tested as an update over 1.9.2: its service worker kept showing the old screens. `native/` holds the fix (`start/` goes into the APK's web folder). Never register a service worker inside the Android app.

Decisions, sources and gaps: `docs/RESEARCH.md`.
