#!/usr/bin/env bash
# Measures how hard the app works while dragging, playing and scrubbing, for an older build and
# this one on the same virtual phone. They take turns twice, so a slow spell on the machine that
# runs the phone does not count against only one of them.
#
#   tools/perf.sh old.apk new.apk
set -uo pipefail
. tools/device.sh

app_pid() { adb shell pidof $PKG | tr -d '\r'; }

# Runs the gesture given after its name and writes down what it cost.
measure() {
  local what=$1 pid start end
  shift
  pid=$(app_pid)
  adb shell dumpsys gfxinfo $PKG reset >/dev/null
  adb shell "cat /proc/$pid/task/*/stat 2>/dev/null" >/tmp/before.txt
  start=$(date +%s%N)
  "$@"
  adb shell "cat /proc/$pid/task/*/stat 2>/dev/null" >/tmp/after.txt
  end=$(date +%s%N)
  adb shell dumpsys gfxinfo $PKG >/tmp/gfx.txt
  python3 tools/perf.py "$BUILD" "$what" "$pid" $(((end - start) / 1000000)) /tmp/before.txt /tmp/after.txt /tmp/gfx.txt |
    tee -a shots/perf.txt
}

drag() {
  local x=$1 y=$2
  for _ in 1 2 3; do
    adb shell input swipe $x $y $((x + 200)) $((y - 40)) 1500
    adb shell input swipe $((x + 200)) $((y - 40)) $x $y 1500
  done
  sleep 2
}
play() {
  adb shell input tap "$1" "$2"
  sleep 10
}
scrub() {
  local y=$1
  for _ in 1 2 3; do
    adb shell input swipe 900 $y 300 $y 1200
    adb shell input swipe 300 $y 900 $y 1200
  done
  sleep 3
}

run() {
  BUILD=$1
  adb uninstall $PKG >/dev/null 2>&1
  adb install -r "$2" >/dev/null || { failed=1; return 1; }
  adb shell am start -W -n $PKG/.MainActivity >/dev/null
  sleep 8
  sign_up
  load_samples
  open 'Smoke long' || return 1
  # The timeline's little pictures are made once, which is not what is being measured.
  sleep 25
  local clip at
  clip=$(find_at 'Clip clip.mp4') || { failed=1; return 1; }
  if tap 'Clip clip.mp4' && tap 'Move & Transform' && at=$(find_at 'Trackpad'); then
    measure drag drag $at
    shot "perf-$BUILD-drag"
    tap 'Back to clip tools'
  else
    failed=1
  fi
  if at=$(find_at 'Play'); then
    adb logcat -c
    measure play play $at
    shot "perf-$BUILD-playing"
    # The same button pauses.
    adb shell input tap $at
    sleep 4
    adb logcat -d | grep -o 'Played [0-9]* pictures in [0-9]* ms' | sed "s/^/$BUILD /" | tee -a shots/perf.txt
  else
    failed=1
  fi
  measure scrub scrub ${clip#* }
  shot "perf-$BUILD-scrubbed"
  adb logcat -d | grep -q 'FATAL EXCEPTION' && { echo "$BUILD crashed"; failed=1; }
}

for _ in 1 2; do
  run old "$1"
  run new "$2"
done
cat shots/perf.txt
exit $failed
