import hashlib
import pathlib
import tempfile
import unittest
from release_candidate_readiness_m217 import GATES, JOBS, PHYSICAL, inspect

def fixture():
    return {"schemaVersion": 1, "scope": "OFFLINE_CONSISTENCY_ONLY",
            "releaseAuthorization": False, "commit": "a" * 40, "artifact": None,
            "jobs": dict.fromkeys(JOBS, "NOT_RUN"),
            "productionGates": dict.fromkeys(GATES, "HOLD"),
            "physical": dict.fromkeys(PHYSICAL, "NOT_RUN")}

class ReleaseReadiness(unittest.TestCase):
    def test_empty_evidence_remains_held(self):
        result = inspect(fixture())
        self.assertEqual(result["decision"], "HOLD")
        self.assertFalse(result["releaseAuthorization"])
        self.assertIn("NO_RELEASE_ARTIFACT", result["blockers"])

    def test_green_ci_never_grants_release(self):
        evidence = fixture()
        evidence["jobs"] = dict.fromkeys(JOBS, "PASS")
        result = inspect(evidence)
        self.assertNotIn("CI_INCOMPLETE", result["blockers"])
        self.assertFalse(result["releaseAuthorization"])
        self.assertIn("PHYSICAL_QUALIFICATION_REQUIRED", result["blockers"])

    def test_false_authorization_and_physical_claim_rejected(self):
        for key in ("releaseAuthorization", "physical", "productionGates"):
            evidence = fixture()
            if key == "releaseAuthorization":
                evidence[key] = True
            else:
                evidence[key][next(iter(evidence[key]))] = "PASS"
            with self.subTest(key=key), self.assertRaises(ValueError):
                inspect(evidence)

    def test_missing_inventory_entries(self):
        for key in ("jobs", "physical", "productionGates"):
            evidence = fixture()
            evidence[key].pop(next(iter(evidence[key])))
            with self.subTest(key=key), self.assertRaises(ValueError):
                inspect(evidence)

    def test_cancelled_ci_remains_incomplete(self):
        evidence = fixture()
        evidence["jobs"] = dict.fromkeys(JOBS, "PASS")
        evidence["jobs"]["contracts"] = "CANCELLED"
        self.assertIn("CI_INCOMPLETE", inspect(evidence)["blockers"])

    def test_artifact_hash_size_and_commit_binding(self):
        # Raw fixture bytes, not a valid APK or a signed release.
        payload = b"synthetic artifact only"
        evidence = fixture()
        evidence["artifact"] = {"commit": evidence["commit"], "variant": "release",
                                "sha256": hashlib.sha256(payload).hexdigest(),
                                "bytes": len(payload)}
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "fixture.apk"
            path.write_bytes(payload)
            result = inspect(evidence, path)
            self.assertFalse(result["releaseAuthorization"])
            self.assertNotIn("ARTIFACT_NOT_INSPECTED", result["blockers"])
            self.assertIn("ARTIFACT_SIGNATURE_AND_BUILD_PROVENANCE_UNVERIFIED", result["blockers"])
            path.write_bytes(b"x" * len(payload))
            with self.assertRaises(ValueError):
                inspect(evidence, path)
            path.write_bytes(payload + b"x")
            with self.assertRaises(ValueError):
                inspect(evidence, path)
            path.write_bytes(payload)
            evidence["artifact"]["commit"] = "b" * 40
            with self.assertRaises(ValueError):
                inspect(evidence, path)

    def test_uninspected_artifact_stays_held(self):
        evidence = fixture()
        evidence["artifact"] = {"commit": evidence["commit"], "variant": "release",
                                "sha256": "b" * 64, "bytes": 1}
        self.assertIn("ARTIFACT_NOT_INSPECTED", inspect(evidence)["blockers"])

if __name__ == "__main__":
    unittest.main()
