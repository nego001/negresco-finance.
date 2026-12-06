import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import r00_runtime_integrity as engine


class IntegrityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.archive = self.root / "dist.zip"
        self.jar = self.root / "wrapper.jar"
        self.props = self.root / "wrapper.properties"
        self.archive.write_bytes(b"synthetic archive")
        self.jar.write_bytes(b"synthetic jar")
        self.expected = hashlib.sha256(self.archive.read_bytes()).hexdigest()
        self.jar_hash = hashlib.sha256(self.jar.read_bytes()).hexdigest()
        self.config = ("distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\n"
                       "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.10.2-bin.zip\n"
                       f"distributionSha256Sum={self.expected}\nvalidateDistributionUrl=true\n"
                       "zipStoreBase=GRADLE_USER_HOME\nzipStorePath=wrapper/dists\nnetworkTimeout=10000\n")
        self.props.write_text(self.config, encoding="ascii")

    def report(self):
        with patch.dict(engine.PINS, {"8.10.2": self.expected}), patch.object(engine, "WRAPPER", self.jar_hash):
            return engine.qualify("8.10.2", self.archive, self.jar, self.props)

    def test_matching_synthetic_bytes_never_authorize(self):
        result = self.report()
        self.assertTrue(result["byteChecksPassed"])
        self.assertFalse(result["executionAuthorized"])
        self.assertFalse(result["releaseAuthorization"])
        self.assertEqual(result["decision"], "HOLD")

    def test_archive_modified(self):
        self.archive.write_bytes(b"modified")
        self.assertFalse(self.report()["checks"]["archive"]["passed"])

    def test_jar_modified(self):
        self.jar.write_bytes(b"modified")
        self.assertFalse(self.report()["checks"]["wrapperJar"]["passed"])

    def test_missing_file(self):
        self.jar.unlink()
        self.assertFalse(self.report()["byteChecksPassed"])

    def test_symlink(self):
        target = self.root / "target"
        self.jar.rename(target)
        self.jar.symlink_to(target)
        self.assertFalse(self.report()["checks"]["wrapperJar"]["passed"])

    def test_fifo(self):
        self.jar.unlink()
        os.mkfifo(self.jar)
        self.assertFalse(self.report()["checks"]["wrapperJar"]["passed"])

    def test_empty(self):
        self.jar.write_bytes(b"")
        self.assertFalse(self.report()["byteChecksPassed"])

    def test_size_limit(self):
        with self.assertRaises(ValueError):
            engine.verify_digest(self.archive, self.expected, 1)

    def test_invalid_hash(self):
        with self.assertRaises(ValueError):
            engine.verify_digest(self.archive, "invalid", 100)

    def test_properties_tampering(self):
        variants = [self.config.replace("services.gradle.org", "evil.invalid"),
                    self.config.replace(self.expected, "0" * 64),
                    self.config.replace("validateDistributionUrl=true", "validateDistributionUrl=false"),
                    self.config + "distributionUrl=https\\://evil.invalid\n",
                    self.config + "distribution\\u0055rl=evil\n",
                    self.config.replace("wrapper/dists", "../outside"),
                    self.config.replace("networkTimeout=10000", "networkTimeout=10000\\"),
                    self.config + "unknown=value\n",
                    self.config + "#comment\rdistributionUrl=evil\n",
                    self.config.replace("-bin.zip", "-all.zip"),
                    self.config.replace("gradle-8.10.2", "gradle-8.11.1")]
        for value in variants:
            with self.subTest(value=value):
                self.props.write_text(value, encoding="ascii")
                self.assertFalse(self.report()["checks"]["properties"]["passed"])

    def test_real_pins_reject_synthetic_bytes(self):
        result = engine.qualify("8.10.2", self.archive, self.jar, self.props)
        self.assertFalse(result["byteChecksPassed"])
        self.assertFalse(result["executionAuthorized"])


if __name__ == "__main__":
    unittest.main()
