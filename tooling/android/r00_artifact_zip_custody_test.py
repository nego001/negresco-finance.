"""Synthetic ZIP and custody-anchor tests; no GitHub, network, build or production data."""
import hashlib
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
import warnings
import zipfile
import r00_artifact_guard as g
import r00_artifact_recipient as r
import r00_artifact_zip_custody as z

class ZipCustodyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        workspace, scratch = self.root / "workspace", self.root / "temp"
        workspace.mkdir()
        scratch.mkdir()
        route = "expo-native-synthetic-test-reports"
        source = workspace / g.POLICY[route][1]
        source.mkdir(parents=True)
        (source / "TEST-safe.xml").write_text('<testsuite name="synthetic"><testcase name="safe"/></testsuite>')
        g.stage(route, workspace, scratch)
        staged = scratch / "r00-artifacts" / route
        self.members = [(p.name, p.read_bytes()) for p in sorted(staged.iterdir())]
        self.expected = dict(repository=z.REPOSITORY, runId=123, runAttempt=1, artifactId=456,
                             headSha="a"*40, route=route)
        self.archive = self.root / "evidence.zip"
        self.anchor = self.root / "anchor.json"
        self.make_zip()
        self.make_anchor()

    def make_zip(self, extras=(), members=None, compression=zipfile.ZIP_DEFLATED):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with zipfile.ZipFile(self.archive, "w", compression=compression) as archive:
                for name, raw in (self.members if members is None else members):
                    archive.writestr(name, raw)
                for name, raw in extras:
                    archive.writestr(name, raw)

    def make_anchor(self, **changes):
        original = dict(self.members)[r.MANIFEST]
        doc = dict(self.expected, schemaVersion=1, scope="R00_EXTERNAL_CUSTODY_ANCHOR_ONLY",
                   releaseAuthorization=False, archiveSha256=z.digest(self.archive.read_bytes()),
                   manifestSha256=z.digest(original))
        doc.update(changes)
        self.anchor.write_text(json.dumps(doc))
        self.trusted = z.digest(self.anchor.read_bytes())

    def verify(self, **changes):
        return z.verify_zip(self.archive, self.anchor, changes.pop("trusted", self.trusted),
                            dict(self.expected, **changes))

    def reject(self, **changes):
        with self.assertRaises((ValueError, OSError, zipfile.BadZipFile)):
            self.verify(**changes)

    def malicious(self, extras):
        self.make_zip(extras=extras)
        self.make_anchor()
        self.reject()

    def test_valid(self):
        result = self.verify()
        self.assertEqual(result["verifiedFiles"], 1)
        self.assertEqual(result["identity"], self.expected)
        self.assertFalse(result["githubProvenanceVerified"])
        self.assertFalse(result["releaseAuthorization"])

    def test_stored_valid(self):
        self.make_zip(compression=zipfile.ZIP_STORED)
        self.make_anchor()
        self.assertEqual(self.verify()["decision"], "HOLD")

    def test_traversal(self):
        self.malicious([("../TEST-out.xml", b"<testsuite/>")])
        self.assertFalse((self.root / "TEST-out.xml").exists())

    def test_absolute(self):
        self.malicious([("/TEST-out.xml", b"<testsuite/>")])

    def test_backslash(self):
        self.malicious([("nested\\TEST-out.xml", b"<testsuite/>")])

    def test_duplicate(self):
        self.malicious([("TEST-safe.xml", b"<testsuite/>")])

    def test_case_collision(self):
        self.malicious([("TEST-SAFE.xml", b"<testsuite/>")])

    def test_implicit_directory_collision(self):
        self.malicious([("Nested/TEST-a.xml", b"<testsuite/>"), ("nested/TEST-b.xml", b"<testsuite/>")])

    def test_symlink(self):
        info = zipfile.ZipInfo("TEST-link.xml")
        info.create_system = 3
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        self.malicious([(info, b"../outside")])

    def test_extra_apk(self):
        self.malicious([("app.apk", b"PK\x03\x04")])

    def test_extra_xml(self):
        self.malicious([("TEST-extra.xml", b"<testsuite/>")])

    def test_empty_directory(self):
        self.malicious([("empty/", b"")])

    def test_ratio_limit(self):
        self.malicious([("TEST-bomb.xml", b"x" * (1024 * 1024))])

    def test_member_limit(self):
        self.malicious([("TEST-large.xml", b"x" * (g.MAX_FILE + 1))])

    def test_archive_change(self):
        self.archive.write_bytes(self.archive.read_bytes() + b"extra")
        self.reject()

    def test_wrong_anchor(self):
        self.reject(trusted="0"*64)

    def test_wrong_run(self):
        self.reject(runId=999)

    def test_wrong_attempt(self):
        self.reject(runAttempt=2)

    def test_wrong_artifact(self):
        self.reject(artifactId=999)

    def test_wrong_commit(self):
        self.reject(headSha="b"*40)

    def test_wrong_route(self):
        self.reject(route="sqlcipher-emulator-test-reports")

    def test_release_claim(self):
        self.make_anchor(releaseAuthorization=True)
        self.reject()

    def test_wrong_manifest_anchor(self):
        self.make_anchor(manifestSha256="0"*64)
        self.reject()

    def test_payload_changed_with_new_archive_hash(self):
        self.make_zip(members=[(name, b"<testsuite/>" if name == "TEST-safe.xml" else raw) for name, raw in self.members])
        self.make_anchor()
        self.reject()

    def test_symlink_archive(self):
        original = self.root / "original.zip"
        self.archive.rename(original)
        self.archive.symlink_to(original)
        self.reject()

if __name__ == "__main__":
    unittest.main()
