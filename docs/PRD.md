# TrainTrack rider app

Release candidate 1.9 • 29 November 2026

## Rider problem and intended outcome

A Mumbai commuter holding a phone in one hand needs the next departure and boarding platform. A passenger or someone meeting an express train needs its last reported position, next halt, delay and expected arrival. Both should be able to answer their question without interpreting a full timetable.

## Core journeys and acceptance criteria

| Rider task | Product requirement | Acceptance check |
| --- | --- | --- |
| Find a local departure | Search stations by name or code within a line, select an optional destination, reverse or save the route. Show times in IST. | Select Andheri and Borivali, inspect the next departure, reverse the trip, and restore a saved route. |
| Check a station | Search by name or code, resolve ambiguous matches, and switch between the live board and timetable. | A train opens from the board and Back restores the board. Empty searches and connection failures give a recoverable result. |
| Follow a train | Show origin and final stop, previous stop, current report, next halt, platform when supplied, delay and report time. Remember the rider’s chosen stop per service on the device. | Search 12952, select a stop and refresh. Its position, delay and remaining stops reflect the returned report. Label estimates and reports older than 15 minutes. |
| Plan a trip | Support direct and connecting journeys, dates, optional via stations and historical delay information. | Valid station pairs return matching options. Unsupported or unavailable upstream operations show an explanation. |
| Explore a service | Provide the schedule, route map, coach formation, platform position, delay history and service changes. | Each view is reachable from train details or RailRadar and supports Back. |
| Personalize | Offer saved routes, clock preferences, refresh settings and current or past alerts. | Preferences survive a reload when device storage is available. |

## Interaction and performance

Home, RailRadar, Alerts and Settings form the primary navigation. On phones the route picker sits above the navigation bar. Train details provide bottom-edge Refresh and Done controls. Keep names and icons together and allow long station names to wrap. Check keyboard focus, Escape, Back and Forward, reduced motion, and layouts from 320 px to desktop. Keep live tools off the Home startup path. Train motion should trigger no additional network requests or layout during playback.

## Current code and data

The existing static PWA is the implementation baseline. Browser modules under `js/components` render the screens. The service worker caches the app shell and bundled timetable. RailRadar requests use a Cloudflare Worker that validates operations and holds the provider key. Local timetable identifiers and national live service identifiers belong to different datasets. Use provider lookup results to open national train details. Label the sample responses in the standalone review file.

## Delivery and release gates

1. Record the requirements and current architecture.
2. Land the rider UI, navigation, timetable, offline cache and Worker integration together.
3. Version the interactive screen review and design artifacts alongside the implementation.
4. Before public release, verify the deployed frontend origin, Worker configuration and provider permissions. Exercise a real station lookup, live train, connecting journey and delay overlay from the intended public origin. Recheck offline reload after a successful visit.
5. Validate one-handed usability on a physical phone with commuters. Observe whether they can identify the next platform and distinguish a dated report from a current one. Browser checks cover layout and function; rider testing remains open.

## Release dependencies

The connecting planner and delay overlay require the updated POST-capable Worker. Live availability and rate limits depend on the provider. Confirm timetable freshness and provenance before representing the bundled schedules as current passenger guidance.
