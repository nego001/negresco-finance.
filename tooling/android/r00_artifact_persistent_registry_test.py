"""Synthetic persistent registry controls; no production credentials or network."""
import copy
import json
import os
from pathlib import Path
import unittest
from r00_artifact_recovery_test_support import enroll
import r00_artifact_signed_custody_test as fixtures
import r00_artifact_persistent_registry as p
import r00_artifact_signed_custody as s

class PersistentRegistryTests(unittest.TestCase):
    def setUp(self):
        self.f = fixtures.SignedCustodyTests("test_valid")
        self.addCleanup(self.f.doCleanups)
        self.f.setUp()
        self.now = self.f.now
        self.state = self.f.root / "state"
        self.state.mkdir(mode=0o700)
        self.path = self.f.root / "registry.json"
        self.doc = dict(schemaVersion=1, scope="R00_CUSTODY_TRUST_REGISTRY_ONLY",
                        repository=p.custody.REPOSITORY, generation=1, previousRegistrySha256=None,
                        issuedAt=self.now-60, expiresAt=self.now+600, releaseAuthorization=False,
                        keys=[dict(keySha256=self.f.pin, algorithm="Ed25519",
                                   authority="EXPERIMENTAL_CUSTODY", status="ACTIVE",
                                   notBefore=self.now-100, notAfter=self.now+1000,
                                   routes=[self.f.expected["route"]])])
        self.raw = self.encode(self.doc)
        self.pin = s.sha(self.raw)
        self.path.write_bytes(self.raw)
        p.bootstrap(self.state, self.path, self.pin, now=self.now)
        enroll(self.state, self.pin, 1, now=self.now)

    @staticmethod
    def encode(doc):
        return json.dumps(doc, sort_keys=True).encode()

    def authenticate(self, pin=None, generation=1):
        return p.authenticate(self.state, self.pin if pin is None else pin, generation,
            self.f.archive, self.f.anchor, self.f.envelope, self.f.signature,
            self.f.public, self.f.expected, self.f.challenge, now=self.now)

    def successor(self, status="REVOKED", **changes):
        doc = copy.deepcopy(self.doc)
        doc.update(generation=2, previousRegistrySha256=self.pin, issuedAt=self.now-1)
        doc["keys"][0]["status"] = status
        doc.update(changes)
        raw = self.encode(doc)
        path = self.f.root / "successor.json"
        path.write_bytes(raw)
        return path, s.sha(raw)

    def rotate(self, path, pin, prior=None, generation=1):
        return p.rotate(self.state, self.pin if prior is None else prior, generation,
                        path, pin, now=self.now)

    def test_persisted_receipt_bound_to_generation(self):
        receipt = self.authenticate()
        saved = json.loads((self.state / p.LEDGER / (self.f.challenge+".json")).read_text())
        self.assertEqual(saved, receipt)
        self.assertEqual(saved["registryGeneration"], 1)
        self.assertEqual(saved["registrySha256"], self.pin)
        self.assertFalse(saved["releaseAuthorization"])

    def test_replay_after_reopen(self):
        self.authenticate()
        with self.assertRaises(FileExistsError):
            self.authenticate()

    def test_bootstrap_twice(self):
        with self.assertRaises(ValueError):
            p.bootstrap(self.state, self.path, self.pin, now=self.now)

    def test_rotation_and_revocation(self):
        path, pin = self.successor()
        self.assertEqual(self.rotate(path, pin)["generation"], 2)
        with self.assertRaises(ValueError):
            self.authenticate(pin, 2)
        with self.assertRaises(ValueError):
            self.authenticate()

    def test_wrong_predecessor(self):
        path, pin = self.successor(previousRegistrySha256="0"*64)
        with self.assertRaises(ValueError):
            self.rotate(path, pin)
        self.assertEqual((self.state / p.CURRENT).read_bytes(), self.raw)

    def test_wrong_previous_generation(self):
        path, pin = self.successor()
        with self.assertRaises(ValueError):
            self.rotate(path, pin, generation=2)

    def test_skip_generation(self):
        path, pin = self.successor(generation=3)
        with self.assertRaises(ValueError):
            self.rotate(path, pin)

    def test_wrong_successor_pin(self):
        path, _ = self.successor()
        with self.assertRaises(ValueError):
            self.rotate(path, "0"*64)

    def test_checkpoint_detects_restored_snapshot(self):
        path, pin = self.successor()
        self.rotate(path, pin)
        (self.state / p.CURRENT).write_bytes(self.raw)
        with self.assertRaises(ValueError):
            self.authenticate(pin, 2)

    def test_missing_registry_no_recovery(self):
        (self.state / p.CURRENT).unlink()
        with self.assertRaises(OSError):
            self.authenticate()
        with self.assertRaises(ValueError):
            p.bootstrap(self.state, self.path, self.pin, now=self.now)

    def test_missing_ledger_no_recovery(self):
        (self.state / p.LEDGER).rmdir()
        with self.assertRaises(OSError):
            self.authenticate()

    def test_missing_lock_no_recovery(self):
        (self.state / p.LOCK).unlink()
        with self.assertRaises(OSError):
            self.authenticate()

    def test_unsafe_state_permissions(self):
        self.state.chmod(0o755)
        with self.assertRaises(ValueError):
            self.authenticate()

    def test_registry_symlink(self):
        target = self.state / p.CURRENT
        target.unlink()
        target.symlink_to(self.path)
        with self.assertRaises(ValueError):
            self.authenticate()

    def test_retired_key_cannot_be_reactivated(self):
        path, pin = self.successor(status="RETIRED")
        self.rotate(path, pin)
        next_doc = json.loads(path.read_text())
        next_doc.update(generation=3, previousRegistrySha256=pin)
        next_doc["keys"][0]["status"] = "ACTIVE"
        raw = self.encode(next_doc)
        path.write_bytes(raw)
        with self.assertRaises(ValueError):
            self.rotate(path, s.sha(raw), prior=pin, generation=2)

if __name__ == "__main__":
    unittest.main()
