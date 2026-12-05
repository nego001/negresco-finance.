"""Process interruption, divergent signed histories and authority separation."""
import errno
import multiprocessing as mp
import os
import unittest
from unittest.mock import patch

import r00_artifact_checkpoint_recovery as r
import r00_artifact_audit_checkpoint_store as s
import r00_artifact_audit_checkpoint_store_test as fixtures
import r00_artifact_journal as j
import r00_artifact_recovery_policy as e
from r00_artifact_recovery_test_support import permit_args


class CheckpointRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.CheckpointStoreTests('test_persist_and_reopen')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.a = self.f.f
        self.pair = self.a.sign()
        self.preview = s.preview(self.f.root, self.f.pin, self.a.previous, self.a.current,
                                 self.a.records, self.a.contexts, *self.pair, self.a.der,
                                 challenge=self.a.challenge, now=self.a.now)

    def reconcile(self, **changes):
        args = dict(expected_count=self.preview['count'], challenge=self.preview['challenge'],
                    permit_pin=self.preview['permitSha256'])
        args.update(changes)
        return r.reconcile(self.f.root, self.preview['prospectiveStateSha256'], **args)

    def crash(self, operation):
        proc = mp.get_context('fork').Process(target=operation)
        proc.start()
        try:
            proc.join(10)
            self.assertEqual(proc.exitcode, 73)
        finally:
            if proc.is_alive():
                proc.kill()
                proc.join(10)
            proc.close()

    def test_preview_does_not_commit(self):
        self.assertEqual(s.c.signed.sha((self.f.root / s.p.CURRENT).read_bytes()), self.f.pin)
        self.assertFalse(self.preview['localCheckpointPersisted'])
        self.assertEqual(self.f.advance(self.pair)['stateSha256'], self.preview['prospectiveStateSha256'])

    def test_crash_after_replace(self):
        def operation():
            with patch.object(s.p, 'sync_directory', side_effect=lambda *_: os._exit(73)):
                self.f.advance(self.pair)
        self.crash(operation)
        result = self.reconcile()
        self.assertTrue(result['syncCompleted'])
        self.assertFalse(result['challengeReusable'] or result['releaseAuthorization'])
        with self.assertRaises(ValueError):
            self.f.advance(self.pair, pin=result['stateSha256'])

    def test_crash_before_replace_orphan_retained(self):
        def operation():
            with patch.object(s.p.os, 'replace', side_effect=lambda *_: os._exit(73)):
                self.f.advance(self.pair)
        self.crash(operation)
        with self.assertRaises(ValueError):
            self.reconcile()
        self.assertEqual(len(list(self.f.root.glob('.registry-*'))), 1)
        self.assertEqual(s.c.signed.sha((self.f.root / s.p.CURRENT).read_bytes()), self.f.pin)

    def test_uncommitted_preview_rejected(self):
        with self.assertRaises(ValueError):
            self.reconcile()

    def test_wrong_count_challenge_and_permit(self):
        self.f.advance(self.pair)
        for changes in (dict(expected_count=2), dict(challenge='0'*64), dict(permit_pin='0'*64)):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.reconcile(**changes)

    def test_sync_failure_no_success(self):
        self.f.advance(self.pair)
        with patch.object(s.p, 'sync_directory', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.reconcile()
        self.assertTrue(self.reconcile()['syncCompleted'])

    def test_missing_state_not_recreated(self):
        self.f.advance(self.pair)
        (self.f.root / s.p.CURRENT).unlink()
        with self.assertRaises(ValueError):
            self.reconcile()
        self.assertFalse((self.f.root / s.p.CURRENT).exists())

    def test_recovery_authority_collision(self):
        a = self.a
        base = a.f.f
        root = base.state.parent / (base.state.name + '-test-authority')
        a.key = root / 'key.pem'
        a.der = (root / 'key.der').read_bytes()
        a.pin = s.c.signed.sha(a.der)
        pair = a.sign()
        s.c.signed.verify_signature(a.der, pair[1], s.c.DOMAIN + pair[0])
        with self.assertRaisesRegex(ValueError, 'authority or observation mismatch'):
            a.verify(pair)

    def test_custody_authority_collision(self):
        a = self.a
        a.key = a.f.f.f.private
        a.der = a.f.f.f.public.read_bytes()
        a.pin = s.c.signed.sha(a.der)
        pair = a.sign()
        s.c.signed.verify_signature(a.der, pair[1], s.c.DOMAIN + pair[0])
        with self.assertRaisesRegex(ValueError, 'checkpoint key is a custody key'):
            a.verify(pair)

    def test_divergent_signed_fork(self):
        a = self.a
        base = a.f.f
        # Construct a second genuine recovery event in the same instance.
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                base.authenticate()
        args = permit_args(base.state, base.pin, 1, expected_consumed=True, now=base.now)
        recovered = j.reconcile(base.state, base.pin, 1, **args)
        record = next(x for x in (base.state / e.AUDIT).iterdir()
                      if j.signed.sha(x.read_bytes()) == recovered['recoveryAuditSha256'])
        tx = record.stem
        records = {tx: record.read_bytes()}
        contexts = {tx: dict(policy=a.f.policy, registry=a.f.registry,
                            args=dict(a.f.args, transaction_id=tx, audit_pin=recovered['recoveryAuditSha256'],
                                      challenge=args['challenge'], expected_consumed=True))}
        first = a.current
        a.records, a.contexts = records, contexts
        a.current = s.c.chain.build(a.state, [tx], records)
        a.challenge = 'f'*64
        second = a.sign()
        self.assertNotEqual(first, a.current)
        self.assertTrue(a.verify(second)['checkpointSignatureVerified'])
        # Commit first signed branch using original immutable fixture values.
        first_records = {a.tx: a.f.audit}
        first_contexts = {a.tx: dict(policy=a.f.policy, registry=a.f.registry, args=dict(a.f.args))}
        winner = s.advance(self.f.root, self.f.pin, a.previous, first, first_records, first_contexts,
                           *self.pair, a.der, challenge='e'*64, now=a.now)
        for pin in (self.f.pin, winner['stateSha256']):
            with self.assertRaises(ValueError):
                self.f.advance(second, pin=pin)
        with s.p.locked(self.f.root) as root:
            self.assertEqual(s.read(root, winner['stateSha256'])['consumed'], ['e'*64])


if __name__ == '__main__':
    unittest.main()
