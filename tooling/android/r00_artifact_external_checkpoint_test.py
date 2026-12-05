"""Separate authority state, signed observations and concurrent divergent proposals."""
import errno
import multiprocessing as mp
import unittest
from unittest.mock import patch
import r00_artifact_external_checkpoint as x
import r00_artifact_audit_checkpoint_store as s
import r00_artifact_audit_checkpoint_store_test as fixtures
import r00_artifact_journal as j
import r00_artifact_recovery_policy as e
from r00_artifact_recovery_test_support import permit_args


class ExternalCheckpointTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.CheckpointStoreTests('test_persist_and_reopen')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.a = self.f.f
        self.root = self.f.root.parent / 'authority-state'
        self.root.mkdir(mode=0o700)
        self.pin = s.bootstrap(self.root, self.a.state, self.a.pin)
        self.assertEqual(self.pin, self.f.pin)
        self.key = self.root.parent / 'authority.pem'
        pub = self.root.parent / 'authority.der'
        self.a.f.f.f.openssl('genpkey', '-algorithm', 'ED25519', '-out', str(self.key))
        self.a.f.f.f.openssl('pkey', '-in', str(self.key), '-pubout', '-outform', 'DER', '-out', str(pub))
        self.der = pub.read_bytes()
        self.authority_pin = x.c.signed.sha(self.der)
        self.challenge = '9'*64
        self.pair = self.a.sign()

    def sign(self, msg):
        path, sig = self.root.parent / 'authority-msg', self.root.parent / 'authority-sig'
        path.write_bytes(msg)
        self.a.f.f.f.openssl('pkeyutl', '-sign', '-inkey', str(self.key), '-rawin', '-in', str(path), '-out', str(sig))
        return sig.read_bytes()

    def retain(self):
        a = self.a
        return s.advance(self.root, self.pin, a.previous, a.current, a.records, a.contexts,
                         *self.pair, a.der, challenge=a.challenge, now=a.now)

    def observe(self, result, **changes):
        args = dict(authority_state=self.root, state_pin=result['stateSha256'], observation_challenge=self.challenge,
                    public_der=self.der, authority_pin=self.authority_pin, signer=self.sign, now=self.a.now)
        return x.issue(**dict(args, **changes))

    def expected(self, result):
        return dict(authority_pin=self.authority_pin, state_id=self.a.state, signer_pin=self.a.pin,
                    state_pin=result['stateSha256'], count=result['count'], permit_pin=result['checkpointSha256'],
                    checkpoint_challenge=self.a.challenge, observation_challenge=self.challenge, now=self.a.now)

    def test_matching_separate_states(self):
        result = self.retain()
        self.assertEqual(self.f.advance(self.pair)['stateSha256'], result['stateSha256'])
        response = self.observe(result)
        verified = x.compare_client(self.f.root, *response, self.der, **self.expected(result))
        self.assertTrue(verified['clientStateMatched'])
        self.assertFalse(verified['externalRollbackWitnessVerified'] or verified['releaseAuthorization'])

    def test_client_stale_or_restored(self):
        result = self.retain()
        response = self.observe(result)
        with self.assertRaises(ValueError):
            x.compare_client(self.f.root, *response, self.der, **self.expected(result))
        old = (self.f.root / s.p.CURRENT).read_bytes()
        self.f.advance(self.pair)
        (self.f.root / s.p.CURRENT).write_bytes(old)
        with self.assertRaises(ValueError):
            x.compare_client(self.f.root, *response, self.der, **self.expected(result))

    def test_stale_authority_pin(self):
        result = self.retain()
        with self.assertRaises(ValueError):
            self.observe(result, state_pin=self.pin)

    def test_genesis_not_observed(self):
        with self.assertRaises(ValueError):
            self.observe(dict(stateSha256=self.pin))

    def test_wrong_binding(self):
        result = self.retain()
        response = self.observe(result)
        for field in ('authority_pin', 'state_id', 'signer_pin', 'state_pin', 'permit_pin', 'checkpoint_challenge', 'observation_challenge'):
            with self.subTest(field=field), self.assertRaises(ValueError):
                x.verify(*response, self.der, **dict(self.expected(result), **{field:'0'*64}))
        with self.assertRaises(ValueError):
            x.verify(*response, self.der, **dict(self.expected(result), count=2))

    def test_bad_signature(self):
        result = self.retain()
        raw, _ = self.observe(result)
        with self.assertRaises(ValueError):
            x.verify(raw, b'x'*64, self.der, **self.expected(result))

    def test_expired(self):
        result = self.retain()
        response = self.observe(result)
        with self.assertRaises(ValueError):
            x.verify(*response, self.der, **dict(self.expected(result), now=self.a.now+60))

    def test_signer_collision_before_signing(self):
        result = self.retain()
        with patch.object(self, 'sign') as sign:
            with self.assertRaises(ValueError):
                self.observe(result, public_der=self.a.der, authority_pin=self.a.pin)
            sign.assert_not_called()

    def test_same_challenge_before_signing(self):
        result = self.retain()
        with patch.object(self, 'sign') as sign:
            with self.assertRaises(ValueError):
                self.observe(result, observation_challenge=self.a.challenge)
            sign.assert_not_called()

    def test_concurrent_distinct_valid_proposals(self):
        a, base = self.a, self.a.f.f
        first = (a.current, a.records, a.contexts, self.pair, a.challenge)
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                base.authenticate()
        args = permit_args(base.state, base.pin, 1, expected_consumed=True, now=base.now)
        recovered = j.reconcile(base.state, base.pin, 1, **args)
        record = next(p for p in (base.state / e.AUDIT).iterdir() if j.signed.sha(p.read_bytes()) == recovered['recoveryAuditSha256'])
        tx = record.stem
        a.records = {tx: record.read_bytes()}
        a.contexts = {tx: dict(policy=a.f.policy, registry=a.f.registry, args=dict(a.f.args,
                              transaction_id=tx, audit_pin=recovered['recoveryAuditSha256'],
                              challenge=args['challenge'], expected_consumed=True))}
        a.current = s.c.chain.build(a.state, [tx], a.records)
        a.challenge = 'f'*64
        second = (a.current, a.records, a.contexts, a.sign(), a.challenge)
        self.assertNotEqual(first[0], second[0])
        def apply(proposal):
            current, records, contexts, pair, challenge = proposal
            return s.advance(self.root, self.pin, a.previous, current, records, contexts,
                             *pair, a.der, challenge=challenge, now=a.now)
        for current, records, contexts, pair, challenge in (first, second):
            s.preview(self.root, self.pin, a.previous, current, records, contexts, *pair, a.der, challenge=challenge, now=a.now)
        ctx = mp.get_context('fork')
        start = ctx.Event()
        def worker(send, proposal):
            try:
                if not start.wait(10):
                    raise RuntimeError('start timeout')
                send.send(('OK', apply(proposal)))
            except ValueError:
                send.send(('REJECT', None))
            finally:
                send.close()
        workers = []
        try:
            for proposal in (first, second):
                recv, send = ctx.Pipe(False)
                proc = ctx.Process(target=worker, args=(send, proposal))
                proc.start()
                send.close()
                workers.append((proc, recv))
            start.set()
            results = []
            for proc, recv in workers:
                self.assertTrue(recv.poll(10))
                results.append(recv.recv())
                proc.join(10)
                self.assertEqual(proc.exitcode, 0)
            self.assertCountEqual([r[0] for r in results], ['OK', 'REJECT'])
            winner = next(r[1] for r in results if r[0] == 'OK')
            with s.p.locked(self.root) as root:
                self.assertEqual(len(s.read(root, winner['stateSha256'])['consumed']), 1)
        finally:
            for proc, recv in workers:
                if proc.is_alive():
                    proc.kill()
                proc.join(10)
                proc.close()
                recv.close()


if __name__ == '__main__':
    unittest.main()
