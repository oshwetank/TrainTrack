#!/bin/bash
# Installs the app on the running emulator or phone and checks that it opens and survives.
set -euo pipefail; cd "$(dirname "$0")"; A=${ANDROID_HOME:+$ANDROID_HOME/platform-tools/}adb; ID=in.oshwetank.railvista; mkdir -p /tmp/shots
screen() { $A shell rm -f /sdcard/u.xml; $A shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 || true; $A shell cat /sdcard/u.xml 2>/dev/null || true; }
alive() { [ "$(timeout 10 $A get-state 2>/dev/null)" = device ]; }
fail() { echo "::error::$1"; alive || { echo "::error::the emulator itself stopped, so this says nothing about the app"; sleep 5; tail -60 /tmp/emu.log 2>/dev/null || true; free -m || true; pgrep -af qemu | cut -c1-160 || echo 'no emulator process'; sudo dmesg 2>/dev/null | grep -iE 'segfault|qemu|oom|kvm|trap|killed' | tail -20 || true; exit 1; }; timeout 30 $A exec-out screencap -p > /tmp/shots/fail.png || true; timeout 30 $A logcat -d -t 300 | grep -iE "$ID|chromium|AndroidRuntime" | tail -40 || true; stuck || true; exit 1; }
# where the app was when it stopped answering: the main thread and the drawing threads
stuck() { local t; t=$(timeout 60 $A shell dumpsys dropbox --print data_app_anr 2>/dev/null) || true; echo "--- where the app was stuck"; awk '/^"(main|RenderThread|Chrome_InProcGp|CrRendererMain)/ {n=45} n-- > 0' <<< "$t" | cut -c1-200 | sed -n 1,170p; }
see() { for i in $(seq 40); do case "$(screen)" in *"$1"*) return 0;; *"isn't responding"*) $A shell input keyevent 4;; esac; alive || { sleep 10; alive || break; }; sleep 3; done; fail "never showed: $1"; }
# reads to the end of the screen: stopping at the first match breaks the pipe, and pipefail calls that a failure
tap() {
  local s b i
  for i in $(seq 12); do
    s=$(screen); b=$(tr '>' '\n' <<< "$s" | awk -v w="$1" 'index($0, w) && !n++' | sed -nE 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/p')
    [ -n "$b" ] && { set -- $b; $A shell input tap $((($1+$3)/2)) $((($2+$4)/2)); return 0; }
    sleep 2
  done
  fail "nothing to tap called: $1. The screen reads: $(grep -oE 'text="[^"]+"' <<< "$s" | tr '\n' ' ' | cut -c1-600 || true)"
}
# offline from the start: random taps must never spend the live server's requests
$A shell cmd connectivity airplane-mode enable; $A shell svc wifi disable; $A shell svc data disable; sleep 5
$A shell ping -c1 -W3 1.1.1.1 >/dev/null 2>&1 && fail "the phone is still online"
$A install -r android/app/build/outputs/apk/debug/app-debug.apk; $A logcat -c; $A shell am start -W -n $ID/.MainActivity
see "Where do you travel"; $A exec-out screencap -p > /tmp/shots/1-welcome.png; echo "::notice::Android $($A shell getprop ro.build.version.release | tr -d '\r'): the first screen shows"
sleep 2; tap "Mumbai"; sleep 2; tap "Continue"; see "Choose your look"; $A exec-out screencap -p > /tmp/shots/1-look.png
$A shell am force-stop $ID; $A shell am start -n $ID/.MainActivity >/dev/null; see "Where from?"  # the welcome comes once: the second start opens the trip screen
sleep 6; for i in 1 2 3 4; do $A shell input swipe 500 1900 500 500 200; done; sleep 2; $A exec-out screencap -p > /tmp/shots/2-lower.png
$A shell settings put system accelerometer_rotation 0; $A shell settings put system user_rotation 1; sleep 4; $A exec-out screencap -p > /tmp/shots/3-turned.png; cmp -s /tmp/shots/2-lower.png /tmp/shots/3-turned.png && fail "the phone did not turn"; $A shell settings put system user_rotation 0
for S in "7 6000" "8 3000"; do $A shell monkey -p $ID --throttle 60 --pct-syskeys 0 --pct-anyevent 0 -s $S > /tmp/monkey.log 2>&1 || { grep -E "NOT RESPONDING|CRASH|Reason|Long Msg|Load" /tmp/monkey.log | cut -c1-300 || true; fail "random taps stopped the app (seed and count: $S)"; }; tail -3 /tmp/monkey.log; done
# read the whole log first: with pipefail, a grep that stops at its first match looks like no match, and would hide a crash
LOG=$($A logcat -d); CRASH=$(grep -A12 "FATAL EXCEPTION" <<< "$LOG" || true); case "$CRASH" in *"$ID"*) fail "the app crashed";; esac; case "$LOG" in *"ANR in $ID"*) fail "the app froze";; esac
$A shell am start -n $ID/.MainActivity >/dev/null; sleep 6; $A shell pidof $ID >/dev/null || fail "not running at the end"; $A exec-out screencap -p > /tmp/shots/4-after.png
echo "::notice::Android: 9,000 random events, no crash and no freeze"
