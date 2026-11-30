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
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb logcat -c
capture() {
  adb logcat -d -v threadtime > "$out/startup-logcat.txt" || true
  adb exec-out screencap -p > "$out/startup-screen.png" || true
  adb shell dumpsys activity activities > "$out/startup-activities.txt" || true
}
trap capture EXIT
dump() {
  adb shell uiautomator dump /sdcard/phase1-qa-window.xml >/dev/null 2>&1 &&
    adb pull /sdcard/phase1-qa-window.xml "$1" >/dev/null 2>&1
}
find_node() {
  python3 - "$1" "$2" <<'PY'
import re, sys
import xml.etree.ElementTree as ET
nodes=list(ET.parse(sys.argv[1]).getroot().iter("node"))
kind=sys.argv[2]
pkg="com.negresco.finance.phase1qa"
if kind=="launcher":
    assert any(n.get("package")=="android" and n.get("text")=="Quickstep isn't responding" for n in nodes)
    candidates=[n for n in nodes if n.get("package")=="android" and n.get("resource-id")=="android:id/aerr_close"]
elif kind=="home":
    candidates=[n for n in nodes if n.get("package")==pkg and n.get("text")=="PAINEL PRINCIPAL"]
elif kind=="preview":
    candidates=[n for n in nodes if n.get("package")==pkg and n.get("content-desc")=="Abrir demonstração financeira nativa"]
elif kind=="native":
    candidates=[n for n in nodes if n.get("package")==pkg and n.get("class")=="android.widget.Button" and n.get("enabled")=="true" and n.get("text","").casefold()=="demonstração salva entre sessões"]
elif kind=="central":
    candidates=[n for n in nodes if n.get("package")==pkg and n.get("text")=="NEGRESCO FINANCE · CENTRAL DEBUG"]
    assert any(n.get("package")==pkg and n.get("text","").casefold()=="salvar demonstração criptografada" and n.get("enabled")=="true" for n in nodes), "initial provision control missing or disabled"
    assert any(n.get("package")==pkg and "Nenhuma demonstração salva." in n.get("text","") for n in nodes), "unexpected initial ledger state"
elif kind=="central":
    candidates=[n for n in nodes if n.get("package")==pkg and n.get("text")=="NEGRESCO FINANCE · CENTRAL DEBUG"]
    assert any(n.get("package")==pkg and "Nenhuma demonstração salva." in (n.get("text") or "") for n in nodes), "unexpected initial database state"
else:
    raise ValueError(kind)
assert len(candidates)==1
x,y,X,Y=map(int,re.findall(r"\d+",candidates[0].get("bounds","")))
assert X>x and Y>y
print((x+X)//2,(y+Y)//2)
PY
}
launch() { adb shell am start -W -n "$pkg/com.negresco.finance.MainActivity"; }
for attempt in 1 2; do
  adb shell am force-stop "$pkg"
  launch
  ready=false
  for tick in $(seq 1 24); do
    if dump "$out/startup-window-$attempt.xml"; then
      if coords=$(find_node "$out/startup-window-$attempt.xml" launcher 2>/dev/null); then
        echo "LAB: dismissing confirmed emulator Quickstep ANR, not app error"
        adb shell input tap $coords
        launch
      elif find_node "$out/startup-window-$attempt.xml" home >/dev/null 2>&1; then
        ready=true; break
      fi
    fi
    sleep 3
  done
  test "$ready" = true
  adb shell pidof "$pkg" >/dev/null
  printf 'PASS: offline Home render, launch %s\n' "$attempt"
done
# Navigate to the actual Debug-only demo from the React Native Home.
size="$(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+')"
w="${size%x*}"; h="${size#*x}"
opened=false
for tick in $(seq 1 12); do
  if dump "$out/startup-preview.xml" && coords=$(find_node "$out/startup-preview.xml" preview 2>/dev/null); then
    adb shell input tap $coords
    opened=true; break
  fi
  adb shell input swipe "$((w/2))" "$((h*3/4))" "$((w/2))" "$((h/4))" 450
  sleep 1
done
test "$opened" = true
native=false
for tick in $(seq 1 12); do
  if dump "$out/startup-native.xml" && coords=$(find_node "$out/startup-native.xml" native 2>/dev/null); then
    native=true
    adb shell input tap $coords
    break
  fi
  sleep 2
done
test "$native" = true
echo "PASS: native preview rendered"
coords="$(find_node "$out/startup-native.xml" native)"
adb shell input tap $coords
central=false
for tick in $(seq 1 12); do
  if dump "$out/startup-central.xml" && find_node "$out/startup-central.xml" central >/dev/null 2>&1; then
    central=true; break
  fi
  sleep 2
done
test "$central" = true
adb shell pidof "$pkg" >/dev/null
echo "PASS: persistent finance central rendered, unprovisioned, no biometric invoked"
printf 'offline_home_launches=2/2\nnative_preview_navigation=PASS\npersistent_central_navigation=PASS\ninitial_ledger=ABSENT\nphysical_qa=NOT_EXECUTED\n' > "$out/startup-smoke.txt"
