"""Fixed Linux privilege-separation lab. Never executes a runtime artifact."""
import array
import fcntl
import hashlib
import json
import os
import socket
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import MappingProxyType

FIXTURE = b'R00.34K fixed laboratory artifact\n'
MANIFEST = MappingProxyType({'lab-fixture': (len(FIXTURE), hashlib.sha256(FIXTURE).hexdigest()),
                             'gradle-wrapper-8.10.2': (43583, '2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046'),
                             'gradle-wrapper-8.11.1': (43583, '2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046')})
SEALS = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
ENV = {'PATH': '/usr/bin:/bin', 'LANG': 'C', 'LC_ALL': 'C'}
SCRIPT = str(Path(__file__).resolve())
UID = GID = 65534


def identity():
    fields = dict(line.split(':', 1) for line in Path('/proc/self/status').read_text().splitlines() if ':' in line)
    return (os.getresuid() == (UID,)*3 and os.getresgid() == (GID,)*3 and not os.getgroups()
            and fields['NoNewPrivs'].strip() == '1'
            and all(int(fields[k].strip(), 16) == 0 for k in ('CapInh', 'CapPrm', 'CapEff', 'CapBnd', 'CapAmb')))


def open_fds():
    result = set()
    for name in os.listdir('/proc/self/fd'):
        fd = int(name)
        try:
            os.fstat(fd)
        except OSError:
            continue
        result.add(fd)
    return result


def pin(name):
    if name not in MANIFEST:
        raise ValueError('unknown artifact')
    return MANIFEST[name]


def sealed(data, apply=True):
    fd = os.memfd_create('r00k', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    try:
        if os.write(fd, data) != len(data):
            raise ValueError('short write')
        if apply:
            fcntl.fcntl(fd, fcntl.F_ADD_SEALS, SEALS)
        return fd
    except BaseException:
        os.close(fd)
        raise


def worker(sockfd, name):
    if not identity() or dict(os.environ) != ENV:
        raise ValueError('privilege or environment check failed')
    if open_fds() != {0, 1, 2, sockfd}:
        raise ValueError('unexpected inherited descriptors')
    size, expected = pin(name)
    with socket.socket(fileno=sockfd) as sock:
        sock.settimeout(1)
        width = array.array('i').itemsize
        payload, ancillary, flags, _ = sock.recvmsg(4, socket.CMSG_SPACE(4*width), socket.MSG_CMSG_CLOEXEC)
        fds = []
        try:
            for level, kind, raw in ancillary:
                if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS:
                    values = array.array('i')
                    values.frombytes(raw[:len(raw)-len(raw)%width])
                    fds.extend(values)
            if payload != b'R00K' or flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC) or len(fds) != 1:
                raise ValueError('invalid packet')
            fd = fds[0]
            s = os.fstat(fd)
            if not stat.S_ISREG(s.st_mode) or s.st_size != size or os.get_inheritable(fd):
                raise ValueError('invalid descriptor')
            if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & SEALS != SEALS:
                raise ValueError('missing seals')
            if open_fds() != {0, 1, 2, sockfd, fd}:
                raise ValueError('descriptor audit failed')
            data = os.pread(fd, size, 0)
            if len(data) != size or hashlib.sha256(data).hexdigest() != expected:
                raise ValueError('digest mismatch')
        finally:
            for fd in fds:
                os.close(fd)
        if open_fds() != {0, 1, 2, sockfd}:
            raise ValueError('descriptor leak')
    return {'artifact': name, 'verified': True, 'uid': os.geteuid(), 'descriptorAudit': True,
            'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}


def launch(name, data=FIXTURE, *, apply=True, send=True, extra=False, drop=True):
    # Fixed command and private socket; root-only supervisor in this lab.
    if os.geteuid() != 0:
        raise ValueError('root supervisor required for this laboratory')
    a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    fd = sealed(data, apply)
    try:
        command = ['/usr/bin/python3', '-I', '-B', SCRIPT, 'worker', str(b.fileno()), name]
        if drop:
            command = ['/usr/bin/setpriv', '--reuid=65534', '--regid=65534', '--clear-groups',
                       '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs'] + command
        with subprocess.Popen(command, env=ENV, close_fds=True,
                              pass_fds=(b.fileno(), fd) if extra else (b.fileno(),),
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              text=True) as child:
            b.close()
            try:
                if send:
                    try:
                        a.sendmsg([b'R00K'], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [fd]))])
                    except BrokenPipeError:
                        pass
                out, err = child.communicate(timeout=4)
            except BaseException:
                child.kill()
                child.communicate()
                raise
            return child.returncode, json.loads(out), err
    finally:
        a.close()
        b.close()
        os.close(fd)


class Tests(unittest.TestCase):
    def reject(self, reason, *args, **kwargs):
        code, report, _ = launch(*args, **kwargs)
        self.assertEqual(code, 1)
        self.assertIn(reason, report['error'])
        self.assertFalse(report['executionAuthorized'])

    def test_positive(self):
        code, report, _ = launch('lab-fixture')
        self.assertEqual(code, 0)
        self.assertEqual(report['uid'], UID)
        self.assertTrue(report['verified'])
        self.assertTrue(report['descriptorAudit'])
        self.assertFalse(report['releaseAuthorization'])

    def test_unknown(self):
        self.reject('unknown artifact', 'unknown')

    def test_hash(self):
        self.reject('digest mismatch', 'lab-fixture', b'x'*len(FIXTURE))

    def test_size(self):
        self.reject('invalid descriptor', 'lab-fixture', b'x')

    def test_unsealed(self):
        self.reject('missing seals', 'lab-fixture', apply=False)

    def test_extra_fd(self):
        self.reject('unexpected inherited descriptors', 'lab-fixture', extra=True)

    def test_privileged_worker(self):
        self.reject('privilege or environment check failed', 'lab-fixture', drop=False)

    def test_no_message(self):
        self.reject('timed out', 'lab-fixture', send=False)

    def test_real_wrapper_pin_rejects_fixture(self):
        for version in ('8.10.2', '8.11.1'):
            with self.subTest(version=version):
                self.reject('digest mismatch', 'gradle-wrapper-'+version, b'x'*43583)


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == 'worker':
        try:
            report = worker(int(sys.argv[2]), sys.argv[3])
            code = 0
        except (OSError, ValueError) as exc:
            report = {'error': str(exc), 'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
            code = 1
        print(json.dumps(report))
        raise SystemExit(code)
    unittest.main()
