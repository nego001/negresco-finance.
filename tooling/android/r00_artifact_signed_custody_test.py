"""Synthetic ephemeral Ed25519 keys only. No network or real credentials."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile
import r00_artifact_guard as g
import r00_artifact_zip_custody as z
import r00_artifact_signed_custody as s

class SignedCustodyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        workspace, scratch = self.root / "workspace", self.root / "scratch"
        workspace.mkdir()
        scratch.mkdir()
        self.ledger = self.root / "ledger"
        self.ledger.mkdir(mode=0o700)
        route = "expo-native-synthetic-test-reports"
        source = workspace / g.POLICY[route][1]
        source.mkdir(parents=True)
        (source / "TEST-safe.xml").write_text('<testsuite name="synthetic"/>')
        g.stage(route, workspace, scratch)
        staged = scratch / "r00-artifacts" / route
        self.archive = self.root / "evidence.zip"
        with zipfile.ZipFile(self.archive, "w") as archive:
            for p in staged.iterdir():
                archive.write(p, p.name)
        self.expected = dict(repository=z.REPOSITORY, runId=123, runAttempt=1, artifactId=456,
                             headSha="a"*40, route=route)
        self.anchor = self.root / "anchor.json"
        self.anchor.write_text(json.dumps(dict(self.expected, schemaVersion=1,
            scope="R00_EXTERNAL_CUSTODY_ANCHOR_ONLY", releaseAuthorization=False,
            archiveSha256=s.sha(self.archive.read_bytes()),
            manifestSha256=s.sha((staged / "R00-EVIDENCE-MANIFEST.json").read_bytes()))))
        self.private = self.root / "synthetic-key.pem"
        self.public = self.root / "public.der"
        self.openssl("genpkey", "-algorithm", "ED25519", "-out", str(self.private))
        self.openssl("pkey", "-in", str(self.private), "-pubout", "-outform", "DER", "-out", str(self.public))
        self.pin = s.sha(self.public.read_bytes())
        self.challenge = "b"*64
        self.now = 1700000000
        self.envelope, self.signature = self.root / "envelope.json", self.root / "signature.bin"
        self.sign()

    def openssl(self, *args):
        subprocess.run([s.OPENSSL, *args], check=True, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, timeout=15)

    def sign(self, **changes):
        doc = dict(self.expected, schemaVersion=1, scope="R00_SIGNED_CUSTODY_ONLY",
                   algorithm="Ed25519", keySha256=self.pin, anchorSha256=s.sha(self.anchor.read_bytes()),
                   challenge=self.challenge, issuedAt=self.now-1, expiresAt=self.now+60,
                   releaseAuthorization=False)
        doc.update(changes)
        self.envelope.write_text(json.dumps(doc))
        message = self.root / "message.bin"
        message.write_bytes(s.DOMAIN + self.envelope.read_bytes())
        self.openssl("pkeyutl", "-sign", "-inkey", str(self.private), "-rawin", "-in", str(message),
                     "-out", str(self.signature))

    def verify(self, **overrides):
        args = dict(archive=self.archive, anchor=self.anchor, envelope=self.envelope,
                    signature=self.signature, public_key=self.public, trusted_key_sha=self.pin,
                    expected=self.expected, challenge=self.challenge, ledger=self.ledger, now=self.now)
        args.update(overrides)
        return s.authenticate(**args)

    def reject(self, **overrides):
        with self.assertRaises((ValueError, OSError)):
            self.verify(**overrides)

    def test_valid(self):
        result = self.verify()
        self.assertTrue(result["signatureVerified"])
        self.assertFalse(result["githubProvenanceVerified"])
        self.assertFalse(result["releaseAuthorization"])
        self.assertEqual(result["decision"], "HOLD")
        self.assertEqual(json.loads((self.ledger / (self.challenge+".json")).read_text()), result)

    def test_replay(self):
        self.verify()
        self.reject()

    def test_bad_signature(self):
        sig = bytearray(self.signature.read_bytes())
        sig[0] ^= 1
        self.signature.write_bytes(sig)
        self.reject()
        self.assertEqual(list(self.ledger.iterdir()), [])

    def test_wrong_key_pin(self):
        self.reject(trusted_key_sha="0"*64)

    def test_tampered_envelope(self):
        self.envelope.write_bytes(self.envelope.read_bytes() + b" ")
        self.reject()

    def test_expired(self):
        self.sign(issuedAt=self.now-100, expiresAt=self.now)
        self.reject()

    def test_future(self):
        self.sign(issuedAt=self.now+31, expiresAt=self.now+60)
        self.reject()

    def test_excessive_lifetime(self):
        self.sign(expiresAt=self.now+901)
        self.reject()

    def test_wrong_challenge(self):
        self.reject(challenge="c"*64)

    def test_wrong_run(self):
        self.reject(expected=dict(self.expected, runId=999))

    def test_wrong_artifact(self):
        self.reject(expected=dict(self.expected, artifactId=999))

    def test_release_claim(self):
        self.sign(releaseAuthorization=True)
        self.reject()

    def test_algorithm_substitution(self):
        self.sign(algorithm="RSA")
        self.reject()

    def test_changed_anchor(self):
        self.anchor.write_bytes(self.anchor.read_bytes() + b" ")
        self.reject()

    def test_changed_zip(self):
        self.archive.write_bytes(self.archive.read_bytes() + b"extra")
        self.reject()

    def test_unsafe_ledger(self):
        self.ledger.chmod(0o755)
        self.reject()

    def test_preexisting_marker(self):
        (self.ledger / (self.challenge+".json")).write_text("consumed")
        self.reject()

    def test_short_signature(self):
        self.signature.write_bytes(b"x"*63)
        self.reject()

    def test_symlink_key(self):
        target = self.root / "alternate.der"
        self.public.rename(target)
        self.public.symlink_to(target)
        self.reject()

if __name__ == "__main__":
    unittest.main()
