#!/usr/bin/env bash
# Owner-host byte intake only; historical pins, not production recommendations.
set -euo pipefail
umask 077
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
gate="$root/tooling/android/r00_real_artifact_gate.py"
expected=81041bb20efccc47f313c6fe0220b83dfefb7f7c
test "$(git hash-object "$gate")" = "$expected" || { echo "GATE_BLOB_MISMATCH" >&2; exit 1; }
stage=$(mktemp -d /tmp/r00-owner-artifacts.XXXXXXXX)
ok=0
cleanup() {
  rc=$?
  if (( ! ok )); then
    echo "BYTE_CHECK_EXIT=$rc"
    echo "UNQUALIFIED_STAGE=$stage"
  fi
}
trap cleanup EXIT
echo "ARTIFACT_STAGE=$stage"
for v in 8.10.2 8.11.1; do
  echo "DOWNLOAD_GRADLE_$v"
  /usr/bin/curl --disable --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 20 --max-time 360 --max-filesize 536870912 -o "$stage/gradle-$v-bin.zip" "https://downloads.gradle.org/distributions/gradle-$v-bin.zip"
  /usr/bin/curl --disable --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 20 --max-time 90 --max-filesize 43583 -o "$stage/gradle-wrapper-$v.jar" "https://raw.githubusercontent.com/gradle/gradle/v$v/gradle/wrapper/gradle-wrapper.jar"
done
chmod 0400 "$stage/"*.zip "$stage/"*.jar
/usr/bin/python3 -I -B "$gate" "$stage"
ok=1
echo "OFFICIAL_BYTE_CHECKS=PASS"
echo "VERIFIED_STAGE=$stage"
echo "BYTE_CHECK_EXIT=0"
