"""Offline official Gradle artifact intake. Never runs or extracts Gradle."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
from types import MappingProxyType

JAR = '2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046'
PINS = MappingProxyType({
    'gradle-8.10.2-bin.zip': ('31c55713e40233a8303827ceb42ca48a47267a0ad4bab9177123121e71524c26', None, 512 * 1024**2),
    'gradle-8.11.1-bin.zip': ('f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6', None, 512 * 1024**2),
    'gradle-wrapper-8.10.2.jar': (JAR, 43583, 43583),
    'gradle-wrapper-8.11.1.jar': (JAR, 43583, 43583),
})


def identity(s):
    return (s.st_dev, s.st_ino, s.st_mode, s.st_uid, s.st_nlink,
            s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def verify_at(directory, name, pin, collect=False):
    if not name or name in ('.', '..') or '/' in name:
        raise ValueError('invalid basename')
    expected, exact_size, limit = pin
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                 dir_fd=directory)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or not 0 < before.st_size <= limit:
            raise ValueError('invalid type or size')
        if exact_size is not None and before.st_size != exact_size:
            raise ValueError('incorrect exact size')
        h, total, data = hashlib.sha256(), 0, bytearray()
        while chunk := stream.read(1024**2):
            total += len(chunk)
            if total > limit:
                raise ValueError('size limit')
            h.update(chunk)
            if collect:
                data.extend(chunk)
        after = os.fstat(stream.fileno())
        current = os.stat(name, dir_fd=directory, follow_symlinks=False)
        if identity(before) != identity(after) or identity(after) != identity(current) or total != before.st_size:
            raise ValueError('file changed during verification')
        actual = h.hexdigest()
        if actual != expected:
            raise ValueError('SHA-256 mismatch: ' + actual)
        return {'passed': True, 'bytes': total, 'sha256': actual}, bytes(data)


def verify_all(root):
    results, jars = {}, {}
    directory = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        for name, pin in PINS.items():
            try:
                result, data = verify_at(directory, name, pin, name.endswith('.jar'))
                results[name] = result
                if name.endswith('.jar'):
                    jars[name] = data
            except (OSError, ValueError) as exc:
                results[name] = {'passed': False, 'reason': str(exc)}
    finally:
        os.close(directory)
    return results, jars


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--integrated', action='store_true',
                        help='run fixed receiver laboratory for verified JARs only; private namespace required')
    parser.add_argument('--owner-rootless', action='store_true',
                        help='explicit owner-host laboratory profile; requires integrated mode')
    args = parser.parse_args()
    if args.owner_rootless and not args.integrated:
        parser.error('--owner-rootless requires --integrated')
    report = {'executionAuthorized': False, 'releaseAuthorization': False, 'decision': 'HOLD'}
    try:
        results, jars = verify_all(args.directory)
        report['byteChecks'] = results
        report['verifiedCount'] = sum(row['passed'] for row in results.values())
        report['integratedJarChecks'] = {}
        if args.integrated:
            if args.owner_rootless and report['verifiedCount'] != len(PINS):
                raise ValueError('owner integration requires all four verified artifacts')
            # Only the exact already verified bytes are passed to the prior fixed probe.
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            import r00_authenticated_pipeline as pipeline
            import tempfile
            if args.owner_rootless:
                pipeline.require_namespace('owner-rootless')
            with tempfile.TemporaryDirectory(prefix='r00-m-key-') as keydir:
                root = Path(keydir)
                key, public = pipeline.generate_test_key(root)
                raw = pipeline.canonical()
                sig = pipeline.sign_test(key, raw, root)
                anchor = hashlib.sha256(public).hexdigest()
                for version in ('8.10.2', '8.11.1'):
                    name = 'gradle-wrapper-' + version
                    filename = name + '.jar'
                    if filename not in jars:
                        report['integratedJarChecks'][name] = {'passed': False, 'reason': 'byte check failed'}
                        continue
                    try:
                        row = pipeline.pipeline(raw, sig, public, anchor, name=name, data=jars[filename],
                                                namespace_profile='owner-rootless' if args.owner_rootless else 'disposable-vm')
                        if not (row['verified'] and row['readOnly'] and row['descriptorAudit'] and
                                row['writeErrno'] == 'EROFS' and row['uid'] == 65534 and
                                not row['executionAuthorized'] and not row['releaseAuthorization']):
                            raise ValueError('unexpected receiver report')
                        report['integratedJarChecks'][name] = {'passed': True, 'receiver': row}
                    except (OSError, ValueError, RuntimeError, KeyError) as exc:
                        report['integratedJarChecks'][name] = {'passed': False, 'reason': str(exc)}
        report['passed'] = report['verifiedCount'] == len(PINS) and (not args.integrated or
                            (len(report['integratedJarChecks']) == 2 and all(r['passed'] for r in report['integratedJarChecks'].values())))
    except Exception as exc:
        report['passed'] = False
        report['error'] = str(exc)
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
