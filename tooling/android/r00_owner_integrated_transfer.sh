#!/usr/bin/env bash
# Fixed owner-host laboratory. No Gradle execution, no production data, no sudo.
set -euo pipefail
umask 077
[[ $(id -u) == 1000 && $(id -g) == 1000 ]] || exit 1
[[ $# == 1 && $1 =~ ^/tmp/r00-owner-artifacts\.[A-Za-z0-9]{8}$ && -d $1 && ! -L $1 ]] || { echo "Invalid artifact stage" >&2; exit 1; }
stage=$1
[[ $(stat -c '%u:%a' -- "$stage") == 1000:700 ]] || { echo "Unexpected artifact stage owner/mode" >&2; exit 1; }
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
cd "$root"
[[ $(git branch --show-current) == integration/r00-consolidation-firewall-20261204 ]] || exit 1
git diff --quiet HEAD -- tooling/android/r00_authenticated_pipeline.py tooling/android/r00_privilege_manifest.py tooling/android/r00_real_artifact_gate.py tooling/android/r00_owner_integrated_transfer.sh
source_dir="$root/tooling/android"
parent_user=$(readlink /proc/self/ns/user)
parent_mnt=$(readlink /proc/self/ns/mnt)
parent_net=$(readlink /proc/self/ns/net)
if /usr/bin/unshare --user --map-users=0:1000:1 --map-users=65534:100000:1 \
  --map-groups=0:1000:1 --map-groups=65534:100000:1 \
  --mount --net --fork --kill-child --propagation private \
  /usr/bin/env -i PATH=/usr/bin:/bin LANG=C LC_ALL=C /usr/bin/bash -s -- "$source_dir" "$stage" "$parent_user" "$parent_mnt" "$parent_net" <<'INNER'
set -euo pipefail
umask 077
/usr/bin/python3 -I -B - "${@:3}" <<'CHECK'
import os, sys
from pathlib import Path
assert os.geteuid() == 0
for name in ("uid_map", "gid_map"):
    assert Path("/proc/self/" + name).read_text().split() == ["0","1000","1","65534","100000","1"]
for name, parent in zip(("user","mnt","net"), sys.argv[1:], strict=True):
    assert os.readlink("/proc/self/ns/" + name) != parent
for line in Path("/proc/self/mountinfo").read_text().splitlines():
    assert not any(x.startswith(("shared:","master:")) for x in line.split(" - ",1)[0].split()[6:])
print("INTEGRATED_NAMESPACES=PASS")
CHECK
d=$(mktemp -d /tmp/r00-owner-code.XXXXXXXX)
mounted=0
cleanup() {
  local rc=$?
  trap - EXIT
  if (( mounted )); then /usr/bin/umount -- "$d" || exit 1; fi
  rmdir -- "$d" || exit 1
  exit "$rc"
}
trap cleanup EXIT
/usr/bin/mount --options-mode ignore --options-source disable -t tmpfs -o size=1m,mode=0755,uid=0,gid=0,nosuid,nodev,noexec tmpfs "$d"
mounted=1
for f in r00_authenticated_pipeline.py r00_privilege_manifest.py r00_real_artifact_gate.py; do
  /usr/bin/install -m 0444 -- "$1/$f" "$d/$f"
  /usr/bin/cmp -- "$1/$f" "$d/$f"
done
/usr/bin/mount --options-mode ignore --options-source disable -t tmpfs -o remount,ro,nosuid,nodev,noexec tmpfs "$d"
/usr/bin/python3 -I -B - "$d" <<'CODE_CHECK'
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import r00_authenticated_pipeline as pipeline
pipeline.require_namespace("owner-rootless")
pipeline.verify_stage_mount(sys.argv[1])
print("PRIVATE_CODE_STAGE=PASS")
CODE_CHECK
/usr/bin/python3 -I -B "$d/r00_real_artifact_gate.py" "$2" --integrated --owner-rootless
/usr/bin/umount -- "$d"
mounted=0
rmdir -- "$d"
trap - EXIT
echo "INTEGRATED_CLEANUP=PASS"
INNER
then
  echo "INTEGRATED_EXIT=0"
else
  rc=$?
  echo "INTEGRATED_EXIT=$rc"
  exit "$rc"
fi
