"""Local state, real synthetic signed extensions and concurrent writers."""
import errno
import multiprocessing as mp
import unittest
from unittest.mock import patch
import r00_artifact_audit_checkpoint_store as s
import r00_artifact_audit_checkpoint_test as fixtures
import r00_artifact_journal as j
import r00_artifact_recovery_policy as e
from r00_artifact_recovery_test_support import permit_args


class CheckpointStoreTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.AuditCheckpointTests('test_valid')
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.root = self.f.f.f.f.root / 'checkpoint-state'
        self.root.mkdir(mode=0o700)
        self.pin = s.bootstrap(self.root, self.f.state, self.f.pin)

    def advance(self, pair=None, pin=None):
        raw, sig = self.f.sign() if pair is None else pair
        return s.advance(self.root, self.pin if pin is None else pin, self.f.previous, self.f.current,
                         self.f.records, self.f.contexts, raw, sig, self.f.der,
                         challenge=self.f.challenge, now=self.f.now)

    def test_persist_and_reopen(self):
        result = self.advance()
        with s.p.locked(self.root) as root:
            doc = s.read(root, result['stateSha256'])
        self.assertEqual(doc['consumed'], [self.f.challenge])
        self.assertEqual(doc['checkpoint']['count'], 1)
        self.assertFalse(result['releaseAuthorization'])

    def test_stale_pin_and_replay(self):
        result = self.advance()
        with self.assertRaises(ValueError):
            self.advance()
        with self.assertRaises(ValueError):
            self.advance(pin=result['stateSha256'])

    def test_bad_signature_no_change(self):
        raw, _ = self.f.sign()
        with self.assertRaises(ValueError):
            self.advance((raw, b'x'*64))
        self.assertEqual(s.c.signed.sha((self.root / s.p.CURRENT).read_bytes()), self.pin)

    def test_bootstrap_twice(self):
        with self.assertRaises(ValueError):
            s.bootstrap(self.root, self.f.state, self.f.pin)

    def test_replace_failure(self):
        with patch.object(s.p.os, 'replace', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.advance()
        self.assertEqual(s.c.signed.sha((self.root / s.p.CURRENT).read_bytes()), self.pin)
        self.assertTrue(self.advance()['localCheckpointPersisted'])

    def test_sync_failure_after_replace(self):
        with patch.object(s.p, 'sync_directory', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                self.advance()
        with self.assertRaises(ValueError):
            self.advance()

    def test_orphan_blocks(self):
        (self.root / '.registry-orphan').write_bytes(b'x')
        with self.assertRaises(ValueError):
            self.advance()

    def test_two_writers(self):
        pair = self.f.sign()
        ctx = mp.get_context('fork')
        start = ctx.Event()
        def worker(send):
            start.wait(10)
            try:
                self.advance(pair)
                send.send('OK')
            except ValueError:
                send.send('REJECT')
            finally:
                send.close()
        workers = []
        try:
            for _ in range(2):
                recv, send = ctx.Pipe(False)
                proc = ctx.Process(target=worker, args=(send,))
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
            self.assertCountEqual(results, ['OK', 'REJECT'])
        finally:
            for proc, recv in workers:
                if proc.is_alive():
                    proc.kill()
                proc.join(10)
                proc.close()
                recv.close()

    def test_two_record_extension(self):
        result = self.advance()
        f = self.f
        base = f.f.f
        with patch.object(j, 'finish', side_effect=OSError(errno.EIO, 'injected')):
            with self.assertRaises(OSError):
                base.authenticate()
        args = permit_args(base.state, base.pin, 1, expected_consumed=True, now=base.now)
        recovered = j.reconcile(base.state, base.pin, 1, **args)
        record = next(x for x in (base.state / e.AUDIT).iterdir()
                      if j.signed.sha(x.read_bytes()) == recovered['recoveryAuditSha256'])
        tx = record.stem
        f.previous = f.current
        f.prior = f.cp(f.previous)
        f.prior_context = s.c.context_digest(list(f.records), f.contexts)
        f.records[tx] = record.read_bytes()
        f.contexts[tx] = dict(policy=f.f.policy, registry=f.f.registry,
                             args=dict(f.f.args, transaction_id=tx, audit_pin=recovered['recoveryAuditSha256'],
                                       challenge=args['challenge'], expected_consumed=True))
        f.current = s.c.chain.build(f.state, list(f.records), f.records)
        f.challenge = 'f'*64
        second = self.advance(pin=result['stateSha256'])
        self.assertEqual(second['individualPermitsVerified'], 2)
        with s.p.locked(self.root) as root:
            self.assertEqual(s.read(root, second['stateSha256'])['consumed'], ['e'*64, 'f'*64])


if __name__ == '__main__':
    unittest.main()
