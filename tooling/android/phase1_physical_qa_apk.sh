#!/usr/bin/env bash
set -euo pipefail
# Dedicated disposable CI checkout only. Never modifies the tracked app sources.
test "${GITHUB_ACTIONS:-}" = true
case "${GITHUB_EVENT_NAME:-}" in
  pull_request) test "${GITHUB_HEAD_REF:-}" = phase1/physical-qa-apk ;;
  push|workflow_dispatch) test "${GITHUB_REF_NAME:-}" = phase1/physical-qa-apk ;;
  *) exit 1 ;;
esac
candidate=13e6d60f6ed5b504e2cc8c0cfed11dcea029612e
git merge-base --is-ancestor "$candidate" HEAD
git diff --exit-code "$candidate" HEAD -- apps/mobile
repo="$PWD"
cd apps/mobile
node ../../tooling/android/guardiao_ci_locked_install_m148.mjs install
node ../../tooling/android/guardiao_ci_locked_install_m148.mjs prebuild
python3 - <<'PY'
from pathlib import Path
import re
import xml.etree.ElementTree as ET
gradle = Path("android/app/build.gradle")
s = gradle.read_text()
s, n = re.subn(r'(applicationId\s+["\'])com\.negresco\.finance(["\'])', r'\g<1>com.negresco.finance.phase1qa\2', s)
assert n == 1, "unexpected generated application ID"
gradle.write_text(s)
sources = list(Path("android/app/src/main").rglob("MainApplication.kt"))
assert len(sources) == 1
main = sources[0]
s = main.read_text()
s, n = re.subn(r'(override\s+fun\s+getUseDeveloperSupport\(\)\s*:\s*Boolean\s*=\s*)BuildConfig\.DEBUG', r'\g<1>false', s)
assert n == 1, "unexpected generated React host template"
main.write_text(s)
ns = "http://schemas.android.com/apk/res/android"
tools = "http://schemas.android.com/tools"
ET.register_namespace("android", ns)
ET.register_namespace("tools", tools)
path = Path("android/app/src/main/AndroidManifest.xml")
tree = ET.parse(path)
root = tree.getroot()
application = root.find("application")
assert application is not None
metadata = [e for e in application.findall("meta-data") if e.get("{"+ns+"}name") == "expo.modules.updates.ENABLED"]
assert len(metadata) == 1
metadata[0].set("{"+ns+"}value", "false")
application.set("{"+ns+"}allowBackup", "false")
application.set("{"+ns+"}label", "Negresco Finance QA")
tree.write(path, encoding="utf-8", xml_declaration=True)
# No external network access in this disposable variant, including Metro/OTA.
debug = Path("android/app/src/debug/AndroidManifest.xml")
assert debug.is_file()
tree = ET.parse(debug)
root = tree.getroot()
for item in list(root.findall("uses-permission")):
    if item.get("{"+ns+"}name") == "android.permission.INTERNET":
        root.remove(item)
ET.SubElement(root, "uses-permission", {"{"+ns+"}name":"android.permission.INTERNET", "{"+tools+"}node":"remove"})
tree.write(debug, encoding="utf-8", xml_declaration=True)
PY
mkdir -p android/app/src/main/assets
entry="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" android absolute | tail -n 1)"
test -f "$entry"
CI=1 ./node_modules/.bin/expo export:embed --platform android --dev true --minify false \
  --entry-file "$entry" --bundle-output android/app/src/main/assets/index.android.bundle \
  --assets-dest android/app/src/main/res
test -s android/app/src/main/assets/index.android.bundle
grep -aFq 'financeira nativa' android/app/src/main/assets/index.android.bundle
cd android
chmod +x gradlew
sed -i '/^networkTimeout=/d' gradle/wrapper/gradle-wrapper.properties
printf 'networkTimeout=60000\n' >> gradle/wrapper/gradle-wrapper.properties
./gradlew :app:assembleDebug --no-daemon --stacktrace -PreactNativeArchitectures=arm64-v8a
apk=app/build/outputs/apk/debug/app-debug.apk
test -s "$apk"
analyzer="$ANDROID_HOME/cmdline-tools/latest/bin/apkanalyzer"
signer="$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -n1)"
test -x "$signer"
test "$("$analyzer" manifest application-id "$apk")" = com.negresco.finance.phase1qa
test "$("$analyzer" manifest debuggable "$apk")" = true
"$analyzer" manifest print "$apk" > "$RUNNER_TEMP/qa-manifest.xml"
python3 - "$RUNNER_TEMP/qa-manifest.xml" <<'PY'
import sys
import xml.etree.ElementTree as ET
r=ET.parse(sys.argv[1]).getroot()
a="{http://schemas.android.com/apk/res/android}"
assert not any(e.get(a+"name")=="android.permission.INTERNET" for e in r.findall("uses-permission"))
app=r.find("application")
assert app.get(a+"allowBackup")=="false"
assert any(e.get(a+"name")=="expo.modules.updates.ENABLED" and e.get(a+"value")=="false" for e in app.findall("meta-data"))
activity=[e for e in app.findall("activity") if e.get(a+"name")=="com.negresco.finance.security.SyntheticDebugPersistentFinanceActivity"]
assert len(activity)==1 and activity[0].get(a+"exported")=="false"
PY
unzip -p "$apk" assets/index.android.bundle > "$RUNNER_TEMP/qa-embedded.bundle"
grep -aFq 'financeira nativa' "$RUNNER_TEMP/qa-embedded.bundle"
unzip -Z1 "$apk" > "$RUNNER_TEMP/qa-apk-entries.txt"
grep -Eq '^lib/arm64-v8a/libsqlcipher\.so$' "$RUNNER_TEMP/qa-apk-entries.txt"
out="$RUNNER_TEMP/negresco-phase1-physical-qa"
mkdir -p "$out"
cp "$apk" "$out/Negresco-Finance-Phase1-QA-arm64.apk"
"$signer" verify --verbose --print-certs "$out/Negresco-Finance-Phase1-QA-arm64.apk" > "$out/signature.txt"
cp "$RUNNER_TEMP/qa-manifest.xml" "$out/manifest.xml"
printf 'candidate=%s\nbuild_commit=%s\nvariant=debug\npackage=com.negresco.finance.phase1qa\narchitecture=arm64-v8a\nphysical_qa=NOT_EXECUTED\n' "$candidate" "$(git rev-parse HEAD)" > "$out/provenance.txt"
(cd "$out" && sha256sum Negresco-Finance-Phase1-QA-arm64.apk > SHA256SUMS)
git -C "$repo" diff --exit-code -- apps/mobile
