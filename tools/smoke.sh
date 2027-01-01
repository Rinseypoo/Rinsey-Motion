#!/usr/bin/env bash
# Installs the APK on an emulator, opens the sample projects and records screenshots.
set -uo pipefail
PKG=com.rinsemotion.editor
FILES=/data/data/$PKG/files
mkdir -p shots
failed=0

shot() { adb exec-out screencap -p > "shots/$1.png"; }
# Reads what is on screen. A slow test phone can report its own home screen as hung and cover
# the app with a dialog, which is answered before looking again.
look() {
  local answer at
  for _ in 1 2 3 4; do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb pull /sdcard/ui.xml /tmp/ui.xml >/dev/null 2>&1
    grep -q "isn't responding\|isn&apos;t responding" /tmp/ui.xml 2>/dev/null || return 0
    # The test phone's own home screen is not needed, so it is closed rather than waited for.
    answer='Wait'
    grep -q 'Pixel Launcher' /tmp/ui.xml && answer='Close app'
    at=$(python3 tools/tap.py /tmp/ui.xml "$answer") || return 0
    adb shell input tap $at
    sleep 5
  done
  # Still hung: the app is started again, so that one hang does not fail every later step.
  echo 'A not responding dialog would not go away, so the app was restarted'
  failed=1
  adb shell am force-stop $PKG
  adb shell am start -W -n $PKG/.MainActivity
  sleep 8
}
tap() {
  look
  local at
  if ! at=$(python3 tools/tap.py /tmp/ui.xml "$1"); then failed=1; shot "missing-${1//[^A-Za-z0-9]/_}"; return 1; fi
  adb shell input tap $at
  sleep 2
}

# Prints the centre of an element without tapping it.
find_at() {
  look
  python3 tools/tap.py /tmp/ui.xml "$1"
}

adb install -r apk/app-release.apk || exit 1
adb logcat -c
adb shell am start -W -n $PKG/.MainActivity
sleep 8
look
shot 01-first-launch

# The first thing the app asks for is an account. Enter on the last box sends it.
enter_into() {
  tap "$1" || return 1
  adb shell input text "$2"
  sleep 1
}
enter_into 'Username' tester && enter_into 'Password' secret1 && enter_into 'Confirm password' secret1
adb shell input keyevent 66
sleep 4
shot 01-signed-up

adb root && sleep 4
adb shell am force-stop $PKG
adb push tests/fixtures/device/. $FILES/
owner=$(adb shell stat -c %u:%g /data/data/$PKG | tr -d '\r')
adb shell "chown -R $owner $FILES && restorecon -R $FILES"
adb shell am start -W -n $PKG/.MainActivity
sleep 6
shot 02-home
adb shell input swipe 540 1800 540 600 500
sleep 3
shot 02-home-projects
adb shell am force-stop $PKG
adb shell am start -W -n $PKG/.MainActivity
sleep 6
if tap 'Templates'; then
  shot 02-home-templates
  tap 'Projects'
fi
if tap 'Settings'; then
  shot 02-settings
  # Out, refused with the wrong password, and back in with the right one.
  if tap 'Log out'; then
    shot 02-login
    enter_into 'Username' tester && enter_into 'Password' wrongpass
    adb shell input keyevent 66
    sleep 4
    shot 02-login-wrong
    if ! find_at 'That username and password do not match.' >/dev/null; then
      echo 'A wrong password was not refused'
      failed=1
    fi
    # The box still holds the wrong password, which is rubbed out from its end.
    tap 'Password'
    adb shell input keyevent 123
    adb shell input keyevent $(printf '67 %.0s' $(seq 1 12))
    adb shell input text secret1
    adb shell input keyevent 66
    sleep 4
    shot 02-logged-in
  else
    adb shell input keyevent 4
    sleep 2
  fi
fi
if tap 'Media'; then
  shot 02-media
  adb shell input keyevent 4
  sleep 2
fi

open() {
  local at
  # Scrolled until the name is clear of the bar at the bottom. A name below the bottom of the
  # list is still reported, where tapping it would hit the bar instead.
  for _ in 1 2 3 4 5 6 7 8; do
    if at=$(find_at "$1" 2>/dev/null) && (( ${at#* } < 2000 )); then break; fi
    adb shell input swipe 540 1700 540 1100 1000
    sleep 3
  done
  tap "$1" && sleep 6
}
# Back closes panels, then the clip tools, then the editor.
home() {
  for _ in 1 2 3 4 5 6; do
    look
    # Only the home screen has the Media button.
    python3 tools/tap.py /tmp/ui.xml 'Media' >/dev/null 2>&1 && return 0
    adb shell input keyevent 4
    sleep 2
  done
  failed=1
}

open 'Smoke still' && shot 03-still-tiles
home
open 'Smoke video' && shot 04-video-frame50
tap 'Play' && shot 05-video-playing
home
open 'Smoke turned' && shot 06-rotated-video
home

open 'Smoke effects' && shot 07-video-effects
tap 'Clip clip.mp4' && shot 08-clip-tools
tap 'Effects' && shot 09-effects-panel
if tap '+ Add Effect'; then
  sleep 4
  shot 10-effect-browser
  tap 'Distortion / Warp' && sleep 4 && shot 11-effect-category
  tap 'Twirl' && shot 12-effect-added
fi
tap 'Back to clip tools'
if tap 'Move & Transform'; then
  tap 'Add keyframe'
  # Drag the timeline to an earlier moment, then move the picture to make a second keyframe.
  if at=$(find_at 'Clip clip.mp4'); then
    read -r x y <<< "$at"
    adb shell input swipe 300 $y 520 $y 900
    sleep 2
  fi
  if at=$(find_at 'Trackpad'); then
    read -r x y <<< "$at"
    adb shell input swipe $x $y $((x + 220)) $((y - 40)) 600
    sleep 3
    shot 13-keyframes
  else
    failed=1
  fi
  tap 'Graph' && shot 14-graph
fi
tap 'Back to clip tools'
if tap 'Presets'; then
  tap "+ Save this clip's look" && tap 'Save preset' && shot 15-presets
fi
home

# Export a real video and keep it with the screenshots.
if open 'Smoke export' && tap 'Export'; then
  shot 16-export-options
  tap 'Export'
  saved=''
  for _ in $(seq 1 120); do
    saved=$(adb shell 'ls "/sdcard/Movies/Rinse Motion/" 2>/dev/null' | tr -d '\r' | grep 'mp4$' | head -1)
    [ -n "$saved" ] && break
    sleep 5
  done
  sleep 3
  shot 17-export-done
  if [ -n "$saved" ]; then
    adb pull "/sdcard/Movies/Rinse Motion/$saved" shots/export.mp4
  else
    echo 'No exported video appeared'
    failed=1
  fi
fi

# Layers: the staircase, playback with two videos at once, then hold and drag one.
home
if open 'Smoke export'; then
  shot 18-layers
  if at=$(find_at 'Play'); then
    adb shell input tap $at
    sleep 1
    shot 19-layers-playing
    sleep 8
    # A virtual phone plays several layers very slowly, so playback can still be running. Stop it
    # first: a busy app gets the touches late and reads a hold and drag as a swipe.
    if at=$(find_at 'Pause'); then
      adb shell input tap $at
      sleep 3
    fi
  fi
  # Tapping empty timeline space, left of 0s, lets go of the clip and hides the tool box.
  if at=$(find_at 'Clip still.png'); then
    adb shell input tap $at
    sleep 4
    if at=$(find_at '0s'); then
      read -r x y <<< "$at"
      adb shell input tap $((x - 100)) $((y + 100))
      sleep 6
      shot 21-deselected
      if find_at 'Arrange' >/dev/null; then
        echo 'The tool box is still showing after tapping off the clip'
        failed=1
      fi
      tap 'Add to timeline' && sleep 4 && shot 22-add-menu
      # A slow test phone can be read before the choices have been drawn.
      if ! find_at 'Overlay' >/dev/null && ! { sleep 6; find_at 'Overlay' >/dev/null; }; then
        echo 'The add button did not open its choices'
        failed=1
      fi
    fi
  else
    failed=1
  fi
fi

# Nulls, hold and drag, checking two layers, grouping and the rotate dial.
hold() {
  local at
  if ! at=$(find_at "$1"); then failed=1; shot "missing-${1// /_}"; return 1; fi
  adb shell input swipe $at $at 900
  sleep 3
}
home
if open 'Smoke nulls'; then
  shot 23-nulls
  if at=$(find_at 'Clip back.png'); then
    read -r x y <<< "$at"
    # Measured from the ruler's 0s mark, because the timeline itself can scroll.
    read -r zero _ <<< "$(find_at '0s')"
    before=$((x - zero))
    adb shell input draganddrop $x $y $((x + 150)) $y 1500
    sleep 4
    shot 24-moved
    read -r x y <<< "$(find_at 'Clip back.png')"
    read -r zero _ <<< "$(find_at '0s')"
    if [ $(((x - zero) - before)) -lt 60 ]; then
      echo "Holding and dragging did not move the layer ($before -> $((x - zero)))"
      failed=1
    fi
  else
    failed=1
  fi
  # The tool box from the move is closed, so that both layers are in reach.
  find_at 'Close clip tools' >/dev/null && tap 'Close clip tools'
  hold 'Clip front.png'
  hold 'Clip small.png'
  shot 25-checked
  if tap 'Group'; then
    sleep 2
    shot 26-grouped
    tap 'Move & Transform' && tap 'Rotate' && shot 27-dial
    if at=$(find_at 'Rotation dial'); then
      read -r x y <<< "$at"
      adb shell input swipe $((x + 150)) $y $x $((y + 150)) 900
      sleep 3
      shot 28-turned
    else
      failed=1
    fi
    tap 'Opacity' && shot 29-ruler
    tap 'Back to clip tools'
    tap 'Close clip tools'
    tap 'Add to timeline' && tap 'Null' && sleep 3 && shot 30-new-null
  fi
fi

# Aura and wipes, each setting's own keyframes, holding one to move it, and zooming.
home
if open 'Smoke aura'; then
  shot 31-aura-wipes
  tap 'Play' && sleep 2 && shot 32-aura-playing
  if at=$(find_at 'Pause'); then adb shell input tap $at; sleep 3; fi
  if tap 'Clip clover.png'; then
    shot 33-all-keyframes
    tap 'Move & Transform' && tap 'Scale' && shot 34-scale-keyframes
    if at=$(find_at 'Keyframe 30'); then
      read -r x y <<< "$at"
      adb shell input draganddrop $x $y $((x + 90)) $y 1500
      sleep 4
      shot 35-keyframe-moved
      if find_at 'Keyframe 30' >/dev/null; then
        echo 'Holding and dragging did not move the keyframe'
        failed=1
      fi
    else
      failed=1
      shot missing-Keyframe-30
    fi
    tap 'Move' && shot 36-move-keyframes
    tap 'Back to clip tools'
    tap 'Zoom in' && tap 'Zoom in' && shot 37-zoomed
    tap 'Effects' && shot 38-aura-settings
  fi
fi

# A video's sound taken out onto its own layer.
home
if open 'Smoke video' && tap 'Clip clip.mp4'; then
  if tap 'Extract audio'; then
    sleep 4
    shot 39-audio
    if ! find_at 'Clip Audio 1' >/dev/null; then
      echo 'Extract audio did not add an audio layer'
      failed=1
    fi
  fi
fi

# Depth on a null.
home
if open 'Smoke nulls' && tap 'Clip Null 1'; then
  if tap 'Move & Transform'; then
    shot 40-z-before
    if at=$(find_at 'Z'); then
      read -r _ y <<< "$at"
      adb shell input swipe 450 $y 750 $y 600
      sleep 4
      shot 41-z-nearer
    else
      failed=1
    fi
  fi
fi

# Every 3D effect at once, its section of the library, and the app icon.
home
if open 'Smoke 3d'; then
  shot 50-3d-shapes
  if tap 'Clip cube3d.png'; then
    shot 51-cube-clip
    tap 'Effects' && shot 52-cube-settings
    if tap '+ Add Effect'; then
      sleep 4
      shot 53-categories
      tap '3D' && sleep 5 && shot 54-3d-library
    fi
  fi
fi
# A null turning a cube, a sphere and two pictures in 3D.
home
if open 'Smoke turn'; then
  shot 57-turned-3d
  if tap 'Clip Null 1' && tap 'Move & Transform' && tap 'Rotate'; then
    shot 58-turn-controls
    if at=$(find_at 'Rotation dial'); then
      read -r x y <<< "$at"
      adb shell input swipe $((x + 130)) $y $x $((y + 130)) 900
      sleep 4
      shot 59-turned-more
    else
      failed=1
    fi
  fi
fi

# Masks: what they look like, that they export, and the panel that sets them.
home
if open 'Smoke mask'; then
  shot 60-masks
  if tap 'Export'; then
    tap 'Export'
    saved=''
    for _ in $(seq 1 120); do
      saved=$(adb shell 'ls "/sdcard/Movies/Rinse Motion/" 2>/dev/null' | tr -d '\r' | grep '^Smoke mask.*mp4$' | head -1)
      [ -n "$saved" ] && break
      sleep 5
    done
    sleep 5
    if [ -n "$saved" ]; then
      adb pull "/sdcard/Movies/Rinse Motion/$saved" shots/mask.mp4
      ffmpeg -loglevel error -ss 0.5 -i shots/mask.mp4 -frames:v 1 shots/63-mask-video.png 2>/dev/null || true
    else
      echo 'The masked video was not exported'
      failed=1
    fi
    tap 'Done'
  fi
  if tap 'Clip clover.png' && tap 'Mask'; then
    shot 61-mask-panel
    tap 'Layer mask Include' && sleep 4 && shot 62-mask-include
    tap 'Back to clip tools'
    tap 'Close clip tools'
  fi
  if tap 'Clip heart.png' && tap 'Mask'; then
    shot 64-shape-mask
  fi
fi

# Guide lines show while a finger is moving the layer.
home
if open 'Smoke still' && tap 'Clip still.png' && tap 'Move & Transform'; then
  if at=$(find_at 'Trackpad'); then
    read -r x y <<< "$at"
    adb shell input swipe $x $y $((x + 150)) $((y - 60)) 8000 &
    sleep 4
    shot 65-guides
    wait
  else
    failed=1
  fi
fi

# Typing a number instead of sliding to it.
type_into() {
  tap "Type $1" || return 1
  sleep 1
  adb shell input text "$2"
  sleep 1
}
home
if open 'Smoke still' && tap 'Clip still.png' && tap 'Move & Transform'; then
  if tap 'Opacity' && type_into 'Opacity' 40; then
    shot 66-typing
    tap 'Set' && shot 67-typed
    if ! find_at '40.0%' >/dev/null; then
      echo 'The typed opacity did not show'
      failed=1
    fi
  fi
  if tap 'Move' && type_into 'X' -25; then
    tap 'Set' && shot 68-typed-x
    if ! find_at 'X -25.0' >/dev/null; then
      echo 'The typed X did not show'
      failed=1
    fi
  fi
  if tap 'Rotate' && type_into 'Rotation' 33; then
    tap 'Set' && shot 69-typed-angle
  fi
fi

# Shapes: a project full of them, exported, then one added from the picker and recolored.
home
if open 'Smoke shapes'; then
  shot 70-shapes
  if tap 'Export'; then
    tap 'Export'
    saved=''
    for _ in $(seq 1 120); do
      saved=$(adb shell 'ls "/sdcard/Movies/Rinse Motion/" 2>/dev/null' | tr -d '\r' | grep '^Smoke shapes.*mp4$' | head -1)
      [ -n "$saved" ] && break
      sleep 5
    done
    sleep 5
    if [ -n "$saved" ]; then
      adb pull "/sdcard/Movies/Rinse Motion/$saved" shots/shapes.mp4
      ffmpeg -loglevel error -ss 0.3 -i shots/shapes.mp4 -frames:v 1 shots/70-shapes-video.png 2>/dev/null || true
    else
      echo 'The shapes video was not exported'
      failed=1
    fi
    tap 'Done'
  fi
  if tap 'Add to timeline' && tap 'Shape'; then
    sleep 3
    shot 71-shape-picker
    tap 'Shapes page 2' && sleep 2 && shot 72-shapes-page-2
    tap 'Shapes page 3' && sleep 2 && shot 73-shapes-page-3
    tap 'Shapes page 4' && sleep 2 && shot 74-shapes-page-4
    tap 'Shapes page 1' && sleep 2
    tap 'Shape Hexagon' && sleep 4 && shot 75-shape-added
    if tap 'Color & Fill'; then
      shot 76-fill-panel
      tap 'Color #EF4444' && sleep 3 && shot 77-shape-colored
      tap 'Change shape' && tap 'Shapes page 2' && sleep 2 && tap 'Shape Cloud' && sleep 4 && shot 78-shape-changed
      if ! find_at 'Clip Cloud' >/dev/null; then
        echo 'Changing the shape did not take'
        failed=1
      fi
    fi
  fi
fi

# New effects and a shape mask made for one layer, on screen and in the exported video.
home
if open 'Smoke new'; then
  sleep 4
  shot 80-new-effects
  if tap 'Export'; then
    tap 'Export'
    saved=''
    for _ in $(seq 1 120); do
      saved=$(adb shell 'ls "/sdcard/Movies/Rinse Motion/" 2>/dev/null' | tr -d '\r' | grep '^Smoke new.*mp4$' | head -1)
      [ -n "$saved" ] && break
      sleep 5
    done
    sleep 5
    if [ -n "$saved" ]; then
      adb pull "/sdcard/Movies/Rinse Motion/$saved" shots/new.mp4
      ffmpeg -loglevel error -ss 0.6 -i shots/new.mp4 -frames:v 1 shots/80-new-video.png 2>/dev/null || true
    else
      echo 'The video with the new effects was not exported'
      failed=1
    fi
    tap 'Done'
  fi
  # The sections of the library, which draws a picture of every effect in them.
  if tap 'Clip still.png' && tap 'Effects' && tap '+ Add Effect'; then
    sleep 5
    shot 81-library
    n=82
    for section in 'Color & Light' 'Drawing & Edge' 'Distortion / Warp' 'Procedural' 'Repeat' 'Matte / Mask / Key' 'Opacity / Visibility' 'Move / Transform'; do
      if tap "$section"; then
        sleep 14
        shot $n-section
        tap 'Close effect browser'
        sleep 2
      fi
      n=$((n + 1))
    done
    tap 'Close effect browser'
  fi
fi

# Masking a picture with a shape from the picker.
home
if open 'Smoke shapes' && tap 'Clip Square' && tap 'Mask'; then
  shot 90-mask-panel
  if tap 'Pick a mask shape'; then
    sleep 3
    tap 'Shapes page 2' && sleep 2 && tap 'Shape Star' && sleep 4 && shot 91-mask-added
    tap 'Layer mask Exclude' && sleep 4 && shot 92-mask-exclude
    tap 'Layer mask Include' && sleep 3
    tap 'Move the mask' && sleep 3 && shot 93-mask-move
  fi
fi

# The other layouts: choose each, open a layer's tools in it, and one tool.
layout() {
  tap 'Change layout' && sleep 2 && tap "$1" && sleep 4
}
home
if open 'Smoke shapes'; then
  tap 'Change layout' && sleep 2 && shot 94-change-layout
  tap 'Cancel'
  n=95
  for name in 'CapCut' 'Blurrr' 'Node Video'; do
    if layout "$name"; then
      shot $n-a-layout
      if tap 'Clip Square'; then
        shot $n-b-clip-tools
        tap 'Effects' && sleep 3 && shot $n-c-panel
        tap 'Back to clip tools'
        tap 'Close clip tools'
      fi
    fi
    n=$((n + 1))
  done
  # The choice is still there after leaving the project and coming back.
  home
  if open 'Smoke still'; then
    sleep 3
    shot 98-layout-kept
    if ! find_at 'Scrub bar' >/dev/null; then
      echo 'The chosen layout was not kept'
      failed=1
    fi
    layout 'Rinse Layout' && shot 99-rinse-again
  fi
fi

home
shot 55-home-logo
adb shell input keyevent 3
sleep 3
adb shell input swipe 540 1900 540 400 300
sleep 4
shot 56-app-icon

adb logcat -d > shots/logcat.txt
if grep 'Effects that did not compile' shots/logcat.txt; then failed=1; fi
grep -nE 'FATAL EXCEPTION|ReactNativeJS|AndroidRuntime: ' shots/logcat.txt | head -80
if grep -q 'FATAL EXCEPTION' shots/logcat.txt; then failed=1; fi
if ! adb shell pidof $PKG >/dev/null; then echo 'App is not running at the end'; failed=1; fi
exit $failed
