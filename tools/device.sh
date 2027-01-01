# Shared by the emulator scripts: reading the screen and tapping what is on it.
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

enter_into() {
  tap "$1" || return 1
  adb shell input text "$2"
  sleep 1
}

# The first thing the app asks for is an account. Enter on the last box sends it.
sign_up() {
  enter_into 'Username' tester && enter_into 'Password' secret1 && enter_into 'Confirm password' secret1
  adb shell input keyevent 66
  sleep 4
}

# Puts the sample projects into the app and starts it again.
load_samples() {
  adb root && sleep 4
  adb shell am force-stop $PKG
  adb push tests/fixtures/device/. $FILES/
  owner=$(adb shell stat -c %u:%g /data/data/$PKG | tr -d '\r')
  adb shell "chown -R $owner $FILES && restorecon -R $FILES"
  adb shell am start -W -n $PKG/.MainActivity
  sleep 6
}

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
