# R00.34Q — Native Linux qualification preflight

Base 229a8a511ff57830adef82a45557b6e210d74656. Exact preflight source blob bf54cfab1ffb4c2dbca004890eb9c281c2ac1a78. Local execution container Linux 6.18.64, util-linux 2.41.5, Python 3.13.5, outer UID 0. Positive preflight exited 0: actual distinct user/mount/network namespaces, exact 0:0:65535 maps, private propagation, tmpfs ro/nosuid/nodev/noexec, receiver UID/GID 65534, no supplemental groups, all capability sets zero, NoNewPrivs, EROFS and unchanged fixed fixture. Missing explicit acknowledgement rejected with exit 1. This was not the user's machine or a VM qualification. The acknowledgement flag is an operator assertion, not automatic VM detection. Internal modes are trusted implementation details; do not call manually. Local HTTPS HEAD to official ZIP failed curl exit 6 DNS. No official bytes acquired in this turn, no integrated JAR transfer, full regression or CI.

## Native qualification runbook

Use a disposable Linux VM with no host shares, no sensitive files or production credentials, snapshot available, and authorized root inside the guest only. Do not run as root on the user's everyday host. Use an authenticated trusted checkout of the R00.34Q integration commit (not the lab-only branch); from the repository root, run Bash. Prerequisites: Python 3, git, curl, OpenSSL, sudo, util-linux with unshare/setpriv, namespace and mount support. No host policy modifications. Confirm the exact checked-out commit and source blobs before privileged operations. The following commands do not execute or extract Gradle.

```bash
set -euo pipefail
test "$(id -u)" -ne 0
git hash-object tooling/android/r00_native_preflight.py | grep -Fx bf54cfab1ffb4c2dbca004890eb9c281c2ac1a78
git hash-object tooling/android/r00_authenticated_pipeline.py | grep -Fx 966e8f0ea447f51d0e9061e7bd3a48693491d54d
git hash-object tooling/android/r00_privilege_manifest.py | grep -Fx 3c7bac433c2b486a40dbe839dc2aa6f79ddb21e2
git hash-object tooling/android/r00_real_artifact_gate.py | grep -Fx 98c0071a318e2c54bbc6f650c9edde80dbe3d99f
lab=$(sudo mktemp -d /tmp/r00-native-src.XXXXXXXX)
trap 'sudo rm -rf -- "$lab"' EXIT
sudo chmod 0755 "$lab"
for file in r00_native_preflight r00_authenticated_pipeline r00_privilege_manifest r00_real_artifact_gate; do
  sudo install -m 0444 "tooling/android/$file.py" "$lab/$file.py"
done
sudo /usr/bin/env -i PATH=/usr/bin:/bin LANG=C LC_ALL=C /usr/bin/python3 -I -B "$lab/r00_native_preflight.py" --disposable-vm | tee r00-preflight.json
umask 077
stage=$(mktemp -d)
for v in 8.10.2 8.11.1; do
  curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 360 --max-filesize 536870912 -o "$stage/gradle-$v-bin.zip" "https://downloads.gradle.org/distributions/gradle-$v-bin.zip"
  curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 90 --max-filesize 43583 -o "$stage/gradle-wrapper-$v.jar" "https://raw.githubusercontent.com/gradle/gradle/v$v/gradle/wrapper/gradle-wrapper.jar"
done
/usr/bin/python3 -I -B "$lab/r00_real_artifact_gate.py" "$stage" | tee r00-byte-checks.json
sudo /usr/bin/env -i PATH=/usr/bin:/bin LANG=C LC_ALL=C /usr/bin/unshare --user --map-users=0:0:65535 --map-groups=0:0:65535 --mount --net --fork --kill-child --propagation private /usr/bin/python3 -I -B "$lab/r00_authenticated_pipeline.py" -v
sudo /usr/bin/env -i PATH=/usr/bin:/bin LANG=C LC_ALL=C /usr/bin/unshare --user --map-users=0:0:65535 --map-groups=0:0:65535 --mount --net --fork --kill-child --propagation private /usr/bin/python3 -I -B "$lab/r00_real_artifact_gate.py" "$stage" --integrated | tee r00-integrated.json
printf 'STAGING=%s\n' "$stage"
```

Keep the three JSON reports and actual test output; stop on any error. The runbook as a whole has not executed. Preflight uses synthetic fixed bytes; does not prove general hostile process confinement, production trust anchor, real artifact transfer or runner qualification. No product workflow changes or execution/release authorization. R00 IN_PROGRESS, R01–R16 LOCKED, production HOLD.
