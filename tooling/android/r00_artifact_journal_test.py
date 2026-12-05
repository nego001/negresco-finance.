"""Synthetic journal interruption tests; no live service."""
import errno
import os
import unittest
from unittest.mock import patch

import r00_artifact_journal as j
from r00_artifact_recovery_test_support import authorized_reconcile
import r00_artifact_persistent_registry as p
import r00_artifact_persistent_registry_test as fixtures


class JournalTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests("test_persisted_receipt_bound_to_generation")
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.path = self.f.state / p.JOURNAL
        self.challenge = self.f.f.challenge
        self.marker = self.f.state / p.LEDGER / (self.challenge + ".json")

    def rotate(self):
        path, pin = self.f.successor()
        return j.rotate(self.f.state, self.f.pin, 1, path, pin, now=self.f.now)

    def recover(self, pin=None, generation=1, consumed=None):
        return authorized_reconcile(self.f.state, pin or self.f.pin, generation, expected_consumed=consumed, now=self.f.now)

    def receipt(self):
        return dict(challenge=self.challenge, registrySha256=self.f.pin, registryGeneration=1,
                    releaseAuthorization=False, decision="HOLD")

    def commit(self):
        with p.locked(self.f.state) as root:
            j.commit_receipt(root, self.challenge, self.receipt())

    def test_rotation_success_clears_intent(self):
        self.assertEqual(self.rotate()["generation"], 2)
        self.assertFalse(self.path.exists())

    def test_pending_rotation_fences_legacy_operations(self):
        with patch.object(p, "persist", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.rotate()
        with self.assertRaises(ValueError):
            self.f.authenticate()
        with self.assertRaises(ValueError):
            self.rotate()
        self.assertEqual(self.recover()["outcome"], "PREVIOUS_VISIBLE")
        self.assertFalse(self.path.exists())

    def test_successor_reconciliation(self):
        with patch.object(j, "finish", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.rotate()
        _, pin = self.f.successor()
        with self.assertRaises(ValueError):
            self.recover()
        self.assertEqual(self.recover(pin, 2)["outcome"], "SUCCESSOR_VISIBLE")
        self.assertFalse(self.path.exists())

    def test_invalid_journal_fences_and_stays(self):
        self.path.write_bytes(b"{")
        self.path.chmod(0o600)
        with self.assertRaises(ValueError):
            self.f.authenticate()
        with self.assertRaises(ValueError):
            self.recover()
        self.assertTrue(self.path.exists())

    def test_receipt_success_clears_intent(self):
        self.commit()
        self.assertEqual(self.marker.read_bytes(), j.encode(self.receipt()))
        self.assertFalse(self.path.exists())

    def test_receipt_recovery_requires_external_confirmation(self):
        with patch.object(j, "finish", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.commit()
        with self.assertRaises(ValueError):
            self.recover()
        self.assertEqual(self.recover(consumed=True)["outcome"], "RECEIPT_VISIBLE")
        with self.assertRaises(FileExistsError):
            self.f.authenticate()

    def test_missing_receipt_never_recreated(self):
        with patch.object(j.signed, "consume_challenge", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.commit()
        with self.assertRaises(OSError):
            self.recover(consumed=True)
        self.assertFalse(self.marker.exists())
        self.assertTrue(self.path.exists())

    def test_changed_receipt_never_clears_intent(self):
        with patch.object(j, "finish", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.commit()
        self.marker.write_bytes(b"partial")
        with self.assertRaises(ValueError):
            self.recover(consumed=True)
        self.assertTrue(self.path.exists())

    def test_orphan_blocks_recovery(self):
        with patch.object(p, "persist", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.rotate()
        (self.f.state / ".registry-orphan").write_bytes(b"partial")
        with self.assertRaises(ValueError):
            self.recover()
        self.assertTrue(self.path.exists())

    def test_symlink_intent_blocks_recovery(self):
        self.path.symlink_to(self.f.path)
        with self.assertRaises(ValueError):
            self.f.authenticate()
        with self.assertRaises(ValueError):
            self.recover()
        self.assertTrue(self.path.is_symlink())


if __name__ == "__main__":
    unittest.main()
