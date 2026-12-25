# Security check, 24 December 2026 (version 5.0.0, checked again for 6.0.0, 6.1.0, 6.2.0, 6.3.0 and 6.4.0)

Looked at: every place the app writes to the screen, saved data, addresses, the live answers, the server, the Android and iPhone projects, their packages, and all 88 past commits for leaked keys. This was a review by the app's builder, not by an outside firm.

## Found and fixed

| Risk | What could happen | Now |
|---|---|---|
| High | Anyone could use up the month's live requests: any made-up train number or `?hours=` value was a new question to the live supplier | Extra parameters ignored, only 5-digit train numbers, and at most 150 questions a day whoever asks. 5,000 fake trains in a test reached it 40 times with the limit set to 40 |
| Medium | Two requests at the same moment after a server restart could ignore "stop asking" | Both wait for the saved state |
| Medium | A shared link with `?at=` showed trains for another time as if it were now | Works only on a computer running the tests |
| Medium | Damaged saved data could break the first screen every time the app opened | Every saved value is checked, and bad ones dropped |
| Low | Damaged live answers stopped the live reader | Read as "no report" |
| Low | A huge live answer could choke the phone | Reading stops at 3 MB |
| Low | Changing the address before the app had loaded gave an error | Ignored until ready |
| Low | The server repeated a stranger's address in its refusal | Not any more |
| Low | Android copied app data to cloud backup, had a file-sharing part it never used, and sent browser statistics | All off. Unencrypted traffic blocked |
| Low | Found by the code scanner: the offline part took an "update now" message without checking who sent it, and a test-only web server could be asked for files outside its folder | Sender checked, folder enforced |
| Low | Phones with an older browser engine showed the clock dark on dark | White icons there |
| Low | A known fault in a build tool (`tar`) | Updated. `npm audit`: 0 |

**The server fixes work only after you deploy `proxy/`.** Until then the first two rows still apply to the live server.

## Checked, nothing found

- No key or password in the files or in any past commit.
- Attack code in station names, train names, platforms, searches, links and saved data shows as plain text and does not run. The page also forbids code from anywhere else.
- No adverts or outside code. The app talks only to its own files and the live server.
- Location is asked for only when the user turns a feature on, and is not sent (since 6.4.0 the name of the nearest station is, after a yes).
- Android: only the opening screen can be started by other apps. No inspection of the app's pages.

## New in 6.2.0

- **PNR status.** A PNR is private, so the server takes only 10 digits, tells browsers not to keep the answer, holds it in memory for 10 minutes and never writes it down. At most 30 lookups a day, and 5 per address in 10 minutes. The answer shown has no names. A PNR is never in a shared picture, a shared message or a calendar file.
- **Pasted ticket messages** are read on the phone. Attack code in them shows as plain text.
- **Android** has one small file-sharing part again, for the shared picture only. Other apps can read that one picture when the user sends it to them, and nothing else. The exact alarm permission that the reminder part asks for is taken out.

## Kept up by itself

- GitHub's code scanner (CodeQL) reads the code on every pull request and once a month.
- The build tools GitHub uses are locked to exact versions, so nobody can swap them unnoticed. Dependabot proposes updates once a month.
- `.github/SECURITY.md` says how to report a problem privately.
- The page tells no other site which screen you came from (`no-referrer`).

This is good practice for a company product. It is not a certificate: ISO 27001, SOC 2 or a test by an outside firm need an organisation and money, and none has been done.

## Left as it is

- The server checks which website is asking, but a program can lie about that. The daily and per-address limits are the real protection. For a big launch, add Cloudflare's own rate limiting.
- `mcp/cloud-run/` and `MCP_SETUP.md` are old developer tools with cloud permissions. The app does not use them. Delete them if you do not.
- The test APK is signed with a test key. Share it for testing only.

## Stress test

`node tests/stress.cjs` runs: random tappers with a failing network, 404 damaged live answers, 60 starts with hostile saved data, 29 strange addresses, every hour, new year and leap day, a server that hangs or sends 300 MB, 480 screens in a row for memory, 80 style changes on a phone six times slower, and all screens in all eleven styles from 280 to 1,920 px. Never run it against the real live server.

## New in 6.3.0
- The live server can hold a second supplier's key (`RAILCORE_API_KEY`, a Worker secret). Each key is sent only to its own supplier. The second source has its own daily limit, 90 questions, and is asked only when the first cannot answer. Tested in `tests/proxy.test.mjs`.
- City files and the trains of all India come from the app's own address. The content rules of the page did not change.
- The last delays heard are kept on the phone for a short time (`traintrack2-late`). "Erase my data" and switching live trains off remove them.
- On Android, Google Play services shows the question that switches location on. The app gets back only yes or no.

## New in 6.4.0
- **Sign-in codes.** Six digits from the system's secure random source, stored only as a salted hash, good for 10 minutes, one use and five tries, which are counted before the check so that many at once do not help. One code a minute and five a day per address, 20 per internet address in 10 minutes, 250 emails and 50 SMS a day in all. Indian mobile numbers only, so nobody can run up a bill with messages abroad.
- **The answer is the same** whether an email is known or not.
- **Sign-in tokens** are 256 random bits. The server keeps only their hash.
- **Routes and people are apart:** two stores with no shared field. A leak of one does not reveal the other. A person's exact place never reaches the server.
- **The owner's page** needs a password of 16 letters or more, compared in constant time, with ten tries in 10 minutes. It runs only its own code. Text from riders is shown as plain text, and the downloaded list cannot carry spreadsheet formulas.
- **Known limits:** a program can pretend to be the app and send false counts, or use up the day's emails. The daily limits keep the cost at zero, not the numbers perfect. Limits per internet address live in memory and start again when the server restarts.
