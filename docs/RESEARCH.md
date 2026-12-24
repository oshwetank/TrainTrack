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
3. **Your phone's GPS.** When you tap "Take this train" and switch GPS on, the phone can match its position to the track and work out how late you are. This is free, and the position never leaves the phone.

RailRadar's free plan is 500 requests a month (30 a minute), for non-commercial use. On 23 December 2026 the project's own server returned live locals: a Borivali board with 126 locals, 125 of them with a platform. Numbers are not reliable (RailRadar reuses some and has renumbered others), so a row counts only if number, time and destination agree, or if start, end and time all agree and only one train fits. That matched 122 or more of the 126. A delay can be an estimate, so the train page also says where the train was last really reported, and warns when that is more than 15 minutes old.

### Coach positions

Coach 1 is at the Churchgate or CSMT end.

| Train | Shown | Source |
|---|---|---|
| Western AC, 12 car | Ladies 1 and 12, senior seats 2 and 11, Divyang seats 4 and 7 | [Government press release, December 2017](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1514002) |
| Western non-AC, 12 car | Ladies seats in 11, senior seats in 3 and 12 | News reports: mumbailive.com (2022), Free Press Journal (July 2025) |
| Central non-AC | Note only: senior compartment in coach 6 of some trains | Free Press Journal (July 2025) |
| Anything else | Nothing, and the screen says so | No reliable source found for first class, luggage, Divyang or the main ladies coaches |

## 4. Technology, and what it costs

| Part | Choice | Cost |
|---|---|---|
| App | Plain HTML, CSS and JavaScript. Nothing to install or build | ₹0 |
| Hosting | GitHub Pages | ₹0 |
| Data | Files inside the app, worked out on the phone | ₹0 |
| Live running | Cloudflare Worker (`proxy/`) that hides the key and shares answers | ₹0 on the free plan |
| Android | The same app wrapped with Capacitor | ₹0 (Play Store is a one-time US$25) |

Why not a server with a database? Every question, such as "next train" or "how do I change at Dadar", can be answered on the phone in a few milliseconds. No server means no bill, no outage, and it works in a tunnel.

## 5. How the screens are organised

Three tabs. The main one goes one way forward and one way back:

1. **Home**: from, to, your saved and recent routes with the next train, and the train you are taking.
2. **Trains**: every train between the two stations. Time, fast or slow, AC or not, platform, where it is now, how late. Trains that already left stay above. A late train stays in the queue until it really goes. Filters for fast, slow, AC, non-AC and time. With no direct train, a step-by-step trip.
3. **Your train**: minutes to your station, platform, delay, the train moving between real stops, and where to stand. "Take this train" adds the get-off alert and GPS.

**Stations** searches stations, nicknames and train numbers. **Outstation** covers long-distance trains.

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

## 6. Design rules used

- **Who and where:** a commuter with one hand free, in glare, on a cheap Android phone, with five seconds.
- **Look:** the yellow Indian Railways station board. The only other accent is the colour of your line. The typeface is Anek, made in Mumbai by Ek Type, for English and Marathi.
- **F and S marks** follow platform indicators, so nothing relies on colour alone.
- **Movement carries meaning.** The train moves because it is moving. Nothing decorative loops. "Less movement" and the phone's own setting are respected.
- **Common complaints about existing apps** were trains that do not exist, stale data and no way to plan from A to B. Those three came first.
- Countdown minutes round down, so nobody is told they have longer than they do.
- Touch targets are 44 px or more.

## 7. Sources
- Mumbai Data Atlas: https://github.com/naijilnj/mumbai-data-atlas
- Western Railway changes: https://www.freepressjournal.in/mumbai/western-railway-revises-mumbai-local-timetable-from-september-1-to-ease-borivali-crowding
- Central Railway outstation changes: https://www.freepressjournal.in/mumbai/central-railway-revises-timings-and-terminals-of-key-mail-express-trains-from-april-2026-check-details
- Metro times: https://mumbaimetrotimes.com
- RailRadar: https://railradar.in/docs
- Outstation: Kaggle `antareepdey/indian-railways` (CC0), `rohan26x/indian-express-train-dataset` (MIT), `bhavyarajdev/indian-railways-schedule-prices-availability-data` (Apache 2.0)
