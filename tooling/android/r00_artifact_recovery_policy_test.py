"""Local enrollment and durable pre-clear audit contracts."""
import errno
import json
import unittest
from unittest.mock import patch

import r00_artifact_journal as j
import r00_artifact_recovery_policy as e
import r00_artifact_persistent_registry as p
import r00_artifact_persistent_registry_test as fixtures
from r00_artifact_recovery_test_support import permit_args


class RecoveryPolicyTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests('test_persisted_receipt_bound_to_generation')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.root = self.f.state
        self.path = self.root / p.JOURNAL
        self.audit = self.root / e.AUDIT
        path, pin = self.f.successor()
        with patch.object(p, 'persist', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)
        self.args = permit_args(self.root, self.f.pin, 1, now=self.f.now)

    def reconcile(self, **changes):
        return j.reconcile(self.root, self.f.pin, 1, **dict(self.args, **changes))

    def test_audit_binds_exact_authorization(self):
        journal = self.path.read_bytes()
        result = self.reconcile()
        record, = self.audit.iterdir()
        raw = record.read_bytes()
        doc = json.loads(raw)
        self.assertEqual(result['recoveryAuditSha256'], j.signed.sha(raw))
        self.assertEqual(bytes.fromhex(doc['permitHex']), self.args['permit'])
        self.assertEqual(bytes.fromhex(doc['journalHex']), journal)
        self.assertFalse(doc['journalClearConfirmed'] or doc['releaseAuthorization'])
        self.assertFalse(self.path.exists())

    def test_pin_substitution(self):
        with self.assertRaises(ValueError):
            self.reconcile(trusted_authority_pin='f'*64)
        self.assertTrue(self.path.exists())
        self.assertEqual(list(self.audit.iterdir()), [])

    def test_missing_policy_rejected(self):
        (self.root / e.POLICY).unlink()
        with self.assertRaises(ValueError):
            self.reconcile()
        self.assertTrue(self.path.exists())

    def test_pending_enrollment_rejected(self):
        with self.assertRaises(ValueError):
            e.provision(self.root, self.f.pin, 1, 'a'*64, 'b'*64, now=self.f.now)
        self.assertTrue(self.path.exists())

    def test_audit_failure_preserves_pending(self):
        with patch.object(e, 'write_new', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.reconcile()
        self.assertTrue(self.path.exists())

    def test_audit_before_clear_failure_requires_review(self):
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.reconcile()
        self.assertTrue(self.path.exists())
        self.assertEqual(len(list(self.audit.iterdir())), 1)
        with self.assertRaises(FileExistsError):
            self.reconcile()
        self.assertTrue(self.path.exists())

    def test_unsafe_policy_rejected(self):
        (self.root / e.POLICY).chmod(0o644)
        with self.assertRaises(ValueError):
            self.reconcile()
        self.assertTrue(self.path.exists())

    def test_audit_symlink_rejected(self):
        self.audit.rmdir()
        self.audit.symlink_to(self.f.f.root)
        with self.assertRaises(ValueError):
            self.reconcile()
        self.assertTrue(self.path.exists())


if __name__ == '__main__':
    unittest.main()
