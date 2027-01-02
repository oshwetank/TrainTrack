# Working rules

- Plain HTML, CSS and JavaScript. No frameworks, no build step.
- Light, fast and offline first. Running costs stay at or near zero.
- The live data key never appears in app code or in git. It is a Cloudflare Worker secret.
- Never show a guess as live. Every position says where it comes from.
- The live feed has gaps. On 24 December 2026 it left out the 10:36 Borivali to Churchgate, which was still boarding at 10:50, and its own report said "10 minutes early". But on 28 December the 14:45 Churchgate to Virar really left Mumbai Central at 14:42, and the app hid that. So: up to 5 minutes early on a board is believed, except at a train's first station. In a train's own report, more than 2 minutes early counts only if it was seen leaving its first station and at two more. An early forecast alone never moves a train to "left" before its printed time; a report that it has left does, at once (`passed`). And a train the board says nothing about stays in the list for as long as others are late (`unseen` in `js/live.js`). Never hide a train because the feed is silent.
- Cards show where a train starts and ends. Local train numbers are not shown, except when someone searches by number.
- Station boards include outstation trains and locals that are only on the live board, because they use the same platforms.
- `js/platforms.js` holds platforms seen on saved live reports. They show as "usually" for that train and "likely" for others of its kind (`likely` in `js/live.js`: same way, and slow or fast over the whole run; right in 616 of 629 checks). Where a train starts, any platform is possible, so only the live board knows. The live source has its own codes for Sion, Seawoods and Kanjurmarg (`ASK`), and Dadar is two boards there (DDR, DR).
- `data/*.json` comes only from `tools/` (`ferry.json` is kept by hand). Fix the source or the script, not the output.
- Change `VERSION` (js/config.js), `CACHE` (sw.js) and the versions in `native/` together.
- Before a release run `tests/stress.cjs`, never against the real live server. The store answers in `store/README.md` and `privacy.html` must stay true: no exact location sent, no route tied to an email or phone number, nothing collected before a yes except the daily count.
- `js/engine.js` has no screen code, so it can be tested alone.
- Colours come from the tokens at the top of `css/app.css`. Line colours come from the data. Train liveries are in `css/app.css` and `js/coaches.js`.
- All text from data goes through `esc()`.
- Requests to outside servers time out after 8 seconds and fall back to the timetable.

- Every screen must say something the rider can act on, first. The city map with all trains was removed in 2.1.0 because the owner found it useless. Do not bring it back. A still train picture is also out, except the one in "Where to stand".
- The moving window (`js/world/`, 3.0.0) stays because the owner asked for it. It shows the real place, hour and train type of the screen on top of it. It must never slow the app, cover a control or claim to be live.
- The clean styles (`CLEAN` in `js/world/sky.js`, end of `css/app.css`) show no picture and no train, and must never start the drawing engine. The painted eight must be different art forms, not one drawing in new colours: the owner asked for this twice. Each has its own drawing code in `js/world/styles.js` or `heroes.js`. The heroes are our own. Never copy an artwork, character or logo.
- Small pictures and words about places live in `js/world/places.js`. Add a line only if you are sure it is true.
- Going to a new screen adds one history entry, so Back always works: train, list, home. Never call `draw` from `tick` and `tick` from `draw` (that loop crashed 2.0.0).
- Coach positions are shown only with a source.
- Every APK must be tested as an update over 1.9.2: its service worker kept showing the old screens. `native/` holds the fix (`start/` goes into the APK's web folder). Never register a service worker inside the Android app.

Since 6.0.0, asked for by the owner:
- 6.1.0: `js/netmap.js` is the railway map: our own line diagram, no moving trains, no copy of an official map. Corner points per line are in `LAY`. On screens from 900 px it stands beside home, search and line pages.
- Phone and computer have separate layouts. The computer layout is the `min-width: 900px` block near the middle of `css/app.css`: a side menu, one grid (`--col`, `--gut`) for sign and page.
- Styles are chosen from small pictures of the app (`worldPicker`, `mini` in `js/world/window.js`), in three groups: clean, woven, painted. The old dial is gone: the owner found it broken. Quick taps must not start overlapping view transitions, which crashed a slow phone (tests/stress.cjs).
- The live supplier is not named in the app, and nothing in the app or in the public documents explains how the app is made. Only the credits that a licence demands are shown (Settings, Legal).
- The first-run screen comes once: city or long distance, then the look. After that the app opens on what is used (`opensFar` in `js/store.js`): the setting, then a train being followed, then habit.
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

6.3.0:
- The app remembers the last lateness it heard, also without internet (`known` in `js/live.js`), and says how old it is. Late trains stand in a strip above "Coming next".
- `js/views/door.js` is the whole trip: local part, change, outstation train, or the other way round. 30 minutes in hand where a train starts, 20 where it calls.
- Cities: `js/cities.js` lists them, `data/city/<id>.json` holds one each, in the shape of `local.json` plus its own fares, first stations and `hubs` (which of its stations stands for which big railway station). Built by `tools/build_cities.py`. To add one: a pack, a line in `CITIES`, its name in the checks in `js/store.js`. Changing city loads the app again. Codes start with the city's letters, so a link opens the right city.
- Only Mumbai has local trains, live times, buses and platform plans. A city says how old its times are (`short`, `note`, `tip`). Never leave that out: the Delhi times are from early 2024.
- The map of another city is worked out from the real places of the stations (`auto` in `js/netmap.js`).
- `data/india.json` (640 KB zipped) holds every other train of India. It is fetched once, when somebody first looks for a far station, and kept by `sw.js` (`EXTRA`).
- `proxy/backup.js` is the second live supplier. It turns answers into the first one's shape. Off until its key is set. Its field names come from the supplier's documents; it has not been tried with a real key.
- Kolkata and Chennai suburban trains: no open timetable was found. Do not fill the gap with guesses.
- 6.3.1: on a first visit the city file arrives before `sw.js` can keep it, so `js/app.js` asks for it once more when the worker takes over.

6.4.0:
- Signing in and usage, asked for by the owner. `js/people.js` and `js/views/join.js` in the app, `proxy/people.js` and `proxy/owner.js` on the server. The owner chose: asked on the first open with a Skip, routes kept apart from the email, email first and SMS ready.
- Two Durable Objects, `People` and `Usage`. No field may join them, and no request may carry both. A test checks this.
- The app asks the server (`GET /join`) what is switched on. Without the secrets nothing is asked, sent or shown, so the app can go live before the server.
- The sign-in shows only on the home screen, once. A link to a train always opens the train. The app never waits for the server.
- Usage is sent when the app opens and when it is put away, not at each tap. All writes have daily limits far below the free plan's 100,000, because going over it would stop the live trains too.
- Tests: `tests/people.test.mjs` (server) and `tests/people.e2e.cjs` (the app against the real server code).
- 6.4.1: leaving Settings reset the style to the first one, because the dial has no width once it is off the screen (`lay` in `js/world/window.js`). The dial now never chooses without a width. The last metro of the night has a published time (`sailEnd`, `lastSail` in `js/engine.js`): offer it, never a time after it, and count it to the evening before once it is past midnight.
- 6.5.0: AC trains are blue and ladies' trains pink, the same in all styles (`.k-ac`, `.k-ladies` at the end of `css/app.css`; `kindOf`, `kindCls`, `kindTag` in `js/ui.js`). Any new list of trains must use them. An ordinary train never gets either colour. A label with a picture always says it too. Tests check that the colours are readable and far enough from each other and from every style's ordinary card.
- 6.5.1, for Google Play: `terms.html` and `delete.html` beside `privacy.html`. The service worker must let these three open as pages, not answer with the app. The store description and Settings, Legal link the official railway sites, which Google asks of apps that show government information. The owner is a trader and will add a paid upgrade later: the app goes up as free, because a free app can never become a paid download.
- 7.0.0: renamed from TrainTrack to RailVega, with the Track R mark: an R made of two rails with a red signal (`js/mark.js`; the plain one for small sizes, `full` with sleepers for icons). `tools/icons.cjs` draws every icon from it. The app ID is `in.oshwetank.railvega` and can never change after the first Play upload. The website address, the server address, the storage key `traintrack2` and the cache name stay, or people lose their trips. The name was RailVista for a few days and never went live: railvista.in is another train app, so never use it.
- 7.0.0: train cards say one thing once: status, place, arrival and number of stops. The full list of stops is on the train's own page. Trains that have left are behind a button. `js/approach.js` shows the next train coming down the line, hollow when it is only the timetable.
- 7.0.0, from a real trip on 30 December (the 10:26 fast, Borivali to Dadar): the last report said 8 minutes late at Bandra, the train then crawled, and the app ran it on by the clock and said it had reached Dadar 9 minutes too early. The rules since then:
- 7.0.0, 30 December, Prabhadevi: the 10:55 pm slow was in the timetable and left at 10:58, but with no live board for the station the app called every train gone one minute after its printed time. `unseen` in `js/live.js` now keeps a local train 10 minutes (`QUIET`; 3 where it starts) as "not seen yet", never as live. `perhaps` marks such a train: it is never called the next, the fastest or due now, and the approach strip skips it.
- 7.0.0: the live service knows some of our trains by another number (late evening on the Western line is off by one). A station board shows which (`learn`), and `live.alias` remembers it so the train's own page can ask by the right number. An answer is still checked against start, end and time.
- 7.0.0: "Faster with a change" is compared with every direct train that can still be caught, not only with later ones.
- 7.0.0: station names in titles and on the first screen wear the plain bold Anek in the styles whose own letters are thin or ornate; those letters stay on headings. Trains that have left are not greyed: the time and the route always wear full ink. Night AC blue is one step deeper so its text reads better.
  - **A train is never past a stop that nobody has reported.** `live.js hold()` parks it before the next unreported stop and `engine.held()` makes it later by the minute, while the reports are fresh and for 45 minutes at most (12 if only a station board has seen it). `settle()` runs on every tick, before anything is drawn.
  - **A time that has happened never changes.** Real times are kept per station in `live.times` (`mark`, `wentAt`, `leftAt`). A passed station nobody reported shows only its printed time. Never add today's lateness to a station that is behind the train.
  - **"Reached" needs a report, GPS or a tap.** Without one it is "Should be at".
  - A tap or a GPS reading gives way to a newer report that sees the train further on.
  - **The printed time is the train's name** (it is what the station board shows): `ui.js times()` puts it first, large and never struck through, with "comes 10:40" beside it.
- "Where to stand" shows pictures of a 3D model: `tools/model/train.js` is the model and `render.cjs` makes `img/train/*.webp`. Never edit the pictures by hand. This is the one place for a still train picture. No paragraphs there: colours, numbers and one short line when the coach positions are not certain.
- 7.0.1: the train list holds its place while the first live answer is on its way (`lateWait`, blurred shapes the same size as the late strip), gives up after three seconds, and ignores a tap for a third of a second after the order changes. Colours with a meaning are named by their job at the top of `css/app.css`. `index.html` lists every starting module (a test keeps it true). `icons/icon.svg` is the sharp logo; the link picture is `store/og-1200x630.jpg` (`CARDS=1 node store/shots.cjs`). A screen with no `.sky` paints no scene behind it.
- 7.1.0, the owner: "professional" never meant black and white, and the richest styles must not be tucked away. The first screen is a wall of four travel posters (`posters` in `js/world/window.js`), one tap each, no Continue button. The second shows all 16 styles in one mixed row, richest first (`PICKS`), and starts on Indigo Block (`START`). The Clean styles have real colour now: midnight and amber, royal blue, station red on cream, petrol. Never let a style go back to black, white and grey.
- 7.1.0, platforms: `likely` in `js/live.js` also covers first and last stops, looks at trains that share a track one station away, and may name two platforms. A test hides each sighting and asks: it must be right 95 times in 100. `tools/learn_platforms.mjs` adds a day of our own sightings to `js/platforms.js`. Metro lines have no open source of platform numbers: show the direction, never copy another app's numbers.
- 7.1.0, sharing: `halts` in `js/share.js`. The picture and the message name the last stop (with the time it left), the next stop (time, minutes, platform) and the arrival. Never a station the train only runs through; the live service's "near" is not for people.
