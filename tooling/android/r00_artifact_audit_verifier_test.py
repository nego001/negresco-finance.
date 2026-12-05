"""Read-only historical verification with real synthetic Ed25519 permits."""
import errno
import json
import unittest
from unittest.mock import patch

import r00_artifact_audit_verifier as v
import r00_artifact_journal as j
import r00_artifact_persistent_registry as p
import r00_artifact_persistent_registry_test as fixtures
import r00_artifact_recovery_policy as e
from r00_artifact_recovery_test_support import permit_args


class AuditVerifierTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests('test_persisted_receipt_bound_to_generation')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.root = self.f.state
        path, pin = self.f.successor()
        with patch.object(p, 'persist', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)
        args = permit_args(self.root, self.f.pin, 1, now=self.f.now)
        j.reconcile(self.root, self.f.pin, 1, **args)
        record, = (self.root / e.AUDIT).iterdir()
        self.audit = record.read_bytes()
        self.policy = (self.root / e.POLICY).read_bytes()
        self.registry = self.f.raw
        self.args = dict(audit_pin=j.signed.sha(self.audit), policy_pin=j.signed.sha(self.policy),
                         registry_pin=self.f.pin, generation=1, state_id=args['state_id'],
                         authority_pin=args['trusted_authority_pin'], transaction_id=record.stem,
                         challenge=args['challenge'], expected_consumed=False, observed_at=self.f.now)

    def verify(self, audit=None, policy=None, registry=None, **changes):
        return v.verify(self.audit if audit is None else audit, self.policy if policy is None else policy,
                        self.registry if registry is None else registry, **dict(self.args, **changes))

    def changed_record(self, **changes):
        doc = json.loads(self.audit)
        doc.update(changes)
        raw = e.encode(doc)
        with self.assertRaises(ValueError):
            self.verify(audit=raw, audit_pin=j.signed.sha(raw))

    def test_valid_read_only(self):
        before = {str(x): x.read_bytes() for x in self.root.rglob('*') if x.is_file()}
        result = self.verify()
        self.assertTrue(result['permitSignatureVerified'])
        self.assertFalse(result['journalClearConfirmed'] or result['receiptAuthenticated'] or result['releaseAuthorization'])
        self.assertEqual(before, {str(x): x.read_bytes() for x in self.root.rglob('*') if x.is_file()})

    def test_wrong_external_audit_pin(self):
        with self.assertRaises(ValueError):
            self.verify(audit_pin='0'*64)

    def test_wrong_external_policy_pin(self):
        with self.assertRaises(ValueError):
            self.verify(policy_pin='0'*64)

    def test_wrong_registry_pin(self):
        with self.assertRaises(ValueError):
            self.verify(registry_pin='0'*64)

    def test_wrong_transaction(self):
        with self.assertRaises(ValueError):
            self.verify(transaction_id='0'*64)

    def test_wrong_challenge(self):
        with self.assertRaises(ValueError):
            self.verify(challenge='0'*64)

    def test_wrong_state(self):
        with self.assertRaises(ValueError):
            self.verify(state_id='0'*64)

    def test_wrong_authority(self):
        with self.assertRaises(ValueError):
            self.verify(authority_pin='0'*64)

    def test_expired_at_observation(self):
        with self.assertRaises(ValueError):
            self.verify(observed_at=self.f.now+60)

    def test_signature_tamper_even_with_new_pin(self):
        self.changed_record(signatureHex='00'*64)

    def test_forged_clear_claim(self):
        self.changed_record(journalClearConfirmed=True)

    def test_forged_outcome(self):
        self.changed_record(outcome='SUCCESSOR_VISIBLE')

    def test_journal_tamper_even_with_new_pin(self):
        raw = bytes.fromhex(json.loads(self.audit)['journalHex']) + b' '
        self.changed_record(journalHex=raw.hex(), journalSha256=j.signed.sha(raw))

    def test_duplicate_json(self):
        raw = self.audit.replace(b'{', b'{"version":1,', 1)
        with self.assertRaises(ValueError):
            self.verify(audit=raw, audit_pin=j.signed.sha(raw))

    def test_receipt_valid(self):
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.f.authenticate()
        args = permit_args(self.root, self.f.pin, 1, expected_consumed=True, now=self.f.now)
        result = j.reconcile(self.root, self.f.pin, 1, **args)
        record = next(x for x in (self.root / e.AUDIT).iterdir() if j.signed.sha(x.read_bytes()) == result['recoveryAuditSha256'])
        verified = self.verify(audit=record.read_bytes(), audit_pin=result['recoveryAuditSha256'],
                               transaction_id=record.stem, challenge=args['challenge'], expected_consumed=True)
        self.assertEqual(verified['outcome'], 'RECEIPT_VISIBLE')
        self.assertFalse(verified['receiptAuthenticated'])


if __name__ == '__main__':
    unittest.main()
