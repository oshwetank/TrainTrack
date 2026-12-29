# Putting RailVista in the stores

Everything that can be prepared without your accounts is in this repository. Rules checked on 28 December 2026.

## What only you can do

1. **Decide on the live data plan.** The free plan is 500 requests a month for all users together, for non-commercial use. A store app would use that up on its first day, and the app would then show the timetable only. Ask the supplier for a paid plan, and to confirm in writing that keeping answers for a few minutes is allowed.
2. **Choose a support email.** Google Play shows it to everyone, and the privacy, terms and delete pages send people to it. Use a separate address, not your private one.
3. **Deploy the server** in `proxy/` (`npx wrangler deploy`). It has the security fixes, and without it the iPhone app gets no live trains. If you buy a bigger plan, set `DAILY_LIMIT` (now 150 a day).
4. **Merge to `main`**, so that these pages are public: https://oshwetank.github.io/TrainTrack/privacy.html, `terms.html` and `delete.html` beside it

### Google Play
1. Open a developer account ($25, once) and verify who you are. Trader status: trader, because the app is meant to earn money later. Your address and phone number are then shown on Google Play.
   Publish it as a **free** app. A free app can never become a paid download, so later earnings come from an upgrade inside the app.
2. Keep the upload key and its password file safe, in two places. They are not in this repository and must never be.
3. Create the app, upload the `.aab`, and accept Play App Signing. Google then holds the final key, and a lost upload key can be replaced.
4. Paste the texts below. Add `play/icon-512.png`, `play/feature-1024x500.jpg` and the pictures in `play/phone` and `play/tablet`.
5. Personal accounts opened after 13 November 2023 must run a closed test with at least 12 people for 14 days in a row before going public. Then ask for production access; Google usually answers within 7 days.
6. Remove the test APK from your phone before installing from Play. The two are signed with different keys.

### Apple App Store
1. Join the Apple Developer Program ($99 a year).
2. You need a Mac with Xcode 26 or newer, your own or a rented cloud one. In `native/` run `npm ci && npm run ios`, open `ios/App/App.xcodeproj`, choose your team under Signing, then Product > Archive > Distribute.
3. Add the pictures in `apple/iphone` (6.9 inch) and `apple/ipad` (13 inch).
4. In the review notes, say what is below. Apple turns down apps that are only a website (rule 4.2). This one carries its timetable and works with no internet, but approval is Apple's decision.

## Texts

**Name:** RailVista: India Train Tracker

**Subtitle (Apple) / short description (Play):** Mumbai locals and metro times (Apple, 30 characters at most). Mumbai local, metro and outstation trains. Works offline, no adverts. (Play, 80 at most)

**Description:**

> Pick two stations and see every train between them: platform, fast or slow, AC or non-AC, how late it is and where it is now.
>
> • AC trains in blue and ladies’ trains in pink, easy to tell from the rest
> • Trips with a change made clear: five next trains for each part, and the minutes you have to spare
> • Tap a platform to see its next trains, with a plan of the station
> • Mumbai locals on the Western, Central, Harbour, Trans-Harbour and Uran lines, metro and ferries, bus numbers near stations, and outstation trains
> • Choose a train, watch it move between stations, and be told when to get off while the app is open
> • Ladies, Divyang and first class coaches, where the information is known
> • Live delays and platforms where a live report exists. Without one, the app says that the time is from the timetable
> • Outstation trains from any station to any other, by number or by name, with the live position
> • Keep your ticket: seat, status, reminders, and a picture to send your family
> • A faster way with one change, when it beats the direct train
> • Fares before you travel
> • Works without internet
> • Opens on what you use: your city, or the outstation train you were following
> • Sixteen styles: clean ones such as Departures, woven ones from Lucknow, Kanchipuram and Bagru, and painted ones from Udaipur to Marine Drive
> • No adverts. Works without an account
>
> RailVista is independent. It is not made by, or linked to, Indian Railways, any metro company or any government body. Check station boards before you travel.
>
> Official information: Western Railway https://wr.indianrailways.gov.in, Central Railway https://cr.indianrailways.gov.in, Indian Railways https://indianrailways.gov.in, Mumbai Metro line 3 https://www.mmrcl.com and line 1 https://www.reliancemumbaimetro.com, Delhi Metro https://www.delhimetrorail.com, Bengaluru Metro https://english.bmrc.co.in

**Category:** Maps & Navigation (Play), Navigation (Apple). **Keywords (Apple):** mumbai,local,train,metro,timetable,western,central,harbour,railway,platform,live,offline

**What’s new (Play release notes):** First release: Mumbai locals, metro, ferries and outstation trains in one app, with platforms, live delays where reported, and everything else offline.

**Privacy policy:** https://oshwetank.github.io/TrainTrack/privacy.html  **Terms of use (Play asks traders for it):** https://oshwetank.github.io/TrainTrack/terms.html  **Support:** https://github.com/oshwetank/TrainTrack/issues

**Review notes:** No sign-in is needed: tap Skip if the sign-in shows. Choose Borivali and Churchgate, tap Show trains, then tap a train. The timetable is inside the app, so it works in aeroplane mode. Location is optional, and the exact position never leaves the phone. An account can be deleted in Settings, next to the email. All characters and pictures are original.

## Answers for the forms

| Question | Answer |
|---|---|
| Data collected or shared (Play Data safety, Apple App Privacy) | **Email and phone number:** optional, for account management and, if ticked, developer messages; linked to the user; not shared; can be deleted. **App activity (routes looked up) and approximate location (nearest station, city):** optional, after a clear yes, for analytics; not linked to the user's identity; kept 90 days; can be deleted. **App opened, once a day:** analytics, totals only, no identifier. None of it is for tracking or adverts. **The PNR,** only when the user asks for its status. Play: "Other info", optional, for app functionality, processed for a short time, shared with a data supplier at the user's request. Apple: "Other data", app functionality, not linked to the user, not for tracking. The exact location is used on the phone only |
| Notifications | Only reminders for a ticket, after the user turns them on |
| Data encrypted in transit | Yes |
| Can users delete their data | Yes, in Settings. Play also asks for a web link: https://oshwetank.github.io/TrainTrack/delete.html |
| Accounts | Yes, optional: email with a code. Not needed to use the app |
| Adverts, purchases, chat, user content | No |
| Government app | No. The description says so and links the official sources |
| Sign-in details for the reviewer | All of the app works without signing in |
| Background location | No. Only while the app is open |
| Encryption (Apple) | Standard HTTPS only. Already declared in the app |
| Age rating | No violence, gambling, or adult content: lowest rating |
| Target age (Play) | 18 and over is the safe answer now that routes and emails can be collected. 13 and over needs a lawyer's view first: India's data law limits following the behaviour of people under 18 |

These answers describe the app in this repository. Check them again if you add adverts, statistics or accounts.

## Building again

```
cd native && npm ci && npm run android && cd android && ./gradlew assembleDebug   # test APK
```
For Play, copy `key.properties` and `traintrack-upload.jks` into `native/android` and run `./gradlew bundleRelease`. Both names are ignored by git. Raise `versionCode` each time.
`node store/shots.cjs` takes the pictures again. GitHub builds and opens both apps on every pull request that touches them (`.github/workflows/phone-apps.yml`).
