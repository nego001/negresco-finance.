import hashlib
import json
import pathlib
import tempfile
import unittest
import warnings
import zipfile
from unittest.mock import patch

import release_artifact_verification_m218 as v

PIN = "a" * 64
SIGNATURE = """Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): false
Number of signers: 1
Signer #1 certificate SHA-256 digest: """ + PIN + "\n"
IDENTITY = "package: name='com.negresco.finance' versionCode='34' versionName='3.1.3'\n"

class ReleaseArtifact(unittest.TestCase):
    def test_expected_identity_matches_app_config(self):
        root = pathlib.Path(__file__).resolve().parents[2]
        app = json.loads((root / "apps/mobile/app.json").read_text(encoding="utf-8"))["expo"]
        self.assertEqual(v.PACKAGE, app["android"]["package"])
        self.assertEqual(v.VERSION, app["version"])
        self.assertEqual(v.VERSION_CODE, str(app["android"]["versionCode"]))

    def test_signature_positive_and_wrong_pin(self):
        v.parse_signature(SIGNATURE, PIN)
        v.parse_signature(SIGNATURE.replace("v2 scheme (APK Signature Scheme v2): true",
                         "v3.1 scheme (APK Signature Scheme v3.1): true"), PIN)
        with self.assertRaises(ValueError):
            v.parse_signature(SIGNATURE, "b" * 64)

    def test_signature_negative_controls(self):
        for output in (
            SIGNATURE.replace("Verifies\n", ""),
            SIGNATURE.replace(": true", ": false"),
            SIGNATURE.replace("Number of signers: 1", "Number of signers: 2"),
            SIGNATURE + "Signer #2 certificate SHA-256 digest: " + PIN + "\n",
        ):
            with self.subTest(output=output), self.assertRaises(ValueError):
                v.parse_signature(output, PIN)

    def test_package_version_and_debuggable_controls(self):
        v.parse_identity(IDENTITY)
        for output in (
            IDENTITY.replace("com.negresco.finance", "com.other"),
            IDENTITY.replace("versionCode='34'", "versionCode='33'"),
            IDENTITY.replace("3.1.3", "3.1.2"),
            IDENTITY + "application-debuggable\n",
            IDENTITY + IDENTITY,
        ):
            with self.subTest(output=output), self.assertRaises(ValueError):
                v.parse_identity(output)

    def test_archive_structure(self):
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / "fixture.apk"
            for entries in (
                ["AndroidManifest.xml"],
                ["AndroidManifest.xml", "classes.dex", "../escape"],
                ["AndroidManifest.xml", "classes.dex", "classes.dex"],
            ):
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    with zipfile.ZipFile(path, "w") as z:
                        for name in entries:
                            z.writestr(name, b"synthetic")
                with self.subTest(entries=entries), self.assertRaises(ValueError):
                    v.inspect_zip(path)

    def test_mocked_sdk_integration_never_grants_release(self):
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / "fixture.apk"
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("AndroidManifest.xml", b"synthetic")
                z.writestr("classes.dex", b"synthetic")
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            with patch.object(v, "sdk_tool", side_effect=lambda _dir, name: name), \
                 patch.object(v, "run_tool", side_effect=[SIGNATURE, IDENTITY]) as runner:
                result = v.inspect(path, digest, PIN, d)
                self.assertFalse(result["releaseAuthorization"])
                self.assertEqual(result["decision"], "HOLD")
                self.assertEqual(result["signatureAndIdentity"], "MATCHED_OFFLINE")
                self.assertIn("BUILD_PROVENANCE_UNVERIFIED", result["blockers"])
                self.assertEqual(runner.call_count, 2)
                first = runner.call_args_list[0].args[1]
                second = runner.call_args_list[1].args[1]
                self.assertEqual(first[:3], ["verify", "--verbose", "--print-certs"])
                self.assertEqual(second[:2], ["dump", "badging"])
                self.assertEqual(first[-1], second[-1])
                self.assertNotEqual(first[-1], path)
            with patch.object(v, "sdk_tool", return_value="unused"), \
                 patch.object(v, "run_tool") as runner, self.assertRaises(ValueError):
                v.inspect(path, "0" * 64, PIN, d)
            runner.assert_not_called()

    def test_failed_sdk_command(self):
        import subprocess
        failure = subprocess.CompletedProcess(["test"], 1, "Verifies", "")
        with patch.object(v.subprocess, "run", return_value=failure), self.assertRaises(ValueError):
            v.run_tool("apksigner", ["verify"])

if __name__ == "__main__":
    unittest.main()
