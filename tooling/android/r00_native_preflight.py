"""Fixed native Linux preflight. Run only in a trusted disposable Linux VM."""
import errno
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ENV = {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C'}
PYTHON = '/usr/bin/python3'
SCRIPT = str(Path(__file__).resolve())
MOUNT = '/usr/bin/mount'
MAP = ['0', '0', '65535']
FIXTURE = b'r00 native preflight\n'


def run(args):
    return subprocess.run(args, env=ENV, capture_output=True, text=True,
                          check=True, timeout=20)


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def namespaces():
    return {k: os.readlink('/proc/self/ns/' + k) for k in ('user', 'mnt', 'net')}


def receiver(path):
    fields = dict(line.split(':', 1) for line in Path('/proc/self/status').read_text().splitlines() if ':' in line)
    require(os.getresuid() == (65534,)*3 and os.getresgid() == (65534,)*3, 'receiver identity')
    require(not os.getgroups(), 'supplementary groups')
    require(all(int(fields[k].strip(), 16) == 0 for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb')), 'capabilities')
    require(fields['NoNewPrivs'].strip() == '1', 'NoNewPrivs')
    require(Path(path).read_bytes() == FIXTURE, 'fixture mismatch')
    try:
        Path(path).write_bytes(b'changed')
    except OSError as exc:
        require(exc.errno == errno.EROFS, 'expected EROFS')
    else:
        raise ValueError('write unexpectedly succeeded')
    print(json.dumps({'uid': 65534, 'gid': 65534, 'groups': 0, 'capabilitiesZero': True,
                      'noNewPrivs': True, 'writeErrno': 'EROFS'}))


def inner(parent):
    require(os.geteuid() == 0, 'supervisor identity')
    require(all(Path('/proc/self/' + k).read_text().split() == MAP for k in ('uid_map', 'gid_map')), 'mapping mismatch')
    require(all(namespaces()[k] != parent[k] for k in parent), 'namespace mismatch')
    require(not any(v.startswith(('shared:', 'master:')) for line in Path('/proc/self/mountinfo').read_text().splitlines()
                    for v in line.split(' - ', 1)[0].split()[6:]), 'mount propagation not private')
    with tempfile.TemporaryDirectory(prefix='r00-native-') as directory:
        run([MOUNT, '-t', 'tmpfs', '-o', 'size=1m,mode=0755,nosuid,nodev,noexec', 'tmpfs', directory])
        try:
            target = Path(directory) / 'fixture'
            target.write_bytes(FIXTURE)
            target.chmod(0o444)
            run([MOUNT, '-o', 'remount,ro,nosuid,nodev,noexec', directory])
            flags = os.statvfs(directory).f_flag
            require(all(flags & f for f in (os.ST_RDONLY, os.ST_NOSUID, os.ST_NODEV, os.ST_NOEXEC)), 'mount flags')
            child = run(['/usr/bin/setpriv', '--reuid=65534', '--regid=65534', '--clear-groups',
                         '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs',
                         PYTHON, '-I', '-B', SCRIPT, 'receiver', str(target)])
            require(target.read_bytes() == FIXTURE, 'post-receiver bytes changed')
            print(json.dumps({'exactMaps': True, 'distinctNamespaces': True, 'privatePropagation': True,
                              'readOnlyMount': True, 'receiver': json.loads(child.stdout), 'bytesUnchanged': True}))
        finally:
            run(['/usr/bin/umount', directory])


def main():
    if len(sys.argv) == 3 and sys.argv[1] == 'receiver':
        receiver(sys.argv[2])
        return 0
    if len(sys.argv) == 3 and sys.argv[1] == 'inner':
        inner(json.loads(sys.argv[2]))
        return 0
    report = {'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
    try:
        require(sys.argv[1:] == ['--disposable-vm'], 'explicit disposable VM acknowledgement required')
        require(os.geteuid() == 0, 'root supervisor required inside disposable VM')
        child = run(['/usr/bin/unshare', '--user', '--map-users=0:0:65535', '--map-groups=0:0:65535',
                     '--mount', '--net', '--fork', '--kill-child', '--propagation', 'private',
                     PYTHON, '-I', '-B', SCRIPT, 'inner', json.dumps(namespaces())])
        report.update(passed=True, checks=json.loads(child.stdout))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        report.update(passed=False, error=str(exc), stderr=getattr(exc, 'stderr', None))
    print(json.dumps(report, sort_keys=True))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
