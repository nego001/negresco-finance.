"""Synthetic registry controls. No production keys, GitHub, build or network."""
import copy
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import r00_artifact_trust_registry as t
import r00_artifact_signed_custody as s
from r00_artifact_signed_custody_test import SignedCustodyTests as Fixture

class RegistryTests(unittest.TestCase):
    def setUp(self):
        self.now = 1700000000
        self.pin = "a"*64
        self.route = "expo-native-synthetic-test-reports"
        self.expected = dict(repository=t.custody.REPOSITORY, runId=123, runAttempt=1,
                             artifactId=456, headSha="b"*40, route=self.route)
        self.key = dict(keySha256=self.pin, algorithm="Ed25519", authority="EXPERIMENTAL_CUSTODY",
                        status="ACTIVE", notBefore=self.now-100, notAfter=self.now+1000, routes=[self.route])
        self.doc = dict(schemaVersion=1, scope="R00_CUSTODY_TRUST_REGISTRY_ONLY",
                        repository=t.custody.REPOSITORY, generation=1, previousRegistrySha256=None,
                        issuedAt=self.now-60, expiresAt=self.now+600, keys=[self.key],
                        releaseAuthorization=False)
        self.envelope = dict(issuedAt=self.now-1, expiresAt=self.now+60)

    def encode(self, doc):
        return json.dumps(doc, sort_keys=True).encode()

    def parse(self, doc=None, floor=1, pin=None):
        raw = self.encode(self.doc if doc is None else doc)
        return t.parse_registry(raw, s.sha(raw) if pin is None else pin, floor, self.now)

    def authorize(self, pin=None, expected=None, envelope=None):
        return t.authorize(self.parse(), pin or self.pin, expected or self.expected,
                           envelope or self.envelope, self.now)

    def test_valid(self):
        self.authorize()

    def test_wrong_registry_pin(self):
        with self.assertRaises(ValueError):
            self.parse(pin="0"*64)

    def test_generation_floor(self):
        with self.assertRaises(ValueError):
            self.parse(floor=2)

    def test_expired_registry(self):
        self.doc["expiresAt"] = self.now
        with self.assertRaises(ValueError):
            self.parse()

    def test_future_registry(self):
        self.doc["issuedAt"] = self.now+1
        with self.assertRaises(ValueError):
            self.parse()

    def test_unknown_key(self):
        with self.assertRaises(ValueError):
            self.authorize(pin="c"*64)

    def test_revoked_key(self):
        self.key["status"] = "REVOKED"
        with self.assertRaises(ValueError):
            self.authorize()

    def test_retired_key(self):
        self.key["status"] = "RETIRED"
        with self.assertRaises(ValueError):
            self.authorize()

    def test_stable_activation(self):
        self.key["authority"] = "STABLE_RESERVED"
        with self.assertRaises(ValueError):
            self.parse()

    def test_stable_reserved_not_authorized(self):
        self.key.update(authority="STABLE_RESERVED", status="RETIRED")
        with self.assertRaises(ValueError):
            self.authorize()

    def test_duplicate_key(self):
        self.doc["keys"].append(copy.deepcopy(self.key))
        with self.assertRaises(ValueError):
            self.parse()

    def test_wrong_route(self):
        with self.assertRaises(ValueError):
            self.authorize(expected=dict(self.expected, route="sqlcipher-emulator-test-reports"))

    def test_expired_key(self):
        self.key["notAfter"] = self.now
        with self.assertRaises(ValueError):
            self.authorize()

    def test_envelope_outlives_key(self):
        self.key["notAfter"] = self.now+10
        with self.assertRaises(ValueError):
            self.authorize()

    def test_envelope_outlives_registry(self):
        self.doc["expiresAt"] = self.now+10
        with self.assertRaises(ValueError):
            self.authorize()

    def test_release_authorization(self):
        self.doc["releaseAuthorization"] = True
        with self.assertRaises(ValueError):
            self.parse()

    def successor(self):
        old = self.encode(self.doc)
        new = copy.deepcopy(self.doc)
        new.update(generation=2, previousRegistrySha256=s.sha(old), issuedAt=self.now)
        return old, new

    def rotate(self, old, new):
        raw = self.encode(new)
        return t.verify_rotation(old, s.sha(old), raw, s.sha(raw), self.now)

    def test_rotation(self):
        old, new = self.successor()
        new["keys"][0]["status"] = "RETIRED"
        new["keys"].append(dict(self.key, keySha256="c"*64))
        self.assertEqual(self.rotate(old, new)["generation"], 2)

    def test_rotation_wrong_predecessor(self):
        old, new = self.successor()
        new["previousRegistrySha256"] = "0"*64
        with self.assertRaises(ValueError):
            self.rotate(old, new)

    def test_rotation_removed_key(self):
        old, new = self.successor()
        new["keys"] = [dict(self.key, keySha256="c"*64)]
        with self.assertRaises(ValueError):
            self.rotate(old, new)

    def test_rotation_reactivate_revoked(self):
        self.key["status"] = "REVOKED"
        old, new = self.successor()
        new["keys"][0]["status"] = "ACTIVE"
        with self.assertRaises(ValueError):
            self.rotate(old, new)

    def test_rotation_reactivate_retired(self):
        self.key["status"] = "RETIRED"
        old, new = self.successor()
        new["keys"][0]["status"] = "ACTIVE"
        with self.assertRaises(ValueError):
            self.rotate(old, new)

    def test_rotation_change_authority(self):
        old, new = self.successor()
        new["keys"][0].update(authority="STABLE_RESERVED", status="RETIRED")
        with self.assertRaises(ValueError):
            self.rotate(old, new)

    def test_authenticated_round_trip(self):
        fixture = Fixture("test_valid")
        self.addCleanup(fixture.doCleanups)
        fixture.setUp()
        self.doc["keys"][0]["keySha256"] = fixture.pin
        registry = fixture.root / "registry.json"
        raw = self.encode(self.doc)
        registry.write_bytes(raw)
        receipt = t.authenticate_registered(fixture.archive, fixture.anchor, fixture.envelope,
                   fixture.signature, fixture.public, registry, s.sha(raw), 1, fixture.expected,
                   fixture.challenge, fixture.ledger, now=fixture.now)
        self.assertEqual(receipt["authority"], "EXPERIMENTAL_CUSTODY")
        self.assertFalse(receipt["releaseAuthorization"])
        with self.assertRaises(FileExistsError):
            t.authenticate_registered(fixture.archive, fixture.anchor, fixture.envelope,
                   fixture.signature, fixture.public, registry, s.sha(raw), 1, fixture.expected,
                   fixture.challenge, fixture.ledger, now=fixture.now)

if __name__ == "__main__":
    unittest.main()
