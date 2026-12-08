"""Linux lab: signed exact manifest, sealed transfer and read-only staging. No execution."""
import array
import errno
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest

# Isolated Python mode omits the trusted script directory from sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import r00_privilege_manifest as previous

ENV = previous.ENV
OPENSSL = '/usr/bin/openssl'
SCRIPT = str(Path(__file__).resolve())


def command(args):
    return subprocess.run(args, env=ENV, capture_output=True, check=True, timeout=5)


def canonical():
    return (json.dumps({'schema': 1, 'scope': 'laboratory-only', 'artifacts': {
        name: {'size': size, 'sha256': digest} for name, (size, digest) in previous.MANIFEST.items()
    }}, sort_keys=True, separators=(',', ':')) + '\n').encode('ascii')


def verify_manifest(raw, signature, public_key, trusted_key_hash):
    # Trust anchor must come from an independently trusted caller, not the manifest.
    if not 0 < len(raw) <= 16384 or len(signature) != 64 or not 0 < len(public_key) <= 1024:
        raise ValueError('manifest input bounds')
    if hashlib.sha256(public_key).hexdigest() != trusted_key_hash:
        raise ValueError('untrusted key')
    if raw != canonical():
        raise ValueError('unexpected manifest bytes')
    with tempfile.TemporaryDirectory(prefix='r00-signature-') as d:
        root = Path(d)
        for name, data in [('manifest', raw), ('signature', signature), ('key', public_key)]:
            (root / name).write_bytes(data)
        try:
            command([OPENSSL, 'pkeyutl', '-verify', '-pubin', '-rawin', '-inkey', str(root/'key'),
                     '-in', str(root/'manifest'), '-sigfile', str(root/'signature')])
        except subprocess.CalledProcessError as exc:
            raise ValueError('signature rejected') from exc
    return True


def generate_test_key(root):
    # Disposable laboratory key only. Never persist or publish its private bytes.
    key = root / 'private.pem'
    command([OPENSSL, 'genpkey', '-algorithm', 'ED25519', '-out', str(key)])
    public = command([OPENSSL, 'pkey', '-in', str(key), '-pubout']).stdout
    return key, public


def sign_test(key, raw, root):
    message = root / 'message'
    message.write_bytes(raw)
    return command([OPENSSL, 'pkeyutl', '-sign', '-rawin', '-inkey', str(key), '-in', str(message)]).stdout


def worker(sockfd, name, path):
    result = previous.worker(sockfd, name)
    expected_size, expected = previous.pin(name)
    target = Path(path)
    raw = target.read_bytes()
    if len(raw) != expected_size or hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('staged artifact mismatch')
    flags = os.statvfs(target).f_flag
    if not all(flags & flag for flag in (os.ST_RDONLY, os.ST_NOSUID, os.ST_NODEV, os.ST_NOEXEC)):
        raise ValueError('mount flags missing')
    try:
        target.write_bytes(b'changed')
    except OSError as exc:
        if exc.errno != errno.EROFS:
            raise
    else:
        raise ValueError('write succeeded')
    result.update(stagedDigest=expected, writeErrno='EROFS', readOnly=True)
    return result


def bounded_wait(child, seconds):
    try:
        return child.communicate(timeout=seconds)
    except subprocess.TimeoutExpired:
        child.kill()
        child.communicate(timeout=5)
        raise


NAMESPACE_MAPS = {
    'disposable-vm': ('0', '0', '65535'),
    'owner-rootless': ('0', '1000', '1', '65534', '100000', '1'),
}


def require_namespace(profile):
    if profile not in NAMESPACE_MAPS:
        raise ValueError('unknown namespace profile')
    expected = NAMESPACE_MAPS[profile]
    if os.geteuid() != 0 or any(tuple(Path('/proc/self/' + k).read_text().split()) != expected
                                 for k in ('uid_map', 'gid_map')):
        raise ValueError('expected laboratory user namespace mapping')
    if any(field.startswith(('shared:', 'master:'))
           for line in Path('/proc/self/mountinfo').read_text().splitlines()
           for field in line.split(' - ', 1)[0].split()[6:]):
        raise ValueError('mount propagation not private')


def verify_stage_mount(directory):
    rows = [line.split(' - ', 1) for line in Path('/proc/self/mountinfo').read_text().splitlines()]
    matches = [(a.split(), b.split()) for a, b in rows if a.split()[4] == directory]
    if len(matches) != 1:
        raise ValueError('expected exactly one staging mount')
    left, right = matches[0]
    if right[0] != 'tmpfs' or not {'ro', 'nosuid', 'nodev', 'noexec'} <= set(left[5].split(',')) or 'ro' not in right[2].split(','):
        raise ValueError('staging superblock or mount flags')
    if (os.stat(directory).st_uid, os.stat(directory).st_gid) != (0, 0):
        raise ValueError('staging owner')


def pipeline(raw, signature, public, anchor, *, name='lab-fixture', data=previous.FIXTURE,
             namespace_profile='disposable-vm'):
    # Fixed receiver laboratory only. Run inside a disposable private mount namespace.
    verify_manifest(raw, signature, public, anchor)
    size, expected = previous.pin(name)
    if type(data) is not bytes or len(data) != size or hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('source bytes do not match embedded pin')
    if namespace_profile not in NAMESPACE_MAPS:
        raise ValueError('unknown namespace profile')
    if name != 'lab-fixture' or namespace_profile == 'owner-rootless':
        require_namespace(namespace_profile)
    fd = previous.sealed(data)
    try:
        with tempfile.TemporaryDirectory(prefix='r00-stage-') as d:
            # Parent directory is a private tmpfs mount; read access is needed by UID 65534.
            if namespace_profile == 'owner-rootless':
                command(['/usr/bin/mount', '--options-mode', 'ignore', '--options-source', 'disable',
                         '-t', 'tmpfs', '-o', 'size=1m,mode=0755,uid=0,gid=0,nosuid,nodev,noexec', 'tmpfs', d])
            else:
                command(['/usr/bin/mount', '-t', 'tmpfs', '-o', 'size=1m,mode=0755,nosuid,nodev,noexec', 'tmpfs', d])
            try:
                target = Path(d) / 'fixture'
                data = os.pread(fd, size, 0)
                if len(data) != size or hashlib.sha256(data).hexdigest() != expected:
                    raise ValueError('sealed source mismatch')
                with target.open('xb') as out:
                    out.write(data)
                target.chmod(0o444)
                if namespace_profile == 'owner-rootless':
                    command(['/usr/bin/mount', '--options-mode', 'ignore', '--options-source', 'disable',
                             '-t', 'tmpfs', '-o', 'remount,ro,nosuid,nodev,noexec', 'tmpfs', d])
                    verify_stage_mount(d)
                else:
                    command(['/usr/bin/mount', '-o', 'remount,ro,nosuid,nodev,noexec', d])
                a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
                with a, b:
                    a.settimeout(1)
                    args = ['/usr/bin/setpriv', '--reuid=65534', '--regid=65534', '--clear-groups',
                            '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs',
                            '/usr/bin/python3', '-I', '-B', SCRIPT, 'worker', str(b.fileno()), name, str(target)]
                    with subprocess.Popen(args, env=ENV, close_fds=True, pass_fds=(b.fileno(),),
                                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
                        b.close()
                        try:
                            if a.sendmsg([b'R00K'], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [fd]))]) != 4:
                                raise ValueError('short send')
                            out, err = bounded_wait(child, 4)
                        except BaseException:
                            if child.poll() is None:
                                child.kill()
                                child.communicate(timeout=5)
                            raise
                        if child.returncode:
                            raise RuntimeError(err.decode(errors='replace'))
                        report = json.loads(out)
                if hashlib.sha256(target.read_bytes()).hexdigest() != expected:
                    raise ValueError('post-worker digest mismatch')
                return report
            finally:
                command(['/usr/bin/umount', d])
    finally:
        os.close(fd)


class Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(prefix='r00-key-')
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.root = Path(cls.tmp.name)
        cls.key, cls.public = generate_test_key(cls.root)
        cls.anchor = hashlib.sha256(cls.public).hexdigest()
        cls.raw = canonical()
        cls.sig = sign_test(cls.key, cls.raw, cls.root)

    def test_valid_signature(self):
        self.assertTrue(verify_manifest(self.raw, self.sig, self.public, self.anchor))

    def test_signature_modified(self):
        altered = bytes([self.sig[0] ^ 1]) + self.sig[1:]
        with self.assertRaisesRegex(ValueError, 'signature rejected'):
            verify_manifest(self.raw, altered, self.public, self.anchor)

    def test_manifest_modified(self):
        with self.assertRaisesRegex(ValueError, 'unexpected manifest'):
            verify_manifest(self.raw + b' ', self.sig, self.public, self.anchor)

    def test_wrong_key_anchor(self):
        with self.assertRaisesRegex(ValueError, 'untrusted key'):
            verify_manifest(self.raw, self.sig, self.public, '0'*64)

    def test_signature_length(self):
        with self.assertRaisesRegex(ValueError, 'input bounds'):
            verify_manifest(self.raw, self.sig[:-1], self.public, self.anchor)

    def test_valid_signature_unexpected_manifest(self):
        altered = self.raw.replace(b'laboratory-only', b'production-only')
        sig = sign_test(self.key, altered, self.root)
        with self.assertRaisesRegex(ValueError, 'unexpected manifest'):
            verify_manifest(altered, sig, self.public, self.anchor)

    def test_substitute_key_and_signature(self):
        with tempfile.TemporaryDirectory() as d:
            key, public = generate_test_key(Path(d))
            sig = sign_test(key, self.raw, Path(d))
            with self.assertRaisesRegex(ValueError, 'untrusted key'):
                verify_manifest(self.raw, sig, public, self.anchor)

    def test_forced_timeout_reaped(self):
        with subprocess.Popen(['/usr/bin/python3', '-I', '-c', 'import time; time.sleep(30)'],
                              env=ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
            with self.assertRaises(subprocess.TimeoutExpired):
                bounded_wait(child, 0.1)
            self.assertEqual(child.returncode, -9)

    def test_integrated_fixed_pipeline(self):
        before = previous.open_fds()
        result = pipeline(self.raw, self.sig, self.public, self.anchor)
        self.assertEqual(result['uid'], 65534)
        self.assertTrue(result['verified'] and result['descriptorAudit'] and result['readOnly'])
        self.assertEqual(result['writeErrno'], 'EROFS')
        self.assertFalse(result['executionAuthorized'] or result['releaseAuthorization'])
        self.assertEqual(before, previous.open_fds())


if __name__ == '__main__':
    if len(sys.argv) == 5 and sys.argv[1] == 'worker':
        print(json.dumps(worker(int(sys.argv[2]), sys.argv[3], sys.argv[4])))
    else:
        unittest.main()
