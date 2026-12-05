"""Signed recovery permits and binding regressions."""
import errno
import unittest
from unittest.mock import patch

import r00_artifact_journal as j
import r00_artifact_persistent_registry as p
import r00_artifact_persistent_registry_test as fixtures
from r00_artifact_recovery_test_support import permit_args


class RecoveryAuthorityTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests('test_persisted_receipt_bound_to_generation')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.path = self.f.state / p.JOURNAL
        self.pending()

    def pending(self):
        path, pin = self.f.successor()
        with patch.object(p, 'persist', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)

    def args(self, **changes):
        return permit_args(self.f.state, self.f.pin, 1, now=self.f.now, **changes)

    def reconcile(self, **args):
        return j.reconcile(self.f.state, self.f.pin, 1, **args)

    def rejects(self, args):
        before = self.path.read_bytes()
        with self.assertRaises(ValueError):
            self.reconcile(**args)
        self.assertEqual(self.path.read_bytes(), before)

    def test_signed_permit(self):
        result = self.reconcile(**self.args())
        self.assertTrue(result['recoverySignatureVerified'])
        self.assertFalse(result['releaseAuthorization'])
        self.assertFalse(self.path.exists())

    def test_unsigned_recovery_rejected(self):
        self.rejects(dict(now=self.f.now))

    def test_invalid_signature(self):
        self.rejects(dict(self.args(), signature=b'x'*64))

    def test_wrong_key_pin(self):
        self.rejects(dict(self.args(), trusted_authority_pin='0'*64))

    def test_wrong_state(self):
        self.rejects(dict(self.args(), state_id='0'*64))

    def test_wrong_challenge(self):
        self.rejects(dict(self.args(), challenge='0'*64))

    def test_wrong_checkpoint(self):
        self.rejects(self.args(registrySha256='0'*64))

    def test_wrong_journal(self):
        self.rejects(self.args(journalSha256='0'*64))

    def test_expired(self):
        self.rejects(dict(self.args(), now=self.f.now+60))

    def test_release_claim(self):
        self.rejects(self.args(releaseAuthorization=True))

    def test_repeated_rotation_has_new_intent(self):
        old = self.args()
        self.reconcile(**old)
        self.pending()
        self.rejects(old)

    def test_decision_mismatch(self):
        self.rejects(dict(self.args(), expected_consumed=True))


if __name__ == '__main__':
    unittest.main()
