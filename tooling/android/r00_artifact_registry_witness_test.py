"""Synthetic witness lab, distinct ephemeral keys and state directories."""
import copy
import json
import subprocess
import unittest
from r00_artifact_recovery_test_support import enroll
import r00_artifact_persistent_registry_test as fixtures
import r00_artifact_registry_witness as w
import r00_artifact_signed_custody as s

class WitnessTests(unittest.TestCase):
    def setUp(self):
        self.p = fixtures.PersistentRegistryTests("test_persisted_receipt_bound_to_generation")
        self.addCleanup(self.p.doCleanups)
        self.p.setUp()
        self.f = self.p.f
        self.now = self.p.now
        self.state = self.f.root / "witness-state"
        self.state.mkdir(mode=0o700)
        w.initialize(self.state, self.p.path, self.p.pin, now=self.now)
        enroll(self.state, self.p.pin, 1, now=self.now)
        self.private = self.f.root / "witness.pem"
        self.public = self.f.root / "witness.der"
        self.f.openssl("genpkey", "-algorithm", "ED25519", "-out", str(self.private))
        self.f.openssl("pkey", "-in", str(self.private), "-pubout", "-outform", "DER", "-out", str(self.public))
        self.der = self.public.read_bytes()
        self.pin = s.sha(self.der)
        self.challenge = "c"*64

    def signer(self, message):
        path, sig = self.f.root / "witness-message.bin", self.f.root / "witness-signature.bin"
        path.write_bytes(message)
        self.f.openssl("pkeyutl", "-sign", "-inkey", str(self.private), "-rawin", "-in", str(path), "-out", str(sig))
        return sig.read_bytes()

    def issue(self, **overrides):
        args = dict(state=self.state, expected=self.f.expected, witness_challenge=self.challenge,
                    custody_challenge=self.f.challenge, public_der=self.der, trusted_pin=self.pin,
                    signer=self.signer, now=self.now)
        args.update(overrides)
        return w.issue(**args)

    def verify(self, raw, signature, **overrides):
        args = dict(raw=raw, signature=signature, public_der=self.der, trusted_pin=self.pin,
                    expected=self.f.expected, witness_challenge=self.challenge,
                    custody_challenge=self.f.challenge, now=self.now)
        args.update(overrides)
        return w.verify_checkpoint(**args)

    def authenticate(self, raw, signature, **overrides):
        args = dict(client_state=self.p.state, archive=self.f.archive, anchor=self.f.anchor,
                    envelope=self.f.envelope, signature=self.f.signature, custody_public_key=self.f.public,
                    expected=self.f.expected, custody_challenge=self.f.challenge, witness_challenge=self.challenge,
                    witness_raw=raw, witness_signature=signature, witness_public_der=self.der,
                    trusted_witness_pin=self.pin, now=self.now)
        args.update(overrides)
        return w.authenticate_with_witness(**args)

    def test_valid_checkpoint(self):
        raw, sig = self.issue()
        self.assertEqual(self.verify(raw, sig)["registrySha256"], self.p.pin)

    def test_valid_witnessed_custody(self):
        result = self.authenticate(*self.issue())
        self.assertTrue(result["witnessSignatureVerified"])
        self.assertFalse(result["externalRollbackWitnessVerified"])
        self.assertFalse(result["releaseAuthorization"])

    def test_witness_advanced_client_old(self):
        path, pin = self.p.successor()
        w.advance(self.state, self.p.pin, 1, path, pin, now=self.now)
        raw, sig = self.issue()
        self.assertEqual(self.verify(raw, sig)["generation"], 2)
        with self.assertRaises(ValueError):
            self.authenticate(raw, sig)

    def test_both_advanced_revoked_key(self):
        path, pin = self.p.successor()
        w.advance(self.state, self.p.pin, 1, path, pin, now=self.now)
        self.p.rotate(path, pin)
        with self.assertRaises(ValueError):
            self.authenticate(*self.issue())

    def test_old_checkpoint_rejected_after_expiry(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw, sig, now=self.now+60)

    def test_wrong_witness_challenge(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw, sig, witness_challenge="d"*64)

    def test_wrong_custody_challenge(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw, sig, custody_challenge="d"*64)

    def test_challenge_domain_separation(self):
        with self.assertRaises(ValueError):
            self.issue(witness_challenge=self.f.challenge)

    def test_wrong_key_pin(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw, sig, trusted_pin="0"*64)

    def test_tampered_response(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw+b" ", sig)

    def test_wrong_identity(self):
        raw, sig = self.issue()
        with self.assertRaises(ValueError):
            self.verify(raw, sig, expected=dict(self.f.expected, artifactId=999))

    def test_release_claim(self):
        raw, _ = self.issue()
        doc = json.loads(raw)
        doc["releaseAuthorization"] = True
        forged = json.dumps(doc).encode()
        with self.assertRaises(ValueError):
            self.verify(forged, self.signer(s.DOMAIN+w.DOMAIN+forged))

    def test_witness_state_missing(self):
        (self.state / w.persistent.CURRENT).unlink()
        with self.assertRaises(OSError):
            self.issue()

    def test_distinct_authorities(self):
        raw, _ = self.issue()
        doc = json.loads(raw)
        custody_der = self.f.public.read_bytes()
        doc["witnessKeySha256"] = self.f.pin
        raw = json.dumps(doc).encode()
        path, sig = self.f.root / "same-message.bin", self.f.root / "same-signature.bin"
        path.write_bytes(s.DOMAIN+w.DOMAIN+raw)
        self.f.openssl("pkeyutl", "-sign", "-inkey", str(self.f.private), "-rawin", "-in", str(path), "-out", str(sig))
        with self.assertRaises(ValueError):
            self.authenticate(raw, sig.read_bytes(), witness_public_der=custody_der, trusted_witness_pin=self.f.pin)

    def test_replay(self):
        raw, sig = self.issue()
        self.authenticate(raw, sig)
        with self.assertRaises(FileExistsError):
            self.authenticate(raw, sig)

if __name__ == "__main__":
    unittest.main()
