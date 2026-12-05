"""Linux multiprocess and injected persistence failure tests; synthetic only."""
import errno
import json
import multiprocessing as mp
import os
import unittest
from unittest.mock import patch

import r00_artifact_persistent_registry_test as fixtures
import r00_artifact_persistent_registry as p
import r00_artifact_signed_custody as s
import r00_artifact_journal as j
from r00_artifact_recovery_test_support import authorized_reconcile


def worker(send, ready, start, operation):
    try:
        ready.set()
        if not start.wait(10):
            raise RuntimeError("start timeout")
        send.send(("OK", operation()))
    except Exception as exc:
        send.send((type(exc).__name__, str(exc)))
    finally:
        send.close()


class ConcurrencyTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.PersistentRegistryTests("test_persisted_receipt_bound_to_generation")
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.ctx = mp.get_context("fork")
        self.ledger = self.f.state / p.LEDGER
        self.marker = self.ledger / (self.f.f.challenge + ".json")

    def launch(self, operation, start):
        recv, send = self.ctx.Pipe(duplex=False)
        ready = self.ctx.Event()
        process = self.ctx.Process(target=worker, args=(send, ready, start, operation))
        process.start()
        send.close()
        self.addCleanup(recv.close)
        self.addCleanup(self.stop, process)
        self.assertTrue(ready.wait(10), "worker startup timeout")
        return process, recv

    @staticmethod
    def stop(process):
        if process.is_alive():
            process.kill()
        process.join(10)
        process.close()

    def result(self, pair):
        process, recv = pair
        self.assertTrue(recv.poll(10), "worker result timeout")
        result = recv.recv()
        process.join(10)
        self.assertEqual(process.exitcode, 0)
        return result

    def race(self, operations):
        start = self.ctx.Event()
        pairs = [self.launch(operation, start) for operation in operations]
        start.set()
        return [self.result(pair) for pair in pairs]

    def test_same_challenge_four_processes(self):
        results = self.race([self.f.authenticate] * 4)
        self.assertCountEqual([r[0] for r in results], ["OK", "FileExistsError", "FileExistsError", "FileExistsError"])
        receipt = next(r[1] for r in results if r[0] == "OK")
        self.assertEqual(json.loads(self.marker.read_text()), receipt)
        self.assertFalse(receipt["releaseAuthorization"])
        self.assertEqual(len(list(self.ledger.iterdir())), 1)

    def test_competing_successors(self):
        path, pin = self.f.successor(status="RETIRED")
        first = path.with_name("first.json")
        path.rename(first)
        second, other_pin = self.f.successor(status="REVOKED")
        results = self.race([lambda: self.f.rotate(first, pin), lambda: self.f.rotate(second, other_pin)])
        self.assertCountEqual([r[0] for r in results], ["OK", "ValueError"])
        winner = next(r[1] for r in results if r[0] == "OK")
        self.assertEqual(winner["generation"], 2)
        self.assertEqual(s.sha((self.f.state / p.CURRENT).read_bytes()), winner["registrySha256"])

    def test_authentication_then_rotation(self):
        path, pin = self.f.successor()
        inside, resume, rotating = (self.ctx.Event() for _ in range(3))
        start = self.ctx.Event()
        real = p.custody.verify_zip
        def delayed(*args):
            inside.set()
            if not resume.wait(10):
                raise RuntimeError("verification timeout")
            return real(*args)
        def authenticate():
            with patch.object(p.custody, "verify_zip", side_effect=delayed):
                return self.f.authenticate()
        def rotate():
            rotating.set()
            return self.f.rotate(path, pin)
        a = self.launch(authenticate, start)
        start.set()
        try:
            self.assertTrue(inside.wait(10))
            b = self.launch(rotate, start)
            self.assertTrue(rotating.wait(10))
            self.assertFalse(b[1].poll(0.1), "rotation returned while verification held lock")
        finally:
            resume.set()
        self.assertEqual(self.result(a)[0], "OK")
        self.assertEqual(self.result(b)[0], "OK")
        self.assertEqual(json.loads(self.marker.read_text())["registryGeneration"], 1)
        with self.assertRaises(ValueError):
            self.f.authenticate(pin, 2)

    def test_killed_lock_holder_releases_lock(self):
        inside = self.ctx.Event()
        start = self.ctx.Event()
        def hold():
            with p.locked(self.f.state):
                inside.set()
                self.ctx.Event().wait(30)
        a = self.launch(hold, start)
        start.set()
        self.assertTrue(inside.wait(10))
        a[0].kill()
        a[0].join(10)
        self.assertEqual(a[0].exitcode, -9)
        b = self.launch(self.f.authenticate, start)
        self.assertEqual(self.result(b)[0], "OK")

    def test_replace_failure_preserves_old_registry(self):
        path, pin = self.f.successor()
        with patch.object(p.os, "replace", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)
        self.assertEqual((self.f.state / p.CURRENT).read_bytes(), self.f.raw)
        self.assertEqual(list(self.f.state.glob(".registry-*")), [])
        self.assertTrue((self.f.state / p.JOURNAL).exists())
        with self.assertRaises(ValueError):
            self.f.authenticate()
        authorized_reconcile(self.f.state, self.f.pin, 1, now=self.f.now)
        self.assertEqual(self.f.authenticate()["registryGeneration"], 1)

    def test_directory_sync_failure_after_replace_requires_reconciliation(self):
        path, pin = self.f.successor()
        real_sync = p.sync_directory
        def fail_after_replace(root):
            if s.sha((root / p.CURRENT).read_bytes()) == pin:
                raise OSError(errno.EIO, "injected after replace")
            return real_sync(root)
        with patch.object(p, "sync_directory", side_effect=fail_after_replace):
            with self.assertRaises(OSError):
                self.f.rotate(path, pin)
        self.assertEqual(s.sha((self.f.state / p.CURRENT).read_bytes()), pin)
        with self.assertRaises(ValueError):
            self.f.authenticate()
        with self.assertRaises(ValueError):
            self.f.authenticate(pin, 2)
        self.assertEqual(list(self.ledger.iterdir()), [])

    def test_receipt_fsync_failure_consumes_challenge(self):
        real_consume = s.consume_challenge
        def fail_receipt(*args):
            with patch.object(s.os, "fsync", side_effect=OSError(errno.EIO, "injected")):
                return real_consume(*args)
        with patch.object(s, "consume_challenge", side_effect=fail_receipt):
            with self.assertRaises(OSError):
                self.f.authenticate()
        self.assertTrue(self.marker.exists())
        self.assertTrue((self.f.state / p.JOURNAL).exists())
        with self.assertRaises(ValueError):
            self.f.authenticate()

    def test_failure_before_exclusive_marker_allows_retry(self):
        with patch.object(p.custody, "verify_zip", side_effect=OSError(errno.EIO, "injected")):
            with self.assertRaises(OSError):
                self.f.authenticate()
        self.assertFalse(self.marker.exists())
        self.assertEqual(self.f.authenticate()["decision"], "HOLD")


if __name__ == "__main__":
    unittest.main()
