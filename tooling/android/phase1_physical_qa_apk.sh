#!/usr/bin/env bash
set -euo pipefail
# Dedicated disposable CI checkout only. Never modifies the tracked app sources.
test "${GITHUB_ACTIONS:-}" = true
case "${GITHUB_EVENT_NAME:-}" in
  pull_request) test "${GITHUB_HEAD_REF:-}" = phase1/physical-qa-apk ;;
  push|workflow_dispatch) test "${GITHUB_REF_NAME:-}" = phase1/physical-qa-apk ;;
  *) exit 1 ;;
esac
candidate=bcce4af35e77ca9800ee6003ff63969eebab91cc
git merge-base --is-ancestor "$candidate" HEAD
git diff --exit-code "$candidate" HEAD -- apps/mobile
repo="$PWD"
python3 -B tooling/android/phase1_qa_manifest_test.py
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
# Force the local bundle rather than the default Metro entry. Use the SDK 54
# legacy host for this disposable Debug QA build only; do not change Release.
anchor = "override fun getUseDeveloperSupport(): Boolean = false"
assert s.count(anchor) == 1
s = s.replace(anchor, anchor + '\n    override fun getJSBundleFile(): String = "assets://index.android.bundle"')
main.write_text(s)
props = Path("android/gradle.properties")
s = props.read_text()
s, n = re.subn(r"(?m)^newArchEnabled=true\s*$", "newArchEnabled=false\n", s)
assert n == 1, "unexpected new architecture setting"
props.write_text(s)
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
# QA-only bundle overlay: leave __DEV__ false for the offline runtime, but
# preserve exactly the three navigation gates to the native Debug-only module.
# Verify original bytes restored after bundling; never edit tracked app sources permanently.
python3 - <<'PY'
from pathlib import Path
app = Path("App.tsx")
bridge = Path("modules/negresco-finance-security/src/NegrescoFinancePreview.ts")
for path, edits in (
    (app, [
        ("if(!__DEV__||Platform.OS!=='android'||AppState.currentState!=='active'||", "if(Platform.OS!=='android'||AppState.currentState!=='active'||"),
        ("{__DEV__&&Platform.OS==='android'&&<View style={s.visualFeature}>\n          <Text style={s.visualFeatureTitle}>Demonstração financeira nativa", "{Platform.OS==='android'&&<View style={s.visualFeature}>\n          <Text style={s.visualFeatureTitle}>Demonstração financeira nativa"),
    ]),
    (bridge, [("if (!__DEV__ || Platform.OS !== 'android') return false;", "if (Platform.OS !== 'android') return false;")]),
):
    text = path.read_text()
    for old, new in edits:
        assert text.count(old) == 1, f"unexpected QA overlay anchor: {path}"
        text = text.replace(old, new)
    path.write_text(text)
PY
git diff -- App.tsx modules/negresco-finance-security/src/NegrescoFinancePreview.ts > "$RUNNER_TEMP/qa-bundle-overlay.patch"
test -s "$RUNNER_TEMP/qa-bundle-overlay.patch"
restore_overlay() {
  git restore --source="$candidate" -- App.tsx modules/negresco-finance-security/src/NegrescoFinancePreview.ts
}
trap restore_overlay EXIT
# Device log 01:24:45: DevTools websocket exception in embedded runtime.
# Keep native Debug signing, but export production-mode JavaScript for offline QA.
CI=1 ./node_modules/.bin/expo export:embed --platform android --dev false --minify false \
  --entry-file "$entry" --bundle-output android/app/src/main/assets/index.android.bundle \
  --assets-dest android/app/src/main/res
restore_overlay
trap - EXIT
git diff --exit-code "$candidate" -- App.tsx modules/negresco-finance-security/src/NegrescoFinancePreview.ts
test -s android/app/src/main/assets/index.android.bundle
grep -aFq 'financeira nativa' android/app/src/main/assets/index.android.bundle
cd android
chmod +x gradlew
sed -i '/^networkTimeout=/d' gradle/wrapper/gradle-wrapper.properties
printf 'networkTimeout=60000\n' >> gradle/wrapper/gradle-wrapper.properties
# Disposable synthetic QA only: allow screenshots in the persistent central.
# The original source remains unchanged; even this overlay requires the exact
# isolated QA package and a debuggable application at runtime.
capture_path=modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticDebugPersistentFinanceActivity.kt
restore_capture_overlay() {
  git -C "$repo/apps/mobile" restore --source="$candidate" -- "$capture_path"
}
trap restore_capture_overlay EXIT
python3 - "../$capture_path" <<'PY'
import sys
from pathlib import Path
path=Path(sys.argv[1])
text=path.read_text()
old="    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)"
new="""    if (packageName != "com.negresco.finance.phase1qa" ||
        (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
      window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }"""
assert text.count(old)==1, "unexpected secure-window source"
path.write_text(text.replace(old,new))
PY
git -C "$repo/apps/mobile" diff -- "$capture_path" > "$RUNNER_TEMP/qa-capture-overlay.patch"
test -s "$RUNNER_TEMP/qa-capture-overlay.patch"
./gradlew :app:assembleDebug --no-daemon --stacktrace -PreactNativeArchitectures=arm64-v8a,x86_64
restore_capture_overlay
trap - EXIT
git -C "$repo" diff --exit-code "$candidate" -- apps/mobile
apk=app/build/outputs/apk/debug/app-debug.apk
test -s "$apk"
signer="$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -n1)"
aapt="$(dirname "$signer")/aapt"
test -x "$signer"
test -x "$aapt"
"$aapt" dump xmltree "$apk" AndroidManifest.xml > "$RUNNER_TEMP/qa-manifest-tree.txt"
python3 "$repo/tooling/android/phase1_qa_manifest.py" "$RUNNER_TEMP/qa-manifest-tree.txt"
unzip -p "$apk" assets/index.android.bundle > "$RUNNER_TEMP/qa-embedded.bundle"
grep -aFq 'financeira nativa' "$RUNNER_TEMP/qa-embedded.bundle"
unzip -Z1 "$apk" > "$RUNNER_TEMP/qa-apk-entries.txt"
grep -Eq '^lib/arm64-v8a/libsqlcipher\.so$' "$RUNNER_TEMP/qa-apk-entries.txt"
grep -Eq '^lib/x86_64/libsqlcipher\.so$' "$RUNNER_TEMP/qa-apk-entries.txt"
out="$RUNNER_TEMP/negresco-phase1-physical-qa"
mkdir -p "$out"
cp "$apk" "$out/Negresco-Finance-Phase1-QA-arm64.apk"
"$signer" verify --verbose --print-certs "$out/Negresco-Finance-Phase1-QA-arm64.apk" > "$out/signature.txt"
cp "$RUNNER_TEMP/qa-manifest-tree.txt" "$out/manifest-tree.txt"
cp "$RUNNER_TEMP/qa-bundle-overlay.patch" "$out/bundle-overlay.patch"
cp "$RUNNER_TEMP/qa-capture-overlay.patch" "$out/capture-overlay.patch"
printf 'candidate=%s\nbuild_commit=%s\nvariant=debug\njs_dev=false\nsynthetic_central_capture=QA_ONLY\npackage=com.negresco.finance.phase1qa\narchitecture=arm64-v8a,x86_64\nphysical_qa=NOT_EXECUTED\n' "$candidate" "$(git rev-parse HEAD)" > "$out/provenance.txt"
(cd "$out" && sha256sum Negresco-Finance-Phase1-QA-arm64.apk > SHA256SUMS)
git -C "$repo" diff --exit-code -- apps/mobile
