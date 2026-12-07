"""Linux-only offline isolation laboratory; never launches a runtime."""
import hashlib
import os
import stat
import tempfile
import unittest
from pathlib import Path

DIR = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
FILE = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC


def identity(s):
    return (s.st_dev, s.st_ino, s.st_mode, s.st_uid, s.st_nlink,
            s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def open_directory(path):
    path = Path(path)
    if not path.is_absolute() or '..' in path.parts:
        raise ValueError('absolute canonical path required')
    fd = os.open('/', DIR)
    try:
        for part in path.parts[1:]:
            child = os.open(part, DIR, dir_fd=fd)
            os.close(fd)
            fd = child
        return fd
    except BaseException:
        os.close(fd)
        raise


def private(fd):
    s = os.fstat(fd)
    if s.st_uid != os.geteuid() or stat.S_IMODE(s.st_mode) != 0o700:
        raise ValueError('directory must be owned and mode 0700')


def snapshot(fd, name, expected, limit=512 * 1024**2):
    if not name or name in ('.', '..') or '/' in name:
        raise ValueError('invalid basename')
    with os.fdopen(os.open(name, FILE, dir_fd=fd), 'rb') as stream:
        before = os.fstat(stream.fileno())
        if (not stat.S_ISREG(before.st_mode) or before.st_uid != os.geteuid()
                or before.st_nlink != 1 or stat.S_IMODE(before.st_mode) != 0o400
                or not 0 < before.st_size <= limit):
            raise ValueError('unsafe staged file')
        h = hashlib.sha256()
        total = 0
        while chunk := stream.read(1024 * 1024):
            total += len(chunk)
            if total > limit:
                raise ValueError('size limit')
            h.update(chunk)
        after = os.fstat(stream.fileno())
        current = os.stat(name, dir_fd=fd, follow_symlinks=False)
        if identity(before) != identity(after) or identity(after) != identity(current) or total != before.st_size:
            raise ValueError('file changed')
        if h.hexdigest() != expected:
            raise ValueError('digest mismatch')
        return identity(after)


class Lab:
    """New private directories, pinned descriptors, no extraction or execution."""
    def __init__(self, parent):
        self.root = Path(tempfile.mkdtemp(prefix='r00-', dir=parent))
        self.fd = open_directory(self.root)
        self.children = {}
        try:
            private(self.fd)
            for name in ('stage', 'gradle-home', 'home', 'tmp'):
                os.mkdir(name, 0o700, dir_fd=self.fd)
                self.children[name] = os.open(name, DIR, dir_fd=self.fd)
                private(self.children[name])
        except BaseException:
            self.close()
            raise

    def close(self):
        for fd in self.children.values():
            os.close(fd)
        self.children.clear()
        os.close(self.fd)

    def inspect(self, pins, previous=None):
        # Do not reuse inherited HOME, GRADLE_USER_HOME or JVM options.
        private(self.fd)
        check = open_directory(self.root)
        try:
            if not os.path.samestat(os.fstat(check), os.fstat(self.fd)):
                raise ValueError('root replaced')
        finally:
            os.close(check)
        if set(os.listdir(self.fd)) != set(self.children):
            raise ValueError('unexpected root entries')
        for name, fd in self.children.items():
            private(fd)
            if not os.path.samestat(os.fstat(fd), os.stat(name, dir_fd=self.fd, follow_symlinks=False)):
                raise ValueError('directory replaced')
            if name != 'stage' and os.listdir(fd):
                raise ValueError('nonempty isolated directory')
        stage = self.children['stage']
        if not pins or set(os.listdir(stage)) != set(pins):
            raise ValueError('unexpected stage entries')
        current = {name: snapshot(stage, name, digest) for name, digest in pins.items()}
        if previous is not None and current != previous:
            raise ValueError('staged identity changed')
        return current

    def report(self, pins, previous=None):
        state = self.inspect(pins, previous)
        return {'snapshot': state, 'cacheEmptyAtInspection': True,
                'executionAuthorized': False, 'releaseAuthorization': False,
                'decision': 'HOLD'}


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.lab = Lab(self.tmp.name)
        self.addCleanup(self.lab.close)
        self.file = self.lab.root / 'stage' / 'artifact'
        self.file.write_bytes(b'fixture')
        self.file.chmod(0o400)
        self.pins = {'artifact': hashlib.sha256(b'fixture').hexdigest()}
        self.baseline = self.lab.inspect(self.pins)

    def reject(self):
        with self.assertRaises((OSError, ValueError)):
            self.lab.inspect(self.pins, self.baseline)

    def test_clean(self):
        report = self.lab.report(self.pins, self.baseline)
        self.assertFalse(report['executionAuthorized'])
        self.assertFalse(report['releaseAuthorization'])
        self.assertEqual(report['decision'], 'HOLD')

    def test_cache_poison(self):
        (self.lab.root / 'gradle-home' / 'init.gradle').write_text('fixture')
        self.reject()

    def test_home_poison(self):
        (self.lab.root / 'home' / '.gradle').mkdir()
        self.reject()

    def test_stage_extra(self):
        self.file.with_name('extra').touch()
        self.reject()

    def test_same_bytes_replaced(self):
        other = self.file.with_name('other')
        other.write_bytes(b'fixture')
        other.chmod(0o400)
        other.replace(self.file)
        self.reject()

    def test_mutation(self):
        self.file.chmod(0o600)
        self.file.write_bytes(b'changed')
        self.file.chmod(0o400)
        self.reject()

    def test_writable(self):
        self.file.chmod(0o600)
        self.reject()

    def test_hardlink(self):
        os.link(self.file, Path(self.tmp.name) / 'link')
        self.reject()

    def test_symlink(self):
        target = Path(self.tmp.name) / 'target'
        self.file.rename(target)
        self.file.symlink_to(target)
        self.reject()

    def test_cache_replaced(self):
        cache = self.lab.root / 'gradle-home'
        cache.rename(Path(self.tmp.name) / 'old-cache')
        cache.mkdir(mode=0o700)
        self.reject()

    def test_parent_symlink(self):
        link = Path(self.tmp.name) / 'alias'
        link.symlink_to(self.lab.root, target_is_directory=True)
        with self.assertRaises(OSError):
            open_directory(link / 'stage')

    def test_directory_mode(self):
        (self.lab.root / 'stage').chmod(0o755)
        self.reject()

    def test_root_replaced(self):
        self.lab.root.rename(Path(self.tmp.name) / 'old-root')
        self.lab.root.mkdir(mode=0o700)
        self.reject()


if __name__ == '__main__':
    unittest.main()
