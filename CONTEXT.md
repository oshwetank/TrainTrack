# TrainTrack — Full Development Context & Handoff Document

> **Purpose:** Every LLM or developer starting a new session on this project must read this file first.
> It is the single authoritative source of what happened, why decisions were made, what broke,
> what was fixed, and what to do next. Git log alone cannot tell you the "why."

---

## 1. Project Identity

| Field | Value |
|-------|-------|
| App name | TrainTrack |
| Description | Zero-ads, zero-framework Mumbai Local + Metro train tracker PWA |
| Live URL | https://oshwetank.github.io/TrainTrack/ |
| Repo | https://github.com/oshwetank/TrainTrack |
| Current version | **v2.0.0** |
| Stack | Vanilla ES6+, CSS custom properties, Service Worker, IndexedDB |
| Deploy | GitHub Pages from `main` branch — push to main = live in ~60 seconds |

### What the app does
- Shows next departures for Mumbai Local (Western, Central, Harbour, Trans-Harbour) and Metro (Line 1 Aqua, 2A Red, 7 Yellow) lines
- Saves favourite journeys, shows departure countdowns, sends walk-time alerts via Notification API
- Works fully offline after first load (Service Worker + IndexedDB cache)
- Shows RailRadar's live station board (real trains, platforms, delays) for the chosen suburban station via a Cloudflare Worker proxy; falls back to the built-in timetable

---

## 2. Non-Negotiable Rules

These rules are the law. Breaking them creates bugs that are very hard to trace.

1. **No JavaScript frameworks.** Vanilla ES6+ only. No React, Vue, npm packages.
2. **All CSS color values must use design tokens.** No hardcoded hex values outside `css/design-system.css`. Run `grep "#" css/*.css` to check — only design-system.css should have hex values.
3. **`schedules.json` is read-only.** Never modify it directly. Use `data_updater.js` in `scripts/`.
4. **Every network request must have an 8-second timeout.** Use `timeoutSignal(8000)` from `js/utils/dataUtils.js`.
5. **One HTML file.** All views render inside `index.html`. No new HTML pages.
6. **No new files without confirming with the user first.**
7. **Never commit to a branch other than `main`** (or a feature branch the user explicitly creates).
8. **The bottom nav `<nav class="bottom-nav">` must remain OUTSIDE `.home-container`** in `index.html`. This was the root cause of the v1.5.0–v1.5.2 routing bug — see Section 6.

### CSS import order in `css/styles.css` — ORDER MATTERS

```
design-system.css   ← tokens only, no rules
components.css      ← shared UI components
home.css            ← home view + bottom nav styles
journey-tracker.css ← journey tracker view
search.css          ← search overlay
alerts.css          ← alerts + settings views + stop-dot styles
legacy.css          ← INTENTIONALLY EMPTY — do not add rules here
```

**Critical:** If you ever add a new CSS file, import it BEFORE `legacy.css`. If you add rules TO `legacy.css`, they will override everything above (same as when the file was full — that was the v1.5.0–v1.5.2 root bug).

---

## 3. File Map

### Root files

| File | Role | Edit? |
|------|------|-------|
| `index.html` | App shell — all views, single page | Yes — carefully |
| `sw.js` | Service Worker — caching, push, background sync | Yes — bump `CACHE_VERSION` on every deploy |
| `manifest.json` | PWA manifest — icons, display, shortcuts | Rarely |
| `schedules.json` | Static train timetable (154 trains, 4 lines) | NEVER directly — use `scripts/data_updater.js` |
| `disruptions.json` | Static disruption alerts (5 items) | Update for real disruptions |

### `css/` files

| File | Role |
|------|------|
| `design-system.css` | All CSS custom property tokens. THE ONLY FILE with hex values. |
| `components.css` | Shared components: badges, cards, loading spinners, buttons, journey chips |
| `home.css` | Home view, hero card, line tabs, train list, bottom nav CSS |
| `journey-tracker.css` | Journey tracker view — timeline, ETA display, SOS/notify buttons |
| `search.css` | Full-screen search overlay |
| `alerts.css` | Secondary views (alerts + settings), alert cards, toggle switches, walk-time stepper, stop-dot timeline |
| `legacy.css` | **Empty.** Keep it empty. File must exist for SW cache. |

### `js/app.js` — the core module

The entire app lives in one IIFE that exposes `window.TrainTrack`. Internal modules:

| Module | What it does |
|--------|-------------|
| `TrainTrack.Config` | Frozen constants — API URLs, localStorage keys, IDB config, version, line IDs |
| `TrainTrack.Store` | localStorage (prefs, favourites) + IndexedDB (schedule cache) |
| `TrainTrack.API` | Stale-While-Revalidate fetch wrapper. `loadSchedules()`, `fetchLiveArrivals()`, `fetchTrainLive()`, `hydrateBatch()` |
| `TrainTrack.Search` | O(n) prefix-match station autocomplete. Call `Search.index(data)` on boot, then `Search.query(text)` |
| `TrainTrack.App` | `boot()` — init sequence. `_renderHome()`, `_renderSavedJourneys()`, `_updateCountdowns()` |

### `js/components/`

| File | Role |
|------|------|
| `bottomNav.js` | **View router** (since v1.8.0) — the only code that shows/hides home, tracker, search, alerts, settings. `showView(name)`, `registerViewHooks(name, { onShow, onHide })`, `currentView()`, `initBottomNav()`, `setActiveViewToHome()` |
| `trainCard.js` | `createTrainCard(train, opts)` — returns a `<div>` with live-update method |
| `journeyTracker.js` | Full-screen journey tracker. `initJourneyTracker(train, backCallback)`, `renderJourneyTimeline(train)`, `updateETA()` |
| `alertsView.js` | Async loads `disruptions.json`, renders alert cards into container |
| `settingsView.js` | Renders settings controls (toggles, walk-time stepper) with localStorage persistence |
| `searchUI.js` | Full-screen search overlay. Recent searches via localStorage, autocomplete via `Search.query()` |

### `js/utils/`

| File | Role |
|------|------|
| `timeUtils.js` | `getGreeting()`, `calculateCountdown(HH:MM)` → "45 minutes"/"Departed"/"Departing now", `parseTimeString()`, `formatTime()`, `calculateETA()` |
| `dataUtils.js` | `getNextDepartures()`, `normalizeSchedules()`, `stationName()`, `boardToTrains()`, `liveTrainToTrain()`, `escapeHTML()`, `timeoutSignal(ms)` |
| `stateMachines.js` | Pure, DOM-free state models (since v1.8.0): live/alerts resource record (`resourceReducer`, `shouldFetch`, `liveState`), `createScheduler`, departure `alertStep`, favourites `toggleFavourite`, `createSession`, router `routeTransition`. Unit-tested in `tests/`. |

### `proxy/`

Cloudflare Worker that proxies requests to RailRadar API, adding CORS headers. Deployed at `traintrack-proxy.oshwetank.workers.dev`. The `RAILRADAR_BASE` in `Config` points here.

---

## 4. Design System — Amber Dawn

All tokens live in `css/design-system.css`. Use these — never hardcode.

### Brand & Backgrounds
```
--primary:       #E55934   ← terracotta (Western line + brand colour)
--primary-dark:  #7A3F25   ← WCAG AA on light; use for text/borders over --primary
--primary-light: #FAC9BB   ← light tint; use ONLY as a background, never for text
--background:    #FDFBF7   ← warm off-white app background
--surface:       #FFFFFF   ← card/panel background
--surface-low:   #F5F3EE   ← slightly tinted; used for input backgrounds, chips
```

### Line Colours (what shows on tabs and card left borders)
```
--western:       #E55934   ← orange-red
--central:       #B91C1C   ← dark red
--harbour:       #1D4ED8   ← blue
--trans-harbour: #15803D   ← green
--metro-aqua:    #009688   ← teal (Metro Line 1)
--metro-red:     #E53935   ← bright red (Metro 2A)
--metro-yellow:  #F9A825   ← amber (Metro 7)
```

### Status & Tints
```
--success: #38B000 | --success-tint: #D1FAE5
--warning: #F57C00 | --warning-tint: #FEF3C7
--danger:  #D32F2F | --danger-tint:  #FEE2E2
           --info-tint:    #EDE9FE
           --neutral-tint: #F3F4F6
```

### Typography
```
--font-heading: 'Outfit', system-ui       ← all h1–h6
--font-body:    'Be Vietnam Pro', system-ui ← all body text
```
Fonts loaded from Google Fonts via `@import url(...)` in `css/styles.css`.

### Spacing & Radius
```
--space-xs: 4px | --space-sm: 8px | --space-md: 16px | --space-lg: 24px | --space-xl: 32px
--radius-sm: 4px | --radius-md: 8px | --radius-lg: 24px | --radius-full: 9999px
```

---

## 5. Development Timeline

### March 2026 — Project Start (v0 → v1.2)

**What happened:** Project started as "Antigravity" and was renamed to TrainTrack. The first meaningful codebase was a monolithic `app.js` with inline HTML templates, a single CSS file, and a basic Service Worker.

Key early decisions:
- **Single `window.TrainTrack` namespace IIFE** — chosen so DevTools inspection is easy with no bundler. `window.TrainTrack.Store`, `.API`, `.Search` etc. are all accessible from the console.
- **IndexedDB for schedule cache** — `schedules.json` is 150KB+ uncompressed. IDB stores it so second load is instant even on 2G.
- **Cloudflare Worker proxy** — RailRadar API has no CORS headers. The proxy at `traintrack-proxy.oshwetank.workers.dev` adds them. Without it, all live data calls fail in the browser.
- **`schedules.json` as static seed** — the app always renders from static data first, then hydrates live. This means the app is always usable, even with zero connectivity.

Bug encountered: Station codes in `schedules.json` didn't match what RailRadar's API expected. Fixed by cross-referencing IR station code database.

### April 7, 2026 — v1.3 & v1.4

**What happened:** Feature expansion — 150+ trains, platform numbers, disruption tracking, crowd estimation, SOS contacts, mega-block banner, leave-by calculator.

Key decisions:
- **`disruptions.json`** as a separate static file for service alerts — keeps `schedules.json` focused on timetable data.
- **SW cache version bumping** — discovered that returning users see old cached code if you don't bump `CACHE_VERSION` in `sw.js`. This is a recurring trap: every deploy with CSS/JS changes MUST bump the cache version or old users see broken UI.
- **IDB_VERSION** — if you change the IndexedDB schema, you must bump `Config.IDB_VERSION` or Chrome silently ignores the `onupgradeneeded` handler.

### April 11–14, 2026 — Amber Dawn Redesign (v1.4.1 → v1.5.0 pre-release)

**What happened:** A major UI overhaul was started — "Amber Dawn" design system replacing the original dark-theme design. This is where the CSS file split happened (design-system.css, components.css, home.css, etc.).

**Critical mistake made here:** During the redesign, `legacy.css` was created to hold old rules while the new files were being written. The file was added as the LAST import in `styles.css`. As new rules were added to `home.css`, `components.css` etc., `legacy.css` silently overrode all of them because it came later in the cascade. This was not discovered until v1.5.3.

Key architectural decisions made:
- **ES module split** — `app.js` now imports from `js/components/` and `js/utils/` modules. The IIFE still wraps everything but ES module imports are at the top.
- **`escapeHTML()` on all user-visible strings** — XSS protection. Every string from `schedules.json` that goes into `innerHTML` must be escaped.
- **`data-departure` attribute for countdowns** — instead of re-rendering entire train cards every 60 seconds, departure times are stored as `data-departure="HH:MM"` attributes. `_updateCountdowns()` reads these and updates only the text nodes. Zero DOM re-renders for updates.

### April 14, 2026 — v1.5.0 Release

**What happened:** First "complete" version shipped with all features: Western/Central/Harbour/Trans-Harbour + 3 Metro lines, search, recent searches, saved journeys, alerts view, settings view, journey tracker, notification API.

**Bug discovered post-release:** Search module (`Search.index()`) was being called before `schedules.json` loaded. Fixed by ensuring `Search.index(data)` is called inside the `loadSchedules()` callback, not in a separate `DOMContentLoaded` handler.

### April 25–26, 2026 — v1.5.1 & v1.5.2

**What happened:** A live audit revealed multiple issues. A hotfix patch (v1.5.1) addressed crashes and dark mode. Then v1.5.2 implemented a larger UI overhaul: conic-gradient countdown ring on hero card, countdown pills on train cards, line-coloured border stripes, better search styling, journey badge improvements.

**Why v1.5.2 still looked broken in the live test:** The changes were correct in the source files, but `legacy.css` (imported last) was overriding the new CSS. The live tester at 3 AM saw old styles. The SW cache version was bumped to v1.5.2 in `sw.js` but `Config.VERSION` in `app.js` still said `v1.5.0`. Version inconsistency everywhere.

The live test also revealed a routing bug: Alerts and Settings views were "appending below" the home view instead of replacing it.

### April 26, 2026 — v1.5.3 Root Cause Audit

**What happened:** Full audit of every file revealed 9 compounding bugs. All fixed in a single commit.

**The 9 bugs and why they happened:**

1. **`legacy.css` imported last** — entire alternate design system ("Kinetic Nocturne") overrode `--primary` (amber vs terracotta), all train card styles, nav styling, fonts. Every CSS improvement from v1.5.2 was invisible. Fix: emptied `legacy.css`.

2. **`<nav class="bottom-nav">` inside `.home-container`** — `display: none` on a parent hides ALL descendants, including `position: fixed` children. So hiding home for Alerts/Settings hid the navigation bar. Fix: moved nav outside home-container in `index.html`.

3. **`_hideAll()` never reset secondary view display to `none`** — secondary views stayed `display: block` (invisible via opacity) after first navigation, taking up layout space below home content ("append below" bug). Fix: added `el.style.display = 'none'` in `_hideAll()`.

4. **`LINE_COLORS` in `Config` had wrong values** — `western: '#3b82f6'` (blue) instead of `'#E55934'` (terracotta). Completely wrong. And the map was never used anywhere in the code. Fix: removed it.

5. **Pseudo-element stop dots conflicting with real elements** — `journey-tracker.css` used `::before` pseudo-elements to render timeline dots, but `journeyTracker.js` renders real `<div class="stop-dot">` elements. Both showed up simultaneously — two dots per stop. Fix: removed `::before` rules from journey-tracker.css.

6. **`.empty-hero` defined in both `components.css` and `home.css`** — conflicting properties. `components.css` set `color: var(--text-secondary)` (gray), which interfered with `home.css`'s white text on the orange hero card. Fix: removed from `components.css`.

7. **`.train-type-badge` had white text on `var(--primary-light)` background** — `#FAC9BB` (light pink) with white text = WCAG contrast fail. Fix: changed background to `var(--primary)`.

8. **Hardcoded hex values throughout `alerts.css`, `components.css`, `journey-tracker.css`** — violated the design token rule. Fix: replaced with `--danger-tint`, `--warning-tint`, `--success-tint`, `--info-tint`, `--neutral-tint` (added to design-system.css).

9. **Version mismatch: SW=v1.5.2, Config=v1.5.0, Settings=v1.5.0** — inconsistent. Fix: all set to `v1.5.3`. SW bumped to `traintrack-v1.5.3` cache key.

---

## 6. Known Landmines — Read Before Editing

### Landmine 1: SW cache version
Every time you change CSS or JS, you MUST bump `CACHE_VERSION` in `sw.js` AND `Config.VERSION` in `app.js` AND `APP_VERSION` in `settingsView.js`. All three must match. Without this, returning users see old cached code.

How the SW update works: `sw.js` calls `self.skipWaiting()` on install and `clients.claim()` on activate, so a new SW takes over open tabs immediately and deletes the old caches. Pages that are already open keep running the JS they loaded; they get the new code on their next load (any reload). Bumping `CACHE_VERSION` is what makes the new SW install at all.

### Landmine 2: CSS import order
`legacy.css` is imported last in `styles.css` and is intentionally empty. If you add rules to it, they will override everything. If you need a new CSS file, import it BEFORE `legacy.css`. The rule: **later in the cascade = wins**.

### Landmine 3: `display: none` on a parent hides position: fixed children
CSS spec: `display: none` removes an element from rendering entirely, including all descendants even if they have `position: fixed` or `position: absolute`. This is why the bottom nav must be a SIBLING of the view containers, not a child of any of them.

### Landmine 4: Departure times are per-station (since v1.5.5)
`getNextDepartures(trains, station)` uses the train's time **at `station`** from `train.departures`, not its origin time. `route` lists every station a train passes, including ones a fast train skips; only `departures` lists real halts, so never use `route` to decide whether a train serves a station. Each result carries `stationDeparture` ({ station, time, platform }) and `minutesUntil`; the hero, train cards and alerts read these. With no station selected, `station` is null and origin departures are used, still limited to the 2-hour window. Times wrap across midnight via `minutesUntil()` in `timeUtils.js`.

The saved station (`prefs.from`) does not record its line. `_resolveStation()` in `app.js` maps it onto the active line, matching interchanges by name (Dadar = DDR on Western, DR on Central); if the station isn't on that line, the home view shows all departures and says so in the station bar.

### Landmine 5: `calculateCountdown()` returns a string with words
`calculateCountdown("12:30")` returns `"45 minutes"`, not `45`. In `_updateCountdowns()`, use `parseInt(raw, 10)` to extract the number. `parseInt("45 minutes", 10)` = 45. `parseInt("Departed", 10)` = NaN. Always check `isNaN()` before using the numeric value.

### Landmine 6: View visibility belongs to the router (since v1.8.0)
Never set a view container's `style.display` directly. Call `showView('home' | 'tracker' | 'search' | 'alerts' | 'settings')` from `js/components/bottomNav.js`. Put set-up/tear-down in `registerViewHooks()` — e.g. the tracker's `onHide` closes its session and stops its timer, so it runs however the tracker is left (Back or bottom nav). Async work tied to a view must check a `createSession()` token before touching the DOM.

### Landmine 7: Safari / PWA
Safari has different SW update semantics. On iOS, users must remove and re-add the home screen icon to get the newest SW. This is a browser limitation, not an app bug.

---

### November 2026 — v1.5.5

Fixed: countdowns, sorting and platform now use the time at the user's station (they used the origin time, so trains at Andheri read "Departing now" ~20 min early); fast trains no longer listed at stations they skip; trains terminating at the station no longer listed; midnight wrap (00:20 at 23:30 was "Departed"); switching lines no longer shows a false "no trains" state; search updates the active line tab; new station bar shows/changes/clears the selected station; the list re-renders each minute when the set of upcoming trains changes; tracker shows scheduled arrival from the timetable (was a "3 min per stop from now" guess, and blank via Leave Now); bottom-nav Home works from the tracker.

### November 2026 — v1.6.0

- **Data normalisation at load** (`normalizeSchedules()` in `dataUtils.js`): `schedules.json` stays read-only; the app cleans it on load. Legacy `{ number, departure }` trains become regular trains listed only at their origin (no intermediate times exist). Duplicate stations within a line (Saphale SAH/SAP, Goregaon GMN_H/GRD, …) collapse onto the code the timetable uses. Train 96001 "Panvel - Goregaon" is dropped: its route uses Central/Western codes (KLW, SION, KLA, VVH, MAH, BNDN) that don't exist on Harbour. Fix the data via a script when a real timetable is available.
- **Station names everywhere** via `stationName(code)` (set up by `setStationNames()` on load): cards, hero, tracker, saved journeys, alerts, WhatsApp message.
- **Tracker** lists real halts only, shows timetable position ("Departs X in N min" / "Between A and B" / "Arrived"), no NOW before departure, marks the user's boarding stop, handles midnight.
- **Theme**: with no saved choice the app follows the OS (`:root:not([data-theme="light"])`); a saved light choice now overrides OS dark. `index.html` no longer hard-codes `data-theme="light"`. Status tints have dark values. New tokens `--on-accent` / `--on-accent-dark` for text on coloured fills — use them instead of `white`/`#fff`.
- **Alerts**: reads `affected_stations`; status is computed from `recurrence` + IST time window ("ACTIVE NOW" / "SCHEDULED"); ended one-off alerts are hidden; shows alternative transport and the file's `meta.generated` date.
- **Settings now do something**: 24-hour clock → `formatClock()` everywhere; auto-refresh → live delays re-checked each minute. Toggles dispatch `traintrack:prefs-changed`, which re-renders home.
- **Saved journeys** are "your station → train destination"; selecting one filters to trains reaching that destination (`getNextDepartures(..., to)`) and shows it in the station bar.
- **Notification permission** is asked from a "Remind me when to leave" button in the station bar, not on the first line-tab tap.
- **Live lookups**: failures are remembered for 60 s instead of re-hitting the proxy per card.
- **Proxy**: `http://localhost:3737` added to allowed origins — needs a Cloudflare redeploy (`wrangler deploy` in `proxy/`) to take effect.
- Removed dead code: `Config.METRO_LINES`, `hydrateBatch`, `updateETA`, `filterTrainsByRoute`, `sortTrainsByDeparture`, `calculateJourneyProgress`, `formatTime`.

### November 2026 — v1.7.0: live data that works

Live data had never worked: the proxy called `railradar.in/api/...` (404 for everything) and the Worker's key was invalid. RailRadar's API (https://railradar.in/docs) is `https://api.railradar.in/v1`, key in `Authorization: Bearer`, responses `{ success, data, meta }`.

- **Proxy** (`proxy/worker.js`): forwards only `/stations/{code}/live` and `/trains/{number}/live`; caches each answer 2 min (shared by all users); after a 429 stops calling upstream until `Retry-After`. Deploy with `CLOUDFLARE_API_TOKEN=… npx wrangler@3 deploy` in `proxy/`; the key is the Worker secret `RAILRADAR_API_KEY` (Cloudflare → Workers → traintrack-proxy → Settings → Variables and Secrets).
- **Quota**: the key is on RailRadar's **free plan: 100 requests/month, 10/minute, shared by every user**. Live data will run out quickly with real traffic; when it does the app says "Timetable · live data limit reached". A paid plan (30,000+/month) is needed for regular use. Responses carry `X-RateLimit-Remaining-Month`.
- **App**: with a suburban station chosen, home shows the live board (`boardToTrains()` in `dataUtils.js`) instead of the timetable — only locals that halt there, assigned to the tab whose line contains both the train's source and destination (splits Western/Harbour at Andheri, drops long-distance trains). Cards show "N min late / early", "On time" or "Scheduled" (RailRadar has no live position for that run). Countdowns use the expected (delay-adjusted) time. The station bar shows "● Live" or why it's on the timetable. Metro has no live data.
- **Refresh policy**: the board is cached 5 min in the app (`LIVE_TTL_MS`); refreshed only while visible and, after the first load, only when "Auto-refresh live data" is on; a stale board is still shown up to 15 min (`LIVE_MAX_AGE_MS`) if refreshing fails.
- **Tracker**: opening a live train fetches its run (`/trains/{no}/live?haltsOnly=true`, mapped by `liveTrainToTrain()`) and shows its real stops and delay.
- The timetable's train numbers (900xx) are made up and collide with real RailRadar numbers — never look up a timetable train on RailRadar by number. Harbour `_H` codes map to real codes via `liveStationCode()`.
- With a destination set, live trains are kept if the destination lies between the station and the train's terminus; a fast train might still skip it (the board doesn't list stops).

### November 2026 — v1.8.0: explicit state machines

A state-architecture audit found implicit state machines with confirmed races (R1–R8). Each now has an explicit model in `js/utils/stateMachines.js`:

| ID | Was | Now |
|---|---|---|
| ISM-01 live board | `_live` map, no "loading" state; render, tick and two visibility listeners each fetched (2 requests per start, 3 per foreground return); with auto-refresh off an expired board was never refetched and the live note vanished | resource record (`idle/loading/ready/failed`), in-flight requests shared, `shouldFetch()` guard, `liveState()` covers every state ("Checking live data…" added) |
| ISM-02 timers | `_pollId`/`_alertId` + 2 listeners; a page booted hidden stacked duplicate intervals | `createScheduler()` with idempotent start/pause/resume, one listener |
| ISM-03 departure alert | alerted for every train within walk+10 min, including ones you can't catch (4 in 15 min) | `alertStep()`: first catchable train only (≥ walk time), when within walk+5 min, keyed by scheduled time, one active alert until that train departs |
| ISM-04 bookmarks | each card's DOM class was the truth; same-journey cards disagreed with storage | storage decides (`toggleFavourite`); all cards for that journey update |
| ISM-05 tracker | async result guarded by train number + DOM display; nav exit left `_trackerFor` set | `createSession()` token, closed by the router's `onHide` |
| ISM-06 alerts | a failed load was cached as "no disruptions" | resource record; failure shows "Couldn't load service alerts" with retry; 30-min reuse |
| ISM-07 views | three modules set `display`; a fast Alerts→Settings tap left a stale fade class | central router + guarded animation frame |
| ISM-08 proxy | concurrent misses all went upstream; any 1–10 char code forwarded; 404s uncached; unbounded maps | `KNOWN_STATIONS` allowlist (keep in sync — a test checks), bounded maps; since v1.9.0 every upstream call goes through **one global Durable Object** (`RailRadarGate`, binding `GATE`): shared cache, shared in-flight requests and a persisted 429 backoff across all Worker instances |

Departure alerts still only run while the app is open on screen (timers pause when hidden); background delivery would need push.

### November 2026 — v1.9.0

- Proxy: the `createGate()` logic runs in a single Durable Object (`wrangler.toml` binding `GATE`, migration `v1`, SQLite-backed — works on the Workers free plan). Verified live: 5 simultaneous requests for one station → 1 RailRadar request.
- Live boards with a destination: trains that pass the destination on the way to somewhere else show "Check it stops at X — tap for stops" (a fast train may skip it; the board doesn't list stops). `unconfirmedStop` in `boardToTrains()`.
- Old Safari: `Notification.requestPermission` callback form handled (`_requestPermission()` in `app.js`).
- Tracker: no empty platform pills.

### November 2026 — v1.9.1 (found by a phone-emulated test on real data)

- Live data is dated by RailRadar's `meta.timestamp` (`dataAt`), separately from when the app received it (`fetchedAt`). The service worker replays the last board while offline; it used to be shown as "● Live" however old it was. Now: "Live · as of HH:MM" once older than 5 min, timetable after 15 min.
- `shouldFetch()` never re-asks within 5 min of the last answer, so an old answer (offline replay, or a device clock running fast) can't cause a fetch loop against the proxy.
- First visit: the page isn't controlled by the service worker yet, so that first board isn't kept for offline use — expected; later visits are.

### November 2026 — v1.9.2 (found testing the live GitHub Pages site)

- App shortcuts (long-press the home-screen icon) were ignored: their URLs started with `/`, outside the `/TrainTrack/` scope. Now `./?from=…&to=…&line=…`.
- The app now applies `?from=CODE&to=CODE&line=LINE` at start-up (`_applyLaunchParams()` in `app.js`, values validated) and cleans the address bar — usable for shared links too.
- The service worker serves the cached app for any in-app page load whatever its query string (`navigationShell()` in `sw.js`), so shortcuts open offline.

### December 2026 — v2.0.0: journey-first redesign (user feedback from a real phone)

The user could only pick a From station, had no way to choose To, couldn't pick a specific train, and on first open saw a wall of unrelated trains. Rebuilt the home screen around the trip:

- **From / To card** at the top (`#journeyCard`, `_renderJourneyCard()`), with swap and save. Line tabs and the hero card are gone: lines are derived from the stations.
- **Station picker** (`searchUI.js`, `openStationSearch('from'|'to')`): one result per station NAME with line chips; recent + popular stations before typing; choosing From opens To automatically.
- **Trains between From and To** — real timetable from RailRadar `GET /v1/trains/between/{from}/{to}?type=local` (`API.fetchBetween`, `compactBetween`, `betweenToJourneys`). Cached a day on the phone (`tt_between`) and in the proxy (route `ttlS: 86400`): one request per station pair per day for all users. Each row: departs → arrives, duration, stops, platform, Fast/Slow/AC, countdown. Live delays/platforms are matched by real train number from the From station's live board (`annotateWithBoard`); trains that already left are dropped.
- **Fallbacks**: Metro (not on RailRadar) and offline use the bundled `schedules.json` via `findJourneys()` — labelled "Offline sample timetable — may be incomplete". **`schedules.json` is placeholder data** (e.g. only 10 Western Up trains a day, all Ladies specials; Harbour stops ~13:00) — don't rely on it.
- **No direct train** → suggests an interchange (`_suggestInterchange`).
- **Only From chosen** → departures (live board where available). With both set, a tab switches to "Live at {From}".
- **Tracker** shows your trip: GET ON / GET OFF, stops outside your trip dimmed, "Arrives at {To}", "Reaches {From} in N min"; the live run replaces the two-stop view only if it calls at your stops in order.
- **Router** opens every screen at the top and restores Home's scroll position. Safe-area padding for installed iPhone apps.
- Tests: `tests/journeys.test.mjs`, `tests/between.test.mjs` (real fixture `tests/fixtures/between-ADH-CCG.json`); lifecycle R6 (save button), R13 (full From→To→train→tracker flow), R14 (first open).

## 7. Current Feature Status (after v1.5.3)

### Working correctly
- App shell loads on warm off-white background
- Line tab switching — all 7 lines — with correct colour pills
- Active tab persists across page reload (saved to localStorage)
- Search overlay — full-screen, autocomplete, recent searches (greyed, no header)
- Service Worker — registered, caching active, correct v1.5.3 cache
- Bottom nav — Home / Alerts / Settings all navigate correctly, nav always visible
- Alerts view — loads `disruptions.json`, 5 real cards with severity badges
- Settings view — toggles, walk-time stepper, theme toggle, version display
- Saved journeys — bookmark, swap direction, remove, line colour dot
- Countdown pills on train cards — selective DOM update, no full re-render
- Hero card conic-gradient ring — fills as train approaches departure
- Line-coloured left border stripes on train cards
- Page Visibility API — polling pauses when app is backgrounded
- Design system: terracotta primary colour (#E55934) now correct throughout

### Needs daytime testing (trains only run 05:00–00:30)
- Train card rendering at a live departure time (line stripe, countdown, platform)
- Hero card ring countdown with a real upcoming train
- Save/unsave journey bookmark
- Journey tracker timeline (stop progression, ETA display)
- SOS button (calls 182 — RPF emergency)
- Notify Family WhatsApp share

### Known remaining issues
- **Static data is indicative**: `schedules.json` (April 2026) and `disruptions.json` are hand-maintained seeds, not a live feed. Metro and several Harbour stations still need real timetable data (P2 below).
- ~~**Journey tracker + bottom nav**~~: fixed in v1.5.4 — `bottomNav.js` `_hideAll()` now calls `stopJourneyTracking()`.

---

## 8. What To Do Next

Priority order for the next session:

### P0 — Daytime re-test
Do a full live test between 06:00–22:00 IST when Mumbai Local trains run. Verify:
- Train cards render with line stripe and countdown pill
- Hero card shows ring with real countdown
- Bookmark a journey and reload — verify it persists and loads correctly
- Open a journey tracker — verify timeline advances, back button works

### P1 — Design improvements (user approved)
The user has explicitly said: "follow the best design which is possible while keeping the app light and fast." (Retracted the earlier "keep layout minimal" instruction.)

Good candidates:
- **Skeleton loading screens** instead of the spinner — shimmer cards while `schedules.json` loads
- **Better empty state when no station selected** — prompt with a CTA to tap Search
- **Hero card when empty at night** — make the 3 AM empty state more informative (show first morning train)
- **Max-width container on desktop** — constrain `.home-container` and `.secondary-view` to 640px and centre them so the app looks good on desktop
- **Gradient or subtle pattern on the hero card** — currently solid terracotta; a subtle pattern would add depth

### P2 — Data
- Add more trains to `schedules.json` (currently 154 — missing some late-night and morning services)
- Add actual Metro station data (current Metro lines have placeholder stop codes)

### P3 — PWA features
- Install prompt / "Add to Home Screen" nudge for first-time visitors
- Notification permission prompt that explains the value before asking

---

## 9. How to Test

### Local development server
```bash
cd TrainTrack
npx serve . --listen 3737
# Open http://localhost:3737 in Chrome
```
Chrome DevTools → Application → Service Workers → check "Bypass for network" during development. This ensures you always see your latest JS/CSS without needing to bump the SW version.

### Live site
https://oshwetank.github.io/TrainTrack/

After a `git push origin main`, GitHub Pages deploys in ~60 seconds. To see changes without SW cache:
1. Chrome DevTools → Application → Service Workers → "Unregister"
2. DevTools → Application → Storage → "Clear site data"
3. Hard refresh (Ctrl+Shift+R)

### Automated tests (since v1.8.0)
```bash
node --test tests/*.test.mjs   # unit tests for the state models + proxy helpers (no dependencies)
node tests/lifecycle.mjs       # browser lifecycle/race tests R1–R10 (needs Playwright + Chromium)
```
`tests/fixtures/board-ADH.json` is a real RailRadar board for Andheri used as the proxy mock.

### Quality gate checklist (run before every push)
- [ ] No JS errors in Chrome DevTools console
- [ ] App loads in < 2 seconds on Fast 3G (Network tab throttling)
- [ ] Offline: disable Network, reload → last data shows, no white screen
- [ ] `schedules.json` is still valid JSON (`node -e "require('./schedules.json')"`)
- [ ] PWA: DevTools → Application → Manifest and Service Worker both green
- [ ] No horizontal scroll at 375px viewport width
- [ ] `grep -n "#" css/*.css` shows hits ONLY in `css/design-system.css`
- [ ] All 7 line tabs switch correctly with right colours
- [ ] Bottom nav Home → Alerts → Settings → Home cycle works, nav always visible

---

## 10. Commit Format

```
type(scope): brief description

Types:  feat | fix | refactor | style | docs | test | chore
Scopes: onboarding | search | tracker | alerts | saved | design | api | sw | data
```

Example: `fix(tracker): stop interval leak when user navigates back from journey view`

---

*Last updated: 2026-04-26 after v1.5.3 root cause audit*
*Maintained by: Claude Sonnet 4.6 + oshwetank*
