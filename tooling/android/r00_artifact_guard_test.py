"""Synthetic controls; no real evidence, network, build or credentials."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
import r00_artifact_guard as g

class ArtifactGuardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name).resolve()
        self.workspace = self.base / "workspace"
        self.temp = self.base / "temp"
        self.workspace.mkdir()
        self.temp.mkdir()
        self.route = "expo-native-synthetic-test-reports"
        self.report = self.workspace / g.POLICY[self.route][1]
        self.report.mkdir(parents=True)
        self.xml = b'<testsuite name="synthetic" tests="1"><testcase name="safe"/></testsuite>'

    def put(self, filename, content):
        p = self.report / filename
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)
        return p

    def stage(self, name=None):
        return g.stage(name or self.route, self.workspace, self.temp)

    def rejected(self):
        with self.assertRaises((ValueError, OSError, UnicodeError)):
            self.stage()
        self.assertFalse((self.temp / "r00-artifacts" / self.route).exists())

    def test_junit_and_manifest_hash(self):
        self.put("debug/TEST-safe.xml", self.xml)
        result = self.stage()
        self.assertFalse(result["releaseAuthorization"])
        self.assertEqual(result["files"][0]["sha256"], hashlib.sha256(self.xml).hexdigest())
        dest = self.temp / "r00-artifacts" / self.route
        self.assertEqual((dest / "debug/TEST-safe.xml").read_bytes(), self.xml)
        self.assertEqual(json.loads((dest / "R00-EVIDENCE-MANIFEST.json").read_text()), result)

    def test_all_three_json_routes(self):
        docs = {
            "NPM_LOCK_METADATA_ONLY": {"componentCount": 1, "components": [{"name": "synthetic"}]},
            "LOCAL_SOURCE_INPUTS_ONLY": {"decision": "HOLD", "artifact": None, "inputs": {"synthetic": {}}},
            "NATIVE_DIAGNOSTIC_MODULE_GRAPH_ONLY": {"graphs": {"releaseRuntimeClasspath": ["a:b:1"], "debugRuntimeClasspath": ["a:b:1"]}},
        }
        for name, (area, relative, kind) in g.POLICY.items():
            if area != "temp":
                continue
            (self.temp / relative).write_text(json.dumps(dict(docs[kind], schemaVersion=1, scope=kind, releaseAuthorization=False)))
            self.assertEqual(self.stage(name)["artifact"], name)

    def test_missing_reports(self):
        self.rejected()

    def test_apk_with_valid_report(self):
        self.put("TEST-safe.xml", self.xml)
        self.put("app.apk", b"PK\x03\x04")
        self.rejected()

    def test_disguised_binary(self):
        self.put("TEST-bad.xml", b"PK\x03\x04\x00")
        self.rejected()

    def test_symlink_file(self):
        target = self.base / "outside.xml"
        target.write_bytes(self.xml)
        (self.report / "TEST-link.xml").symlink_to(target)
        self.rejected()

    def test_symlink_directory(self):
        (self.report / "linked").symlink_to(self.base, target_is_directory=True)
        self.rejected()

    def test_hardlink(self):
        target = self.base / "outside.xml"
        target.write_bytes(self.xml)
        os.link(target, self.report / "TEST-hard.xml")
        self.rejected()

    def test_secret_pattern(self):
        self.put("TEST-secret.xml", b'<testsuite name="synthetic"><system-out>password=synthetic1234</system-out></testsuite>')
        self.rejected()

    def test_encoded_secret_pattern(self):
        self.put("TEST-secret.xml", b'<testsuite name="synthetic"><system-out>pass&#119;ord=synthetic1234</system-out></testsuite>')
        self.rejected()

    def test_dtd(self):
        self.put("TEST-dtd.xml", b'<!DOCTYPE testsuite [<!ENTITY x "synthetic">]><testsuite name="&x;"/>')
        self.rejected()

    def test_hidden(self):
        self.put(".hidden/TEST-safe.xml", self.xml)
        self.rejected()

    def test_oversize(self):
        self.put("TEST-big.xml", b"x" * (g.MAX_FILE + 1))
        self.rejected()

    def test_unknown_route(self):
        with self.assertRaises(ValueError):
            self.stage("../unknown")

    def test_stage_reuse(self):
        self.put("TEST-safe.xml", self.xml)
        self.stage()
        with self.assertRaises(FileExistsError):
            self.stage()

    def test_duplicate_json_and_release_authorization(self):
        for raw in (b'{"schemaVersion":1,"schemaVersion":1}', b'{"schemaVersion":1,"scope":"NPM_LOCK_METADATA_ONLY","releaseAuthorization":true,"componentCount":1,"components":[{}]}'):
            with self.assertRaises(ValueError):
                g.validate(raw, "NPM_LOCK_METADATA_ONLY")

if __name__ == "__main__":
    unittest.main()
