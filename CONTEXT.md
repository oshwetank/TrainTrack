# Working rules

- Plain HTML, CSS and JavaScript. No frameworks, no build step.
- Light, fast and offline first. Running costs stay at or near zero.
- The live data key never appears in app code or in git. It is a Cloudflare Worker secret.
- Never show a guess as live. Every position says where it comes from.
- The live feed has gaps. On 24 December 2026 it left out the 10:36 Borivali to Churchgate, which was still boarding at 10:50, and its own report said "10 minutes early". So: a report more than 2 minutes early is not used, and a train the board says nothing about stays in the list for as long as others are late (`unseen` in `js/live.js`). Never hide a train because the feed is silent.
- Cards show where a train starts and ends. Local train numbers are not shown, except when someone searches by number.
- Station boards include outstation trains and locals that are only on the live board, because they use the same platforms.
- `js/platforms.js` holds platforms seen on saved live boards. They show as "usually".
- `data/*.json` comes only from `tools/` (`ferry.json` is kept by hand). Fix the source or the script, not the output.
- Change `VERSION` (js/config.js), `CACHE` (sw.js) and the versions in `native/` together.
- Before a release run `tests/stress.cjs`, never against the real live server. The store answers in `store/README.md` and `privacy.html` must stay true: no trackers, no location sent.
- `js/engine.js` has no screen code, so it can be tested alone.
- Colours come from the tokens at the top of `css/app.css`. Line colours come from the data. Train liveries are in `css/app.css` and `js/coaches.js`.
- All text from data goes through `esc()`.
- Requests to outside servers time out after 8 seconds and fall back to the timetable.

- Every screen must say something the rider can act on, first. The city map with all trains was removed in 2.1.0 because the owner found it useless. Do not bring it back. A still train picture is also out.
- The moving window (`js/world/`, 3.0.0) stays because the owner asked for it. It shows the real place, hour and train type of the screen on top of it. It must never slow the app, cover a control or claim to be live.
- The clean styles (`CLEAN` in `js/world/sky.js`, end of `css/app.css`) show no picture and no train, and must never start the drawing engine. The painted eight must be different art forms, not one drawing in new colours: the owner asked for this twice. Each has its own drawing code in `js/world/styles.js` or `heroes.js`. The heroes are our own. Never copy an artwork, character or logo.
- Small pictures and words about places live in `js/world/places.js`. Add a line only if you are sure it is true.
- Going to a new screen adds one history entry, so Back always works: train, list, home. Never call `draw` from `tick` and `tick` from `draw` (that loop crashed 2.0.0).
- Coach positions are shown only with a source.
- Every APK must be tested as an update over 1.9.2: its service worker kept showing the old screens. `native/` holds the fix (`start/` goes into the APK's web folder). Never register a service worker inside the Android app.

Since 6.0.0, asked for by the owner:
- 6.1.0: `js/netmap.js` is the railway map: our own line diagram, no moving trains, no copy of an official map. Corner points per line are in `LAY`. On screens from 900 px it stands beside home, search and line pages.
- Phone and computer have separate layouts. The computer layout is the `min-width: 900px` block near the middle of `css/app.css`: a side menu, one grid (`--col`, `--gut`) for sign and page.
- The style dial has no empty places and no end: copies of the styles stand before and after the real ones.
- The live supplier is not named in the app, and nothing in the app or in the public documents explains how the app is made. Only the credits that a licence demands are shown (Settings, Legal).
- The first-run screen comes once. After that the app always opens on the trip screen.
- A trip with a change: `js/views/change.js`. Every ride offers five trains, a list without end, and the minutes to spare. Plans use the real delays.
- Fares are ranges and say "about". Buses have no times, because none are published. Boats say that times change.
- Platform plans come from `tools/build_places.py`. A platform number is always a link to `#/p/CODE/n`.
- Sounds are real recordings, off until asked for, and are not fetched before that.

6.2.0:
- The train marker (`js/marker.js`) is a small pin whose tip is the exact position. Do not bring back the big moving train over the station list: the owner could not see where the train was.
- `Net.relay` finds a faster way with one change even when direct trains run. It must beat every direct train by 3 minutes. Shown as "Faster with a change".
- `js/where.js` is the only place that asks for a location. When it fails, it opens a sheet that says how to switch it on. Never fail with only a message at the bottom.
- Outstation: `js/views/out.js` (from and to, number or name, live position) and `js/views/tickets.js` (PNR, message, by hand, reminders). A PNR lookup costs one live request, so it happens only on a tap.
- Shared pictures are drawn on the phone in `js/share.js`. Links use stations and time (`#/w/FROM/TO/minute`), not train ids, because ids change with the timetable.
- Western trains new since 1 September 2026 come from news reports: only their first and last times were published, so `tools/build_data.py` fills the stops from a like train and the app says so. Replace them when the official timetable is at hand.
- `native/android/.../PhonePlugin.java`: location switch, settings screens and picture sharing. The iPhone app uses the browser's own ways.
