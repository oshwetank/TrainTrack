#!/bin/bash
# On a Mac: builds the iPhone app, opens it on simulated iPhone and iPad, and reads the words on the screen.
set -euo pipefail; cd "$(dirname "$0")"; ID=in.oshwetank.railvega; mkdir -p /tmp/shots
npm ci; npm run ios; xcodebuild -version | sed -n 1p
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO build > /tmp/build.log 2>&1 || { grep -E "error:|errors" /tmp/build.log | sort -u | head -20 | sed 's/^/::error::/'; tail -30 /tmp/build.log; exit 1; }
APP=$(find /tmp/dd/Build/Products -name "App.app" -maxdepth 2 | head -1); test -f "$APP/PrivacyInfo.xcprivacy" || { echo "::error::privacy file missing"; exit 1; }
cat > /tmp/read.swift <<'S'
import Vision; import AppKit
let r = VNRecognizeTextRequest(); try! VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1])).perform([r])
print((r.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " | "))
S
for KIND in iPhone iPad; do
  D=$(xcrun simctl list devices available | grep -E "^ +$KIND" | tail -1 | grep -oE "[0-9A-F-]{36}"); xcrun simctl boot "$D"; xcrun simctl bootstatus "$D" >/dev/null; xcrun simctl install "$D" "$APP"; xcrun simctl launch "$D" $ID
  # the heading wraps on a phone, so each line of it is read on its own
  OK=; for i in $(seq 25); do sleep 4; xcrun simctl io "$D" screenshot /tmp/shots/$KIND.png >/dev/null 2>&1; WORDS=$(swift /tmp/read.swift /tmp/shots/$KIND.png); case "$WORDS" in *"you travel"*"Mumbai"*"Long distance"*) OK=1; break;; esac; done
  [ $OK ] || { echo "::error::$KIND did not show the first screen. It shows: $WORDS"; exit 1; }
  # read the whole list first: with pipefail, a grep that stops at its first match looks like a failure
  sleep 5; RUNNING=$(xcrun simctl spawn "$D" launchctl list); grep -q $ID <<< "$RUNNING" || { echo "::error::$KIND: the app closed by itself"; exit 1; }
  echo "::notice::$KIND: the first screen shows. It reads: ${WORDS:0:300}"; xcrun simctl shutdown "$D"
done
