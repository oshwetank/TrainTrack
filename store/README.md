# Putting TrainTrack in the stores

Everything that can be prepared without your accounts is in this repository. Rules checked on 24 December 2026.

## What only you can do

1. **Decide on the live data plan.** The free plan is 500 requests a month for all users together, for non-commercial use. A store app would use that up on its first day, and the app would then show the timetable only. Ask the supplier for a paid plan, and to confirm in writing that keeping answers for a few minutes is allowed.
2. **Deploy the server** in `proxy/` (`npx wrangler deploy`). It has the security fixes, and without it the iPhone app gets no live trains. If you buy a bigger plan, set `DAILY_LIMIT` (now 150 a day).
3. **Merge to `main`**, so that the privacy page is public: https://oshwetank.github.io/TrainTrack/privacy.html

### Google Play
1. Open a developer account ($25, once) and verify who you are.
2. Keep the upload key and its password file safe, in two places. They are not in this repository and must never be.
3. Create the app, upload the `.aab`, and accept Play App Signing. Google then holds the final key, and a lost upload key can be replaced.
4. Paste the texts below. Add `play/icon-512.png`, `play/feature-1024x500.jpg` and the pictures in `play/phone` and `play/tablet`.
5. Personal accounts opened after 13 November 2023 must run a closed test with at least 12 people for 14 days in a row before going public.
6. Remove the test APK from your phone before installing from Play. The two are signed with different keys.

### Apple App Store
1. Join the Apple Developer Program ($99 a year).
2. You need a Mac with Xcode 26 or newer, your own or a rented cloud one. In `native/` run `npm ci && npm run ios`, open `ios/App/App.xcodeproj`, choose your team under Signing, then Product > Archive > Distribute.
3. Add the pictures in `apple/iphone` (6.9 inch) and `apple/ipad` (13 inch).
4. In the review notes, say what is below. Apple turns down apps that are only a website (rule 4.2). This one carries its timetable and works with no internet, but approval is Apple's decision.

## Texts

**Name:** TrainTrack: Mumbai Trains

**Subtitle (Apple) / short description (Play):** Mumbai locals and metro times (Apple, 30 characters at most). Mumbai local, metro and outstation trains. Works offline, no adverts. (Play, 80 at most)

**Description:**

> Pick two stations and see every train between them: platform, fast or slow, AC or non-AC, how late it is and where it is now.
>
> • Trips with a change made clear: five next trains for each part, and the minutes you have to spare
> • Tap a platform to see its next trains, with a plan of the station
> • Mumbai locals on the Western, Central, Harbour, Trans-Harbour and Uran lines, metro, monorail and ferries, bus numbers near stations, and outstation trains
> • Choose a train, watch it move between stations, and be told when to get off while the app is open
> • Ladies, Divyang and first class coaches, where the information is known
> • Live delays and platforms where a live report exists. Without one, the app says that the time is from the timetable
> • Outstation trains from any station to any other, by number or by name, with the live position
> • Keep your ticket: seat, status, reminders, and a picture to send your family
> • A faster way with one change, when it beats the direct train
> • Fares before you travel
> • Works without internet
> • Eleven styles: Rajasthani miniature, truck art, comic heroes of Mumbai's own (Dabba Dash, Signal Didi and Patang), and three clean ones with no pictures
> • No account, no adverts, no tracking
>
> TrainTrack is independent. It is not made by, or linked to, Indian Railways, Mumbai Metro or any government body. Timetables come from published railway documents. Check station boards before you travel.

**Category:** Maps & Navigation (Play), Navigation (Apple). **Keywords (Apple):** mumbai,local,train,metro,timetable,western,central,harbour,railway,platform,live,offline

**Privacy policy:** https://oshwetank.github.io/TrainTrack/privacy.html  **Support:** https://github.com/oshwetank/TrainTrack/issues

**Review notes:** No sign-in is needed. Choose Borivali and Churchgate, tap Show trains, then tap a train. The timetable is inside the app, so it works in aeroplane mode. Location is optional and never leaves the phone. All characters and pictures are original.

## Answers for the forms

| Question | Answer |
|---|---|
| Data collected or shared (Play Data safety, Apple App Privacy) | One item: the PNR, only when the user asks for its status. Play: "Other info", optional, for app functionality, processed for a short time, shared with the data supplier at the user's request. Apple: "Other data", app functionality, not linked to the user, not for tracking. Nothing else: location is used on the phone only, and a station code or train number is not linked to a person or kept |
| Notifications | Only reminders for a ticket, after the user turns them on |
| Data encrypted in transit | Yes |
| Can users delete their data | Yes, in Settings |
| Adverts, purchases, accounts, chat, user content | No |
| Government app | No. Mention the timetable sources if asked |
| Background location | No. Only while the app is open |
| Encryption (Apple) | Standard HTTPS only. Already declared in the app |
| Age rating | No violence, gambling, or adult content: lowest rating |
| Target age (Play) | 13 and over, which avoids the extra children's rules |

These answers describe the app in this repository. Check them again if you add adverts, statistics or accounts.

## Building again

```
cd native && npm ci && npm run android && cd android && ./gradlew assembleDebug   # test APK
```
For Play, copy `key.properties` and `traintrack-upload.jks` into `native/android` and run `./gradlew bundleRelease`. Both names are ignored by git. Raise `versionCode` each time.
`node store/shots.cjs` takes the pictures again. GitHub builds and opens both apps on every pull request that touches them (`.github/workflows/phone-apps.yml`).
