import array
import errno
import fcntl
import hashlib
import os
import socket
import tempfile
import unittest
from r00_artifact_transfer import sealed, send, receive, SEALS

DATA = b'fixed R00.34J fixture\n'
DIGEST = hashlib.sha256(DATA).hexdigest()


class TransferTests(unittest.TestCase):
    def setUp(self):
        self.a, self.b = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
        self.addCleanup(self.a.close)
        self.addCleanup(self.b.close)
        self.b.settimeout(2)

    def make(self, data=DATA):
        fd = sealed(data)
        self.addCleanup(os.close, fd)
        return fd

    def check_reject(self, *fds, digest=DIGEST, size=len(DATA)):
        send(self.a, *fds)
        before = len(os.listdir('/proc/self/fd'))
        with self.assertRaises((ValueError, OSError)):
            receive(self.b, digest, size)
        self.assertEqual(before, len(os.listdir('/proc/self/fd')))

    def test_cross_process(self):
        pid = os.fork()
        if pid == 0:
            try:
                self.b.close()
                fd = sealed(DATA)
                send(self.a, fd)
                os.close(fd)
                os._exit(0)
            except BaseException:
                os._exit(1)
        self.a.close()
        try:
            fd = receive(self.b, DIGEST, len(DATA))
            try:
                self.assertEqual(os.pread(fd, len(DATA), 0), DATA)
                self.assertEqual(fcntl.fcntl(fd, fcntl.F_GET_SEALS) & SEALS, SEALS)
                self.assertFalse(os.get_inheritable(fd))
                with self.assertRaises(OSError) as cm:
                    os.pwrite(fd, b'X', 0)
                self.assertEqual(cm.exception.errno, errno.EPERM)
            finally:
                os.close(fd)
        finally:
            self.assertEqual(os.waitpid(pid, 0)[1], 0)

    def test_wrong_digest(self):
        self.check_reject(self.make(b'X' * len(DATA)))

    def test_wrong_size(self):
        self.check_reject(self.make(), size=len(DATA)+1)

    def test_unsealed(self):
        fd = os.memfd_create('unsealed', os.MFD_ALLOW_SEALING)
        self.addCleanup(os.close, fd)
        os.write(fd, DATA)
        self.check_reject(fd)

    def test_partial_seals(self):
        fd = os.memfd_create('partial', os.MFD_ALLOW_SEALING)
        self.addCleanup(os.close, fd)
        os.write(fd, DATA)
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, fcntl.F_SEAL_WRITE)
        self.check_reject(fd)

    def test_regular_file(self):
        with tempfile.TemporaryFile() as f:
            f.write(DATA)
            f.flush()
            self.check_reject(f.fileno())

    def test_multiple_descriptors(self):
        self.check_reject(self.make(), self.make())

    def test_truncated_ancillary(self):
        fd = self.make()
        self.check_reject(*([fd] * 12))

    def test_missing_descriptor(self):
        self.a.send(b'R00J')
        with self.assertRaises(ValueError):
            receive(self.b, DIGEST, len(DATA))

    def test_wrong_payload(self):
        fd = self.make()
        self.a.sendmsg([b'BAD!'], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [fd]))])
        before = len(os.listdir('/proc/self/fd'))
        with self.assertRaises(ValueError):
            receive(self.b, DIGEST, len(DATA))
        self.assertEqual(before, len(os.listdir('/proc/self/fd')))

    def test_truncated_payload(self):
        fd = self.make()
        self.a.sendmsg([b'R00Jextra'], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', [fd]))])
        with self.assertRaises(ValueError):
            receive(self.b, DIGEST, len(DATA))


if __name__ == '__main__':
    unittest.main()
