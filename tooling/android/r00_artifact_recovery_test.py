"""Actual process interruption and conservative local recovery tests."""
import errno
import multiprocessing as mp
import os
import unittest
from unittest.mock import patch

import r00_artifact_persistent_registry_test as fixtures
import r00_artifact_recovery as r
import r00_artifact_persistent_registry as p
import r00_artifact_signed_custody as s
import r00_artifact_journal as j
from r00_artifact_recovery_test_support import authorized_reconcile


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests("test_persisted_receipt_bound_to_generation")
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.marker = self.f.state / p.LEDGER / (self.f.f.challenge + ".json")
        self.ctx = mp.get_context("fork")

    def recover(self, pin=None, generation=1, consumed=False):
        return r.reconcile(self.f.state, self.f.pin if pin is None else pin, generation,
                           self.f.f.challenge, expected_consumed=consumed, now=self.f.now)

    def crash(self, operation):
        process = self.ctx.Process(target=operation)
        process.start()
        try:
            process.join(10)
            self.assertEqual(process.exitcode, 73)
        finally:
            if process.is_alive():
                process.kill()
                process.join(10)
            process.close()

    def test_visible_current_checkpoint(self):
        result = self.recover()
        self.assertTrue(result["syncCompleted"])
        self.assertEqual(result["markerStatus"], "ABSENT_NOT_PROOF_UNUSED")
        self.assertFalse(result["challengeReusable"] or result["releaseAuthorization"])

    def test_complete_receipt_not_authenticated(self):
        self.f.authenticate()
        original = self.marker.read_bytes()
        result = self.recover(consumed=True)
        self.assertEqual(result["markerStatus"], "CONSUMED_RECEIPT_UNAUTHENTICATED")
        self.assertFalse(result["receiptAuthenticated"])
        self.assertEqual(self.marker.read_bytes(), original)
        with self.assertRaises(FileExistsError):
            self.f.authenticate()

    def test_crash_after_registry_replace(self):
        path, pin = self.f.successor()
        def operation():
            real_sync = p.sync_directory
            def crash_after_replace(root):
                if s.sha((root / p.CURRENT).read_bytes()) == pin:
                    os._exit(73)
                return real_sync(root)
            with patch.object(p, "sync_directory", side_effect=crash_after_replace):
                self.f.rotate(path, pin)
        self.crash(operation)
        with self.assertRaises(ValueError):
            self.recover()
        self.assertEqual(authorized_reconcile(self.f.state, pin, 2, now=self.f.now)["registryGeneration"], 2)
        with self.assertRaises(ValueError):
            self.f.authenticate(pin, 2)

    def test_crash_before_registry_replace_leaves_orphan(self):
        path, pin = self.f.successor()
        def operation():
            with patch.object(p.os, "replace", side_effect=lambda *_: os._exit(73)):
                self.f.rotate(path, pin)
        self.crash(operation)
        self.assertEqual((self.f.state / p.CURRENT).read_bytes(), self.f.raw)
        self.assertEqual(len(list(self.f.state.glob(".registry-*"))), 1)
        with self.assertRaises(ValueError):
            self.recover()

    def test_empty_consumed_marker_survives_process_exit(self):
        def operation():
            fd = os.open(self.marker, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            os.close(fd)
            os._exit(73)
        self.crash(operation)
        self.assertEqual(self.recover(consumed=True)["markerStatus"], "CONSUMED_INCOMPLETE")
        with self.assertRaises(FileExistsError):
            self.f.authenticate()

    def test_truncated_marker_never_released(self):
        self.marker.write_bytes(b'{"challenge":')
        self.marker.chmod(0o600)
        self.assertEqual(self.recover(consumed=True)["markerStatus"], "CONSUMED_INCOMPLETE")
        with self.assertRaises(FileExistsError):
            self.f.authenticate()

    def test_expected_marker_missing(self):
        with self.assertRaises(ValueError):
            self.recover(consumed=True)
        self.assertFalse(self.marker.exists())

    def test_missing_registry_never_recreated(self):
        (self.f.state / p.CURRENT).unlink()
        with self.assertRaises(OSError):
            self.recover()
        self.assertFalse((self.f.state / p.CURRENT).exists())

    def test_sync_error_no_success_receipt(self):
        with patch.object(r.os, "fsync", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.recover()
        self.assertEqual((self.f.state / p.CURRENT).read_bytes(), self.f.raw)

    def test_marker_symlink_rejected(self):
        self.marker.symlink_to(self.f.path)
        with self.assertRaises(ValueError):
            self.recover(consumed=True)


if __name__ == "__main__":
    unittest.main()
