"""Run only inside a disposable private mount namespace; fixed fixture only."""
import errno
import hashlib
import os
import socket
import subprocess
import tempfile
from pathlib import Path
from r00_artifact_transfer import sealed, send, receive


def main():
    data = b'fixed R00.34J integration fixture\n'
    digest = hashlib.sha256(data).hexdigest()
    a, b = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    pid = os.fork()
    if pid == 0:
        try:
            b.close()
            fd = sealed(data)
            send(a, fd)
            os.close(fd)
            os._exit(0)
        except BaseException:
            os._exit(1)
    a.close()
    b.settimeout(3)
    try:
        fd = receive(b, digest, len(data))
    finally:
        b.close()
        if os.waitpid(pid, 0)[1] != 0:
            raise RuntimeError('sender failed')
    try:
        with tempfile.TemporaryDirectory(prefix='r00-transfer-') as root:
            subprocess.run(['/usr/bin/mount', '-t', 'tmpfs', '-o', 'size=1m,nosuid,nodev,noexec', 'tmpfs', root], check=True)
            try:
                target = Path(root) / 'fixture'
                with target.open('xb') as out:
                    out.write(os.pread(fd, len(data), 0))
                target.chmod(0o400)
                if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                    raise RuntimeError('materialization mismatch')
                subprocess.run(['/usr/bin/mount', '-o', 'remount,ro,nosuid,nodev,noexec', root], check=True)
                flags = os.statvfs(root).f_flag
                if not all(flags & f for f in (os.ST_RDONLY, os.ST_NOSUID, os.ST_NODEV, os.ST_NOEXEC)):
                    raise RuntimeError('missing mount flags')
                try:
                    target.write_bytes(b'changed')
                except OSError as exc:
                    if exc.errno != errno.EROFS:
                        raise
                else:
                    raise RuntimeError('write unexpectedly succeeded')
                if hashlib.sha256(target.read_bytes()).hexdigest() != digest:
                    raise RuntimeError('post-remount mismatch')
                print('TRANSFER_TMPFS=PASS_FIXED_FIXTURE_ONLY; WRITE=EROFS; SHA256=' + digest)
            finally:
                subprocess.run(['/usr/bin/umount', root], check=True)
    finally:
        os.close(fd)


if __name__ == '__main__':
    main()
