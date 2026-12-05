"""Persistent and witness public entry points must share the journal fence."""
import errno
import unittest
from unittest.mock import patch
import r00_artifact_journal as j
from r00_artifact_recovery_test_support import authorized_reconcile
import r00_artifact_persistent_registry as p
import r00_artifact_registry_witness as w
import r00_artifact_registry_witness_test as fixtures


class MandatoryJournalTests(unittest.TestCase):
    def setUp(self):
        self.w = fixtures.WitnessTests('test_valid_checkpoint')
        self.addCleanup(self.w.doCleanups)
        self.w.setUp()
        self.f = self.w.p
        self.pending = self.f.state / p.JOURNAL
        self.marker = self.f.state / p.LEDGER / (self.f.f.challenge + '.json')

    def test_persistent_rotation_intent_exists_before_replace(self):
        path, pin = self.f.successor()
        real = p.persist
        def inspect(root, raw):
            self.assertTrue((root / p.JOURNAL).exists())
            return real(root, raw)
        with patch.object(p, 'persist', side_effect=inspect):
            self.f.rotate(path, pin)
        self.assertFalse(self.pending.exists())

    def test_persistent_receipt_intent_exists_before_write(self):
        real = j.signed.consume_challenge
        def inspect(*args):
            self.assertTrue(self.pending.exists())
            return real(*args)
        with patch.object(j.signed, 'consume_challenge', side_effect=inspect):
            self.f.authenticate()
        self.assertFalse(self.pending.exists())
        self.assertTrue(self.marker.exists())

    def test_receipt_failure_fences_rotation_and_authentication(self):
        with patch.object(j.signed, 'consume_challenge', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.authenticate()
        self.assertTrue(self.pending.exists())
        self.assertFalse(self.marker.exists())
        path, pin = self.f.successor()
        with self.assertRaises(ValueError):
            self.f.rotate(path, pin)
        with self.assertRaises(ValueError):
            self.f.authenticate()

    def test_witness_rotation_failure_blocks_issuance(self):
        path, pin = self.f.successor()
        with patch.object(p, 'persist', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                w.advance(self.w.state, self.f.pin, 1, path, pin, now=self.f.now)
        self.assertTrue((self.w.state / p.JOURNAL).exists())
        with self.assertRaises(ValueError):
            self.w.issue()
        authorized_reconcile(self.w.state, self.f.pin, 1, now=self.f.now)
        self.assertEqual(self.w.verify(*self.w.issue())['generation'], 1)

    def test_journal_sync_failure_prevents_registry_change(self):
        path, pin = self.f.successor()
        with patch.object(p, 'sync_directory', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)
        self.assertEqual((self.f.state / p.CURRENT).read_bytes(), self.f.raw)
        self.assertTrue(self.pending.exists())

    def test_complete_receipt_recovers_without_reuse(self):
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.authenticate()
        self.assertTrue(self.pending.exists() and self.marker.exists())
        authorized_reconcile(self.f.state, self.f.pin, 1, expected_consumed=True, now=self.f.now)
        with self.assertRaises(FileExistsError):
            self.f.authenticate()
        self.assertFalse(self.pending.exists())


if __name__ == '__main__':
    unittest.main()
