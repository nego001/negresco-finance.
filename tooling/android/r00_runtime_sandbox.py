"""Fixed-probe Linux namespace lab; no Gradle execution or release authorization."""
import errno
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile

PYTHON = '/usr/bin/python3'
UNSHARE = '/usr/bin/unshare'
MOUNT = '/usr/bin/mount'
SETPRIV = '/usr/bin/setpriv'
SCRIPT = str(Path(__file__).resolve())
FIXTURE = b'R00.34H fixed synthetic input\n'
DIGEST = hashlib.sha256(FIXTURE).hexdigest()


def run(args, env):
    return subprocess.run(args, env=env, check=True, capture_output=True, text=True, timeout=30)


def namespaces():
    return {k: os.readlink('/proc/self/ns/' + k) for k in ('user', 'mnt', 'net')}


def clean_env(home, tmp):
    return {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C',
            'HOME': str(home), 'GRADLE_USER_HOME': str(home / 'gradle'),
            'TMPDIR': str(tmp)}


def probe(root, parent_ns):
    stage = root / 'stage'
    artifact = stage / 'fixture'
    home = root / 'home'
    tmp = root / 'tmp'
    checks = {}
    checks['namespaces_distinct'] = all(namespaces()[k] != parent_ns[k] for k in parent_ns)
    status = dict(line.split(':', 1) for line in Path('/proc/self/status').read_text().splitlines() if ':' in line)
    checks['capabilities_zero'] = all(int(status[k].strip(), 16) == 0 for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb'))
    checks['no_new_privileges'] = status['NoNewPrivs'].strip() == '1'
    checks['environment_allowlist'] = dict(os.environ) == clean_env(home, tmp)
    checks['fresh_cache'] = not any((home / 'gradle').iterdir())
    flags = os.statvfs(stage).f_flag
    checks['mount_readonly_nosuid_nodev_noexec'] = all(flags & f for f in (os.ST_RDONLY, os.ST_NOSUID, os.ST_NODEV, os.ST_NOEXEC))
    checks['digest_before'] = hashlib.sha256(artifact.read_bytes()).hexdigest() == DIGEST
    mutations = {
        'create': lambda: (stage / 'new').touch(),
        'write': lambda: artifact.write_bytes(b'changed'),
        'chmod': lambda: artifact.chmod(0o600),
        'unlink': lambda: artifact.unlink(),
        'rename': lambda: artifact.rename(stage / 'renamed'),
        'mkdir': lambda: (stage / 'dir').mkdir(),
        'symlink': lambda: (stage / 'symlink').symlink_to(artifact),
        'hardlink': lambda: os.link(artifact, stage / 'hardlink'),
    }
    outcomes = {}
    for name, action in mutations.items():
        try:
            action()
            outcomes[name] = 'UNEXPECTED_SUCCESS'
        except OSError as exc:
            outcomes[name] = errno.errorcode.get(exc.errno, str(exc.errno))
        checks['deny_' + name] = outcomes[name] == 'EROFS'
    remount = subprocess.run([MOUNT, '-o', 'remount,rw', str(stage)], capture_output=True, text=True, timeout=10)
    checks['remount_denied'] = remount.returncode != 0 and bool(os.statvfs(stage).f_flag & os.ST_RDONLY)
    checks['network_only_loopback'] = {name for _, name in socket.if_nameindex()} == {'lo'}
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(2)
        try:
            sock.connect(('192.0.2.1', 443))
            network = 'UNEXPECTED_SUCCESS'
        except OSError as exc:
            network = errno.errorcode.get(exc.errno, str(exc.errno))
    checks['no_ipv4_route'] = network == 'ENETUNREACH'
    checks['digest_after'] = hashlib.sha256(artifact.read_bytes()).hexdigest() == DIGEST
    checks['stage_exact'] = sorted(p.name for p in stage.iterdir()) == ['fixture']
    checks['private_writable_tmp'] = not any(tmp.iterdir()) and stat_mode(tmp) == 0o700
    return {'checks': checks, 'mutationErrnos': outcomes, 'networkResult': network,
            'passed': all(checks.values()), 'executionAuthorized': False,
            'releaseAuthorization': False, 'decision': 'HOLD'}


def stat_mode(path):
    return path.stat().st_mode & 0o777


def inner(root, parent_ns):
    home, tmp, stage = (root / name for name in ('home', 'tmp', 'stage'))
    for directory in (home, tmp, stage, home / 'gradle'):
        directory.mkdir(mode=0o700)
    env = clean_env(home, tmp)
    run([MOUNT, '--make-rprivate', '/'], env)
    run([MOUNT, '-t', 'tmpfs', '-o', 'size=1m,nosuid,nodev,noexec', 'tmpfs', str(stage)], env)
    artifact = stage / 'fixture'
    artifact.write_bytes(FIXTURE)
    artifact.chmod(0o400)
    if hashlib.sha256(artifact.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError('fixture mismatch before remount')
    run([MOUNT, '-o', 'remount,ro,nosuid,nodev,noexec', str(stage)], env)
    result = run([SETPRIV, '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all',
                  '--no-new-privs', PYTHON, '-I', '-B', SCRIPT, 'probe', str(root), json.dumps(parent_ns)], env)
    return json.loads(result.stdout)


def main():
    if len(sys.argv) == 4 and sys.argv[1] in ('inner', 'probe'):
        root, parent_ns = Path(sys.argv[2]), json.loads(sys.argv[3])
        report = inner(root, parent_ns) if sys.argv[1] == 'inner' else probe(root, parent_ns)
    elif len(sys.argv) == 1:
        with tempfile.TemporaryDirectory(prefix='r00-sandbox-') as directory:
            root = Path(directory)
            env = {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C'}
            try:
                result = run([UNSHARE, '--user', '--map-root-user', '--mount', '--net', '--fork', '--kill-child',
                              PYTHON, '-I', '-B', SCRIPT, 'inner', str(root), json.dumps(namespaces())], env)
                report = json.loads(result.stdout)
            except (OSError, subprocess.SubprocessError, ValueError) as exc:
                report = {'passed': False, 'error': str(exc), 'stderr': getattr(exc, 'stderr', None),
                          'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
    else:
        raise SystemExit('fixed laboratory only; no external commands accepted')
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
