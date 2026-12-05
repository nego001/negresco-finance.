"""Offline synthetic staging and recipient verification; never contacts GitHub."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
import r00_artifact_guard as g
import r00_artifact_recipient as v

class RecipientTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.workspace = self.root / "workspace"
        self.temp = self.root / "temp"
        self.workspace.mkdir()
        self.temp.mkdir()
        self.route = "expo-native-synthetic-test-reports"
        source = self.workspace / g.POLICY[self.route][1]
        source.mkdir(parents=True)
        (source / "TEST-safe.xml").write_text('<testsuite name="synthetic"><testcase name="safe"/></testsuite>')
        g.stage(self.route, self.workspace, self.temp)
        self.destination = self.temp / "r00-artifacts" / self.route
        self.manifest = self.destination / v.MANIFEST
        self.anchor = hashlib.sha256(self.manifest.read_bytes()).hexdigest()
        self.payload = self.destination / "TEST-safe.xml"

    def verify(self, anchor=None, route=None):
        return v.verify(route or self.route, self.destination, self.anchor if anchor is None else anchor)

    def reject(self, anchor=None, route=None):
        with self.assertRaises((ValueError, OSError)):
            self.verify(anchor, route)

    def rewrite_manifest(self, change):
        doc = json.loads(self.manifest.read_text())
        change(doc)
        self.manifest.write_text(json.dumps(doc))
        return hashlib.sha256(self.manifest.read_bytes()).hexdigest()

    def test_valid(self):
        result = self.verify()
        self.assertEqual(result["verifiedFiles"], 1)
        self.assertFalse(result["releaseAuthorization"])
        self.assertEqual(result["decision"], "HOLD")

    def test_missing_anchor(self):
        self.reject("")

    def test_wrong_anchor(self):
        self.reject("0" * 64)

    def test_payload_change(self):
        self.payload.write_text('<testsuite name="changed"/>')
        self.reject()

    def test_extra_file(self):
        (self.destination / "TEST-extra.xml").write_text("<testsuite/>")
        self.reject()

    def test_missing_file(self):
        self.payload.unlink()
        self.reject()

    def test_extra_empty_dir(self):
        (self.destination / "empty").mkdir()
        self.reject()

    def test_manifest_rewrite_with_old_anchor(self):
        self.rewrite_manifest(lambda m: m.update(totalBytes=0))
        self.reject()

    def test_wrong_route(self):
        self.reject(route="sqlcipher-emulator-test-reports")

    def test_release_claim_even_with_matching_anchor(self):
        self.reject(self.rewrite_manifest(lambda m: m.update(releaseAuthorization=True)))

    def test_path_traversal_even_with_matching_anchor(self):
        self.reject(self.rewrite_manifest(lambda m: m["files"][0].update(path="../TEST-safe.xml")))

    def test_duplicate_record_even_with_matching_anchor(self):
        self.reject(self.rewrite_manifest(lambda m: m["files"].append(dict(m["files"][0]))))

    def test_symlink(self):
        target = self.root / "outside.xml"
        self.payload.rename(target)
        self.payload.symlink_to(target)
        self.reject()

    def test_hardlink(self):
        os.link(self.payload, self.root / "outside.xml")
        self.reject()

    def test_manifest_missing(self):
        self.manifest.unlink()
        self.reject()

    def test_hidden_file(self):
        (self.destination / ".hidden").write_text("synthetic")
        self.reject()

    def test_case_collision(self):
        (self.destination / "TEST-SAFE.xml").write_text("<testsuite/>")
        self.reject()

    def test_json_round_trip(self):
        route = "negresco-native-dependencies-m220"
        path = self.temp / g.POLICY[route][1]
        path.write_text(json.dumps({"schemaVersion": 1, "scope": g.POLICY[route][2],
                                    "releaseAuthorization": False,
                                    "graphs": {"releaseRuntimeClasspath": ["a:b:1"], "debugRuntimeClasspath": ["a:b:1"]}}))
        g.stage(route, self.workspace, self.temp)
        dest = self.temp / "r00-artifacts" / route
        anchor = hashlib.sha256((dest / v.MANIFEST).read_bytes()).hexdigest()
        self.assertEqual(v.verify(route, dest, anchor)["verifiedFiles"], 1)

if __name__ == "__main__":
    unittest.main()
