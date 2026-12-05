"""Integrated synthetic custody/witness and mocked network. No real token or CI."""
import json
import unittest
from unittest.mock import patch
import r00_artifact_registry_witness_test as fixtures
import r00_artifact_unified_trust as u

class UnifiedTrustTests(unittest.TestCase):
    def setUp(self):
        self.w = fixtures.WitnessTests("test_valid_checkpoint")
        self.addCleanup(self.w.doCleanups)
        self.w.setUp()
        self.f = self.w.f
        self.raw, self.sig = self.w.issue()
        self.collect = patch.object(u.collector, "collect", side_effect=self.metadata).start()
        self.addCleanup(patch.stopall)
        self.ledger = self.w.p.state / u.persistent.LEDGER

    def metadata(self, expected, token, sha, size):
        return dict(identity=dict(expected), archiveSha256=sha, archiveBytes=size,
                    metadataConsistent=True, observationPasses=2, tlsHost=u.collector.HOST,
                    trustSource="DIRECT_HTTPS_SYSTEM_TRUST_STORE", releaseAuthorization=False,
                    metadataPins=dict(run="a"*64, attempt="b"*64, listing="c"*64))

    def verify(self, **overrides):
        args = dict(state=self.w.p.state, archive=self.f.archive, anchor=self.f.anchor,
                    envelope=self.f.envelope, signature=self.f.signature,
                    custody_public_key=self.f.public, expected=self.f.expected,
                    custody_challenge=self.f.challenge, witness_challenge=self.w.challenge,
                    witness_raw=self.raw, witness_signature=self.sig,
                    witness_public_der=self.w.der, trusted_witness_pin=self.w.pin,
                    token="synthetic_test_token_123456", now=self.w.now)
        args.update(overrides)
        return u.verify(**args)

    def reject(self, **overrides):
        with self.assertRaises((ValueError, OSError)):
            self.verify(**overrides)
        self.assertEqual(list(self.ledger.iterdir()), [])

    def test_complete_receipt(self):
        result = self.verify()
        saved = json.loads((self.ledger / (self.f.challenge+".json")).read_text())
        self.assertEqual(result, saved)
        self.assertTrue(saved["signatureVerified"] and saved["witnessSignatureVerified"])
        self.assertTrue(saved["metadataConsistent"])
        self.assertFalse(saved["githubProvenanceVerified"])
        self.assertFalse(saved["externalRollbackWitnessVerified"])
        self.assertFalse(saved["releaseAuthorization"])
        self.assertEqual(saved["decision"], "HOLD")
        self.assertEqual(saved["registryGeneration"], 1)
        self.assertEqual(len(saved["metadataPins"]), 3)
        self.collect.assert_called_once()

    def test_replay(self):
        self.verify()
        with self.assertRaises(ValueError):
            self.verify()
        self.collect.assert_called_once()

    def test_bad_witness_signature_no_network(self):
        self.reject(witness_signature=b"x"*64)
        self.collect.assert_not_called()

    def test_expired_witness_no_network(self):
        self.reject(now=self.w.now+60)
        self.collect.assert_not_called()

    def test_bad_custody_signature_no_network(self):
        self.f.signature.write_bytes(b"x"*64)
        self.reject()
        self.collect.assert_not_called()

    def test_corrupt_archive_no_network(self):
        self.f.archive.write_bytes(self.f.archive.read_bytes()+b"x")
        self.reject()
        self.collect.assert_not_called()

    def test_registry_mismatch_no_network(self):
        path, pin = self.w.p.successor()
        self.w.p.rotate(path, pin)
        self.reject()
        self.collect.assert_not_called()

    def test_wrong_witness_key_no_network(self):
        self.reject(trusted_witness_pin="0"*64)
        self.collect.assert_not_called()

    def test_invalid_token_no_network(self):
        self.reject(token="invalid")
        self.collect.assert_not_called()

    def test_metadata_failure_no_receipt(self):
        self.collect.side_effect = ValueError("synthetic rejection")
        self.reject()

    def test_metadata_wrong_digest_no_receipt(self):
        self.collect.side_effect = lambda *args: dict(self.metadata(*args), archiveSha256="0"*64)
        self.reject()

    def test_metadata_wrong_identity_no_receipt(self):
        self.collect.side_effect = lambda *args: dict(self.metadata(*args), identity={})
        self.reject()

    def test_metadata_missing_pin_no_receipt(self):
        self.collect.side_effect = lambda *args: dict(self.metadata(*args), metadataPins={})
        self.reject()

    def test_metadata_release_claim_no_receipt(self):
        self.collect.side_effect = lambda *args: dict(self.metadata(*args), releaseAuthorization=True)
        self.reject()

    def test_expiry_during_collection_no_receipt(self):
        current = [self.w.now]
        def delayed(*args):
            current[0] = self.w.now+60
            return self.metadata(*args)
        self.collect.side_effect = delayed
        with patch.object(u.witness, "clock", side_effect=lambda now: current[0]):
            self.reject()

if __name__ == "__main__":
    unittest.main()
