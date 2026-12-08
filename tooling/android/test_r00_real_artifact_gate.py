import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import r00_real_artifact_gate as gate


class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.fd = os.open(self.root, os.O_RDONLY | os.O_DIRECTORY)
        self.addCleanup(os.close, self.fd)
        self.data = b'fixed verifier test'
        self.pin = (hashlib.sha256(self.data).hexdigest(), len(self.data), 100)
        self.file = self.root / 'file'
        self.file.write_bytes(self.data)

    def test_matching_bytes(self):
        row, data = gate.verify_at(self.fd, 'file', self.pin, True)
        self.assertTrue(row['passed'])
        self.assertEqual(data, self.data)

    def test_wrong_hash(self):
        self.file.write_bytes(b'x' * len(self.data))
        with self.assertRaisesRegex(ValueError, 'SHA-256 mismatch'):
            gate.verify_at(self.fd, 'file', self.pin)

    def test_wrong_size(self):
        self.file.write_bytes(b'x')
        with self.assertRaisesRegex(ValueError, 'incorrect exact size'):
            gate.verify_at(self.fd, 'file', self.pin)

    def test_missing(self):
        with self.assertRaises(FileNotFoundError):
            gate.verify_at(self.fd, 'missing', self.pin)

    def test_symlink(self):
        (self.root / 'link').symlink_to(self.file)
        with self.assertRaises(OSError):
            gate.verify_at(self.fd, 'link', self.pin)

    def test_fifo(self):
        os.mkfifo(self.root / 'fifo')
        with self.assertRaisesRegex(ValueError, 'invalid type or size'):
            gate.verify_at(self.fd, 'fifo', self.pin)

    def test_size_bound(self):
        with self.assertRaisesRegex(ValueError, 'invalid type or size'):
            gate.verify_at(self.fd, 'file', (self.pin[0], None, 1))

    def test_replaced_path(self):
        original_stat = os.stat
        def replace(name, *args, **kwargs):
            other = self.root / 'other'
            other.write_bytes(self.data)
            other.replace(self.file)
            return original_stat(name, *args, **kwargs)
        with patch.object(gate.os, 'stat', side_effect=replace):
            with self.assertRaisesRegex(ValueError, 'file changed'):
                gate.verify_at(self.fd, 'file', self.pin)

    def test_real_pins_reject_fakes(self):
        for name in gate.PINS:
            (self.root / name).write_bytes(b'x' * 43583)
        rows, jars = gate.verify_all(self.root)
        self.assertEqual(len(rows), 4)
        self.assertFalse(any(r['passed'] for r in rows.values()))
        self.assertEqual(jars, {})

    def test_cli_holds_missing_artifacts(self):
        result = subprocess.run([sys.executable, str(Path(gate.__file__)), str(self.root)], capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 1)
        report = json.loads(result.stdout)
        self.assertEqual(report['verifiedCount'], 0)
        self.assertFalse(report['passed'] or report['executionAuthorized'] or report['releaseAuthorization'])


if __name__ == '__main__':
    unittest.main()
