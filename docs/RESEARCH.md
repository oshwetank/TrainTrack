# TrainTrack 2: research and decisions

Written December 2026, before and during the rebuild. Plain language on purpose.

## 1. Why the old app felt broken

The old timetable was made up. It held about 150 locals a day with invented numbers and even 4 to 5 minute gaps. Mumbai runs over 3,100. Because the invented numbers clashed with real ones, live data could never line up with it, and no change to the screens could fix that. So the rebuild started with the data.

## 2. What the app knows now

| What | Amount | Source | Date |
|---|---|---|---|
| Western line locals | 1,302 trains | Western Railway timetable, via Mumbai Data Atlas | 1 May 2026 |
| Central main line | 892 | Central Railway, via the Atlas | 5 Oct 2024 |
| Harbour line | 614 | same | 1 May 2026 |
| Trans-Harbour | 262 | same | 13 Jan 2024 |
| Uran (Port) line | 50 | same | 15 Dec 2025 |
| Metro 1, 2A, 7+9, 3, 2B, Navi Mumbai 1 | 90 stations | Station positions from OpenStreetMap, frequencies from MMRDA news and Mumbai Metro Times | Apr to Nov 2026 |
| Outstation trains serving Mumbai | 703 | "Indian Railways" dataset (CC0) | Apr 2026 |
| Tracks and coastline | 211 track sections | OpenStreetMap | 2026 |

All of it is about 395 KB, or about 120 KB when downloaded.

Kinds of train covered: slow, semi-fast, fast, 12 and 15 car, AC, AC that becomes non-AC at weekends, ladies specials, Dahanu Road services, metro, and long-distance trains (Vande Bharat, Rajdhani, Duronto, mail, express, MEMU, passenger).

### Known gaps
- **Western Railway changed its timetable on 1 September 2026.** We applied the changes announced train by train: the 6:22 pm and 7:05 pm Churchgate to Virar locals now skip Borivali, and the 5:28 pm Churchgate to Borivali local is AC. One notice could mean either of two 6:24 pm trains from Borivali, so both carry a note. These are **not** applied, because full stop times were not published: the Dadar to Dahanu Road merger (5:22 pm), the 8:23 am Virar to Dadar local extended to Churchgate, the 10:24 am AC local cut short at Goregaon, and new late-night trains.
- The Central main line timetable is from 2024 and is the oldest part.
- Outstation times changed in April and May 2026. The app says "confirm on NTES" next to them. Running days are unknown for 86 trains, and the app says so.
- Metro run times (except Metro 1) are estimated from distance.
- The Vasai Road, Diva and Panvel shuttles appear under Outstation but the trip planner does not use them.
- The monorail has been closed since 20 September 2025, so it is left out.
- Fares, crowding and platform numbers are not included. No reliable free source was found.

## 3. Honest positions

There is no free, reliable live feed for every local. The app uses three levels and always says which one you see:
1. **By timetable.** The engine works out where the train should be, including speeding up and braking.
2. **Live delays.** Reads a station board from RailRadar through our own server. Off until the key is set up.
3. **Your phone's GPS.** When you tap "I'm on this train", the phone can match its position to the track and work out how late you are. This is free, and the position never leaves the phone.

RailRadar's free plan is 500 requests a month (30 a minute), for non-commercial use. Its price page lists live suburban data as an Enterprise extra, although a board we saved in November 2026 did include locals. Test this with your key before promising live locals to anyone. In that saved board, 129 of 132 locals had a number that is in our timetable, but for 24 of those the number belonged to a different train. The app therefore accepts a live delay only when the number **and** the scheduled time at that station agree (105 trains on that board). The rest stay on the timetable.

## 4. Technology, and what it costs

| Part | Choice | Cost |
|---|---|---|
| App | Plain HTML, CSS and JavaScript. Nothing to install or build | ₹0 |
| Hosting | GitHub Pages | ₹0 |
| Data | Files inside the app, worked out on the phone | ₹0 |
| Live delays | Cloudflare Worker (`proxy/`) that hides the key and shares answers | ₹0 on the free plan |
| Android | The same app wrapped with Capacitor | ₹0 (Play Store is a one-time US$25) |

Why not a server with a database? Every question, such as "next train" or "how do I change at Dadar", can be answered on the phone in a few milliseconds. No server means no bill, no outage, and it works in a tunnel.

## 5. How the screens are organised

Four tabs, at most two levels deep:

- **Route** (home): two stations on a yellow station board. Everything below follows from them: next trains, the moving train, a map cropped to your route, first and last train. With no direct train it becomes a step-by-step trip across lines and metro.
  - **On board**: after "I'm on this train", the same tab shows the next stop, when to get off, an alert one stop before, and what comes next.
- **Map**: every train in the city. Filter by line, tap a train, or drag the time of day.
- **Search**: one box for stations, codes, nicknames (VT, BCT, Elphinstone) and train numbers. Station pages and line diagrams open from here.
- **Outstation**: where to, from which terminus, which days.

One set of screens adapts, instead of hundreds of separate ones. What changes it:

| Situation | What you see |
|---|---|
| Direct train or changes needed | List of trains, or steps with walking time |
| Local or metro | Exact times, or "about every 4 min" because metros do not publish times |
| Before 2 pm or after | Your saved route turns around for the trip home |
| Walking time set | Trains you can't reach say "too soon", and you are told when to start walking |
| Sunday or holiday | Fewer trains, with a notice |
| A later fast train wins | "Gets there first" and "A later train arrives 9:22" |
| Very late at night | The next train and a button to show it |
| Where you are | Scenery follows the real line: towers in the south, hills at Borivali, creeks as bridges |

## 6. Design rules used

- **Who and where:** a commuter with one hand free, in glare, on a cheap Android phone, with five seconds.
- **Look:** the yellow Indian Railways station board. The only other accent is the colour of your line. The typeface is Anek, made in Mumbai by Ek Type, for English and Marathi.
- **F and S marks** follow platform indicators, so nothing relies on colour alone.
- **Movement carries meaning.** The train moves because it is moving. Nothing decorative loops. "Less movement" and the phone's own setting are respected.
- **Common complaints about existing apps** were trains that do not exist, stale data and no way to plan from A to B. Those three came first.
- Countdown minutes round down, so nobody is told they have longer than they do.
- Touch targets are 44 px or more, except trains on the line diagram, which are 24 px high with extra touch area.

## 7. Sources
- Mumbai Data Atlas: https://github.com/naijilnj/mumbai-data-atlas
- Western Railway changes: https://www.freepressjournal.in/mumbai/western-railway-revises-mumbai-local-timetable-from-september-1-to-ease-borivali-crowding
- Central Railway outstation changes: https://www.freepressjournal.in/mumbai/central-railway-revises-timings-and-terminals-of-key-mail-express-trains-from-april-2026-check-details
- Metro times: https://mumbaimetrotimes.com
- RailRadar: https://railradar.in/docs
- Outstation: Kaggle `antareepdey/indian-railways` (CC0), `rohan26x/indian-express-train-dataset` (MIT), `bhavyarajdev/indian-railways-schedule-prices-availability-data` (Apache 2.0)
