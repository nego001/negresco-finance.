#!/usr/bin/env bash
set -euo pipefail
out="$RUNNER_TEMP/negresco-phase1-physical-qa"
apk="$out/Negresco-Finance-Phase1-QA-arm64.apk"
pkg=com.negresco.finance.phase1qa
test -s "$apk"
(cd "$out" && sha256sum -c SHA256SUMS)
adb install "$apk"
adb shell svc wifi disable
adb shell svc data disable
adb shell input keyevent 82
adb logcat -c
capture() {
  adb logcat -d -v threadtime > "$out/startup-logcat.txt" || true
  adb exec-out screencap -p > "$out/startup-screen.png" || true
}
trap capture EXIT
for attempt in 1 2; do
  adb shell am force-stop "$pkg"
  adb shell am start -W -n "$pkg/com.negresco.finance.MainActivity"
  ready=false
  for tick in $(seq 1 24); do
    if adb shell uiautomator dump /sdcard/phase1-qa-window.xml >/dev/null 2>&1 && adb pull /sdcard/phase1-qa-window.xml "$out/startup-window-$attempt.xml" >/dev/null 2>&1; then
      if python3 - "$out/startup-window-$attempt.xml" <<'PY'
import sys
import xml.etree.ElementTree as ET
nodes=ET.parse(sys.argv[1]).getroot().iter("node")
home=[n for n in nodes if n.get("package")=="com.negresco.finance.phase1qa" and n.get("text")=="PAINEL PRINCIPAL" and n.get("bounds") not in ("", "[0,0][0,0]")]
assert len(home)==1, "Home not rendered"
PY
      then ready=true; break; fi
    fi
    sleep 3
  done
  test "$ready" = true
  adb shell pidof "$pkg" >/dev/null
  printf 'PASS: offline Home render, launch %s\n' "$attempt"
done
printf 'offline_home_launches=2/2\nphysical_qa=NOT_EXECUTED\n' > "$out/startup-smoke.txt"
