#!/usr/bin/env bash
# Measures how hard the app works while left alone, dragged, played and scrubbed. Run once for an
# older build and once for this one, each on a freshly started virtual phone, and again to see
# how much the numbers move by themselves.
#
#   tools/perf.sh label app.apk
set -uo pipefail
. tools/device.sh
BUILD=$1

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

adb install -r "$2" >/dev/null || exit 1
adb shell am start -W -n $PKG/.MainActivity >/dev/null
sleep 8
sign_up
load_samples
if ! open 'Smoke long'; then
  shot "perf-$BUILD-open-failed"
  exit 1
fi
# The timeline's little pictures are made once, which is not what is being measured.
sleep 25
clip=$(find_at 'Clip clip.mp4') || { shot "perf-$BUILD-no-clip"; exit 1; }
# Nothing is touched and nothing moves.
measure idle sleep 10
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
  adb logcat -d | grep -o 'Played [0-9].* ms' | sed "s/^/$BUILD /" | tee -a shots/perf.txt
  measure rest sleep 8
else
  failed=1
fi
# With a clip selected the tool box covers the rows, so the clip is let go of first. Otherwise the
# swipes land on the tools and nothing is scrubbed.
tap 'Close clip tools'
measure scrub scrub ${clip#* }
shot "perf-$BUILD-scrubbed"

# The same swipes over a video as large as a phone records, paused and then while it plays.
home
if open 'Smoke heavy' && clip=$(find_at 'Clip heavy.mp4') && at=$(find_at 'Play'); then
  sleep 15
  measure heavy scrub ${clip#* }
  shot "perf-$BUILD-heavy"
  # Caught with a finger still on it, to see that the picture keeps up.
  adb shell input swipe 900 ${clip#* } 300 ${clip#* } 5000 &
  sleep 2.5
  shot "perf-$BUILD-heavy-midswipe"
  wait
  sleep 3
  shot "perf-$BUILD-heavy-after"
  adb shell input tap $at
  sleep 1
  measure playing scrub ${clip#* }
  shot "perf-$BUILD-heavy-playing"
else
  shot "perf-$BUILD-heavy-failed"
  failed=1
fi
adb logcat -d | grep -q 'FATAL EXCEPTION' && { echo "$BUILD crashed"; failed=1; }
exit $failed
