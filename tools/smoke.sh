#!/usr/bin/env bash
# Installs the APK on an emulator, opens the sample projects and records screenshots.
set -uo pipefail
PKG=com.rinsemotion.editor
FILES=/data/data/$PKG/files
mkdir -p shots
failed=0

shot() { adb exec-out screencap -p > "shots/$1.png"; }
tap() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  local at
  if ! at=$(python3 tools/tap.py /tmp/ui.xml "$1"); then failed=1; shot "missing-${1// /_}"; return 1; fi
  adb shell input tap $at
  sleep 2
}

adb install -r apk/app-release.apk || exit 1
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity
sleep 8
shot 01-first-launch

adb root && sleep 4
adb shell am force-stop $PKG
adb push tests/fixtures/device/. $FILES/
owner=$(adb shell stat -c %u:%g /data/data/$PKG | tr -d '\r')
adb shell "chown -R $owner $FILES && restorecon -R $FILES"
adb shell am start -W -n $PKG/.MainActivity
sleep 6
shot 02-home

open() {
  tap 'Saved Projects' && tap "$1" && sleep 6
}

open 'Smoke still' && shot 03-still-tiles
adb shell input keyevent 4; sleep 2
open 'Smoke video' && shot 04-video-frame50
tap 'Play' && shot 05-video-playing
adb shell input keyevent 4; sleep 2
open 'Smoke turned' && shot 06-rotated-video
adb shell input keyevent 4; sleep 2
open 'Smoke effects' && shot 07-video-effects
tap 'Effects' && shot 08-effects-panel
tap 'Done'
if tap 'Transform'; then
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
  if at=$(python3 tools/tap.py /tmp/ui.xml Trackpad); then
    read -r x y <<< "$at"
    adb shell input swipe $x $y $((x + 250)) $((y - 40)) 600
    sleep 3
    shot 09-after-trackpad-drag
  else
    failed=1
  fi
fi

adb logcat -d > shots/logcat.txt
grep -nE 'FATAL EXCEPTION|ReactNativeJS|AndroidRuntime: ' shots/logcat.txt | head -60
if grep -q 'FATAL EXCEPTION' shots/logcat.txt; then failed=1; fi
if ! adb shell pidof $PKG >/dev/null; then echo 'App is not running at the end'; failed=1; fi
exit $failed
