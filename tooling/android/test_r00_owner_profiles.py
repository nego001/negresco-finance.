"""R00.34R fail-closed policy regression; mocks are not native isolation evidence."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import r00_authenticated_pipeline as pipeline
import r00_real_artifact_gate as gate


class NamespaceTests(unittest.TestCase):
    def check(self, profile, uid="0 1000 1\n65534 100000 1", gid=None,
              mount="1 0 0:1 / / rw - tmpfs tmpfs rw", euid=0):
        data = {"uid_map": uid, "gid_map": uid if gid is None else gid, "mountinfo": mount}
        with patch.object(pipeline.os, "geteuid", return_value=euid), patch.object(
                Path, "read_text", autospec=True, side_effect=lambda p: data[p.name]):
            pipeline.require_namespace(profile)

    def test_owner_profile(self):
        self.check("owner-rootless")

    def test_vm_profile(self):
        self.check("disposable-vm", uid="0 0 65535")

    def test_unknown_profile(self):
        with self.assertRaisesRegex(ValueError, "unknown namespace"):
            self.check("unknown")

    def test_vm_rejects_owner_map(self):
        with self.assertRaisesRegex(ValueError, "mapping"):
            self.check("disposable-vm")

    def test_owner_rejects_vm_map(self):
        with self.assertRaisesRegex(ValueError, "mapping"):
            self.check("owner-rootless", uid="0 0 65535")

    def test_owner_rejects_gid_mismatch(self):
        with self.assertRaisesRegex(ValueError, "mapping"):
            self.check("owner-rootless", gid="0 1000 1")

    def test_owner_rejects_extra_mapping(self):
        with self.assertRaisesRegex(ValueError, "mapping"):
            self.check("owner-rootless", uid="0 1000 1\n1 100001 1\n65534 100000 1")

    def test_owner_rejects_non_supervisor(self):
        with self.assertRaisesRegex(ValueError, "mapping"):
            self.check("owner-rootless", euid=65534)

    def test_shared_mount(self):
        with self.assertRaisesRegex(ValueError, "propagation"):
            self.check("owner-rootless", mount="1 0 0:1 / / rw shared:1 - tmpfs tmpfs rw")

    def test_slave_mount(self):
        with self.assertRaisesRegex(ValueError, "propagation"):
            self.check("owner-rootless", mount="1 0 0:1 / / rw master:1 - tmpfs tmpfs rw")


class StageTests(unittest.TestCase):
    good = "1 0 0:1 / /tmp/stage ro,nosuid,nodev,noexec - tmpfs tmpfs ro"

    def check(self, mount, uid=0, gid=0):
        with patch.object(Path, "read_text", return_value=mount), patch.object(
                pipeline.os, "stat", return_value=SimpleNamespace(st_uid=uid, st_gid=gid)):
            pipeline.verify_stage_mount("/tmp/stage")

    def test_readonly(self):
        self.check(self.good)

    def test_missing_mount(self):
        with self.assertRaisesRegex(ValueError, "exactly one"):
            self.check(self.good.replace("/tmp/stage", "/tmp/other"))

    def test_duplicate_mount(self):
        with self.assertRaisesRegex(ValueError, "exactly one"):
            self.check(self.good + "\n" + self.good)

    def test_missing_flags(self):
        for flag in ("ro", "nosuid", "nodev", "noexec"):
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, "mount flags"):
                self.check(self.good.replace("ro,nosuid,nodev,noexec",
                                              ",".join(x for x in ("ro","nosuid","nodev","noexec") if x != flag)))

    def test_writable_superblock(self):
        with self.assertRaisesRegex(ValueError, "superblock"):
            self.check(self.good[:-2] + "rw")

    def test_wrong_filesystem(self):
        with self.assertRaisesRegex(ValueError, "superblock"):
            self.check(self.good.replace("- tmpfs", "- ext4"))

    def test_wrong_owner(self):
        with self.assertRaisesRegex(ValueError, "owner"):
            self.check(self.good, uid=65534)


class GateTests(unittest.TestCase):
    def invoke(self, *args):
        with tempfile.TemporaryDirectory() as d:
            return subprocess.run([sys.executable, "-I", "-B", gate.__file__, d, *args],
                                  capture_output=True, text=True, timeout=10)

    def test_profile_requires_integrated(self):
        result = self.invoke("--owner-rootless")
        self.assertEqual(result.returncode, 2)
        self.assertIn("requires --integrated", result.stderr)

    def test_missing_bytes_rejects_before_integration(self):
        result = self.invoke("--integrated", "--owner-rootless")
        self.assertEqual(result.returncode, 1)
        report = json.loads(result.stdout)
        self.assertEqual(report["verifiedCount"], 0)
        self.assertEqual(report["integratedJarChecks"], {})
        self.assertEqual(report["error"], "owner integration requires all four verified artifacts")
        self.assertFalse(report["passed"] or report["executionAuthorized"] or report["releaseAuthorization"])
