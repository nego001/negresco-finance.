"""Fixed laboratory for sealed descriptor transfer; no runtime execution."""
import array
import fcntl
import hashlib
import os
import socket
import stat

SEALS = fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_SEAL
LIMIT = 512 * 1024**2


def sealed(data):
    fd = os.memfd_create('r00-artifact', os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING)
    try:
        with os.fdopen(os.dup(fd), 'wb') as out:
            out.write(data)
        fcntl.fcntl(fd, fcntl.F_ADD_SEALS, SEALS)
        return fd
    except BaseException:
        os.close(fd)
        raise


def send(sock, *fds):
    if sock.sendmsg([b'R00J'], [(socket.SOL_SOCKET, socket.SCM_RIGHTS, array.array('i', fds))]) != 4:
        raise ValueError('short message')


def receive(sock, expected, size):
    # Private SOCK_SEQPACKET channel; no externally supplied policy or executable.
    width = array.array('i').itemsize
    payload, ancillary, flags, _ = sock.recvmsg(4, socket.CMSG_SPACE(width * 4), socket.MSG_CMSG_CLOEXEC)
    fds = []
    try:
        for level, kind, raw in ancillary:
            if level == socket.SOL_SOCKET and kind == socket.SCM_RIGHTS:
                a = array.array('i')
                a.frombytes(raw[:len(raw) - len(raw) % width])
                fds.extend(a)
        if payload != b'R00J' or flags & (socket.MSG_TRUNC | socket.MSG_CTRUNC) or len(fds) != 1:
            raise ValueError('invalid descriptor message')
        fd = fds[0]
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or not 0 < size <= LIMIT or s.st_size != size:
            raise ValueError('invalid artifact size or type')
        if fcntl.fcntl(fd, fcntl.F_GET_SEALS) & SEALS != SEALS:
            raise ValueError('missing seals')
        if os.get_inheritable(fd):
            raise ValueError('descriptor inheritable')
        h = hashlib.sha256()
        offset = 0
        while offset < size:
            chunk = os.pread(fd, min(1024**2, size - offset), offset)
            if not chunk:
                raise ValueError('short read')
            h.update(chunk)
            offset += len(chunk)
        if h.hexdigest() != expected:
            raise ValueError('digest mismatch')
        return fds.pop()
    finally:
        for fd in fds:
            os.close(fd)
