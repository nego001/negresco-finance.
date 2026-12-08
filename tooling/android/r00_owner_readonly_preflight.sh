#!/usr/bin/env bash
# Owner-host rootless qualification only. No artifact execution or production files.
set -euo pipefail
if [[ $(id -u) != 1000 || $(id -g) != 1000 ]]; then
  echo "Expected previously qualified owner UID/GID 1000" >&2
  exit 1
fi
parent_user=$(readlink /proc/self/ns/user)
parent_mnt=$(readlink /proc/self/ns/mnt)
parent_net=$(readlink /proc/self/ns/net)
if /usr/bin/unshare --user --map-users=0:1000:1 --map-users=65534:100000:1 \
  --map-groups=0:1000:1 --map-groups=65534:100000:1 \
  --mount --net --fork --kill-child --propagation private \
  /usr/bin/bash -s -- "$parent_user" "$parent_mnt" "$parent_net" <<'INNER'
set -euo pipefail
/usr/bin/python3 -I -B - "$@" <<'CHECK'
import os, sys
from pathlib import Path
assert os.geteuid() == 0
for name in ("uid_map", "gid_map"):
    assert Path("/proc/self/" + name).read_text().split() == ["0","1000","1","65534","100000","1"]
for name, parent in zip(("user","mnt","net"), sys.argv[1:], strict=True):
    assert os.readlink("/proc/self/ns/" + name) != parent
for line in Path("/proc/self/mountinfo").read_text().splitlines():
    assert not any(x.startswith(("shared:","master:")) for x in line.split(" - ",1)[0].split()[6:])
print("NAMESPACES_AND_MAPS=PASS")
CHECK
d=$(mktemp -d /tmp/r00-owner-ro.XXXXXXXX)
mounted=0
cleanup() {
  local rc=$?
  trap - EXIT
  if (( mounted )); then
    /usr/bin/umount -- "$d" || exit 1
  fi
  rmdir -- "$d" || exit 1
  exit "$rc"
}
trap cleanup EXIT
/usr/bin/mount -t tmpfs -o size=1m,mode=0755,nosuid,nodev,noexec tmpfs "$d"
mounted=1
printf 'r00 owner read-only fixture\n' > "$d/fixture"
# Synthetic file intentionally writable by DAC, so read-only mount is tested.
chmod 0666 "$d/fixture"
 /usr/bin/mount -o remount,ro,nosuid,nodev,noexec "$d"
 /usr/bin/env -i PATH=/usr/bin:/bin LANG=C /usr/bin/setpriv \
  --reuid=65534 --regid=65534 --clear-groups \
  --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs \
  /usr/bin/python3 -I -B - "$d/fixture" <<'RECEIVER'
import errno, os, sys
from pathlib import Path
p = Path(sys.argv[1])
fields = dict(line.split(":",1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
assert os.getresuid() == (65534,)*3 and os.getresgid() == (65534,)*3
assert not os.getgroups()
assert all(int(fields[k],16)==0 for k in ("CapInh","CapPrm","CapEff","CapBnd","CapAmb"))
assert fields["NoNewPrivs"].strip()=="1"
flags = os.statvfs(p).f_flag
assert all(flags & f for f in (os.ST_RDONLY,os.ST_NOSUID,os.ST_NODEV,os.ST_NOEXEC))
assert p.read_bytes() == b"r00 owner read-only fixture\n"
print("MOUNT_FLAGS=RO,NOSUID,NODEV,NOEXEC")
print("RECEIVER_READ=PASS")
try:
    p.write_bytes(b"changed")
except OSError as exc:
    assert exc.errno == errno.EROFS, repr(exc)
else:
    raise RuntimeError("write unexpectedly succeeded")
print("RECEIVER_WRITE=EROFS")
RECEIVER
/usr/bin/python3 -I -B - "$d/fixture" <<'VERIFY'
import sys
from pathlib import Path
assert Path(sys.argv[1]).read_bytes() == b"r00 owner read-only fixture\n"
print("FIXTURE_UNCHANGED=PASS")
VERIFY
/usr/bin/umount -- "$d"
mounted=0
rmdir -- "$d"
trap - EXIT
echo "CLEANUP=PASS"
INNER
then
  echo "READONLY_EXIT=0"
else
  rc=$?
  echo "READONLY_EXIT=$rc"
  exit "$rc"
fi
