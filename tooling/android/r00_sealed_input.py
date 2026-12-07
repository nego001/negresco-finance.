"""Fixed Linux laboratory: sealed memfd and empty chroot probe, never runs Gradle."""
import ctypes
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

FIXTURE = b'R00.34I fixed input\n'
DIGEST = hashlib.sha256(FIXTURE).hexdigest()
SEALS = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
LIBC = ctypes.CDLL(None, use_errno=True)


def checked(result):
    if result < 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code))
    return result


def status():
    return dict(line.split(':', 1) for line in Path('/proc/self/status').read_text().splitlines() if ':' in line)


def deny(action, expected):
    try:
        action()
    except OSError as exc:
        return errno.errorcode.get(exc.errno, str(exc.errno)) if exc.errno == expected else 'WRONG_ERRNO:' + str(exc.errno)
    return 'UNEXPECTED_SUCCESS'


def seal():
    fd = os.memfd_create('r00-fixed', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    try:
        if os.write(fd, FIXTURE) != len(FIXTURE):
            raise RuntimeError('short write')
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, SEALS)
        return fd
    except BaseException:
        os.close(fd)
        raise


def open_read(path):
    with open(path, 'rb') as stream:
        stream.read(1)


def probe(root, outside, parent_ns):
    checks = {}
    outcomes = {}
    checks['namespaces_distinct'] = all(os.readlink('/proc/self/ns/' + k) != v for k, v in parent_ns.items())
    checks['outside_exists_before'] = Path(outside).read_bytes() == b'external fixture'
    fd = seal()
    try:
        checks['seals_exact'] = fcntl.fcntl(fd, fcntl.F_GET_SEALS) == SEALS
        checks['digest_before'] = hashlib.sha256(os.pread(fd, len(FIXTURE), 0)).hexdigest() == DIGEST
        # Preserve a read-only proc status descriptor for post-drop verification only.
        proc_status = os.open('/proc/self/status', os.O_RDONLY | os.O_CLOEXEC)
        last_cap = int(Path('/proc/sys/kernel/cap_last_cap').read_text())
        os.chroot(root)
        os.chdir('/')
        for cap in range(last_cap + 1):
            checked(LIBC.prctl(24, cap, 0, 0, 0))
        checked(LIBC.prctl(38, 1, 0, 0, 0))
        # Linux capability API v3, two 32-bit words per set.
        header = (ctypes.c_uint32 * 2)(0x20080522, 0)
        data = (ctypes.c_uint32 * 6)(0, 0, 0, 0, 0, 0)
        checked(LIBC.capset(ctypes.byref(header), ctypes.byref(data)))
        st = dict(line.split(':', 1) for line in os.read(proc_status, 65536).decode().splitlines() if ':' in line)
        os.close(proc_status)
        checks['capabilities_zero'] = all(int(st[k].strip(), 16) == 0 for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb'))
        checks['no_new_privileges'] = st['NoNewPrivs'].strip() == '1'
        checks['cwd_root'] = os.getcwd() == '/'
        checks['root_empty'] = os.listdir('/') == []
        operations = {
            'sealed_write': (lambda: os.pwrite(fd, b'X', 0), errno.EPERM),
            'sealed_grow': (lambda: os.ftruncate(fd, len(FIXTURE) + 1), errno.EPERM),
            'sealed_shrink': (lambda: os.ftruncate(fd, 0), errno.EPERM),
            'outside_absolute': (lambda: open_read(outside), errno.ENOENT),
            'outside_parent_traversal': (lambda: open_read('/../../' + outside.lstrip('/')), errno.ENOENT),
            'proc_unavailable': (lambda: open_read('/proc/self/status'), errno.ENOENT),
            'chroot_denied': (lambda: os.chroot('/'), errno.EPERM),
        }
        for name, (action, expected) in operations.items():
            outcomes[name] = deny(action, expected)
            checks[name] = outcomes[name] == errno.errorcode[expected]
        checks['digest_after'] = hashlib.sha256(os.pread(fd, len(FIXTURE), 0)).hexdigest() == DIGEST
        checks['size_unchanged'] = os.fstat(fd).st_size == len(FIXTURE)
        return {'checks': checks, 'outcomes': outcomes, 'passed': all(checks.values()),
                'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
    finally:
        os.close(fd)


def main():
    if len(sys.argv) == 5 and sys.argv[1] == 'probe':
        result = probe(sys.argv[2], sys.argv[3], json.loads(sys.argv[4]))
    elif len(sys.argv) == 1:
        with tempfile.TemporaryDirectory(prefix='r00-seal-') as directory:
            root = Path(directory) / 'root'
            root.mkdir(mode=0o700)
            outside = Path(directory) / 'external'
            outside.write_bytes(b'external fixture')
            ns = {k: os.readlink('/proc/self/ns/' + k) for k in ('user', 'mnt', 'net', 'pid', 'ipc')}
            args = ['/usr/bin/unshare', '--user', '--map-root-user', '--mount', '--net', '--pid', '--ipc', '--fork', '--kill-child',
                    '/usr/bin/python3', '-I', '-B', str(Path(__file__).resolve()), 'probe', str(root), str(outside), json.dumps(ns)]
            try:
                child = subprocess.run(args, env={'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C'},
                                       close_fds=True, capture_output=True, text=True, timeout=30, check=True)
                result = json.loads(child.stdout)
                result['outside_unchanged'] = outside.read_bytes() == b'external fixture'
                result['passed'] = result['passed'] and result['outside_unchanged']
            except (OSError, subprocess.SubprocessError, ValueError) as exc:
                result = {'passed': False, 'error': str(exc), 'stderr': getattr(exc, 'stderr', None),
                          'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
    else:
        raise SystemExit('fixed laboratory only')
    print(json.dumps(result, sort_keys=True))
    return 0 if result['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
