"""Offline Android APK signature/identity inspection. No release authorization."""
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

PACKAGE = "com.negresco.finance"
VERSION = "3.1.3"
VERSION_CODE = "34"
MAX_BYTES = 1_073_741_824

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def sha(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None

def parse_signature(output, pin):
    require(sha(pin), "independent certificate SHA-256 pin required")
    require(re.search(r"(?m)^Verifies\s*$", output), "missing signature verification")
    require(re.search(r"(?m)^Verified using v[23](?:\.\d+)? scheme \([^\n]*\): true\s*$", output),
            "no verified modern APK signature")
    require(re.findall(r"(?m)^Number of signers: (\d+)\s*$", output) == ["1"], "unexpected signer count")
    certs = re.findall(r"(?mi)^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})\s*$", output)
    require(len(certs) == 1 and certs[0].lower() == pin, "certificate pin mismatch")

def parse_identity(output):
    package_lines = [line for line in output.splitlines() if line.startswith("package:")]
    require(len(package_lines) == 1, "missing or duplicate package identity")
    fields = re.findall(r"\b(name|versionCode|versionName)='([^']*)'", package_lines[0])
    require(len(fields) == 3 and dict(fields) == {
        "name": PACKAGE, "versionCode": VERSION_CODE, "versionName": VERSION}, "identity mismatch")
    require(not re.search(r"(?m)^application-debuggable(?:\s|$)", output), "debuggable APK")

def sdk_tool(build_tools, name):
    path = pathlib.Path(build_tools) / name
    if os.name == "nt":
        path = path.with_suffix(".bat" if name == "apksigner" else ".exe")
    require(path.is_file(), "required Android SDK tool missing")
    return path.resolve()

def run_tool(tool, args):
    # Tools and SDK/JDK environment must be trusted by the operator.
    result = subprocess.run([str(tool), *map(str, args)], capture_output=True,
                            text=True, timeout=90, check=False)
    require(result.returncode == 0, "Android SDK tool rejected artifact")
    require(len(result.stdout) + len(result.stderr) <= 2_000_000, "unexpected tool output")
    return result.stdout

def inspect_zip(path):
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        names = [e.filename for e in entries]
        require(0 < len(names) <= 100_000 and len(set(names)) == len(names), "invalid ZIP inventory")
        require("AndroidManifest.xml" in names and "classes.dex" in names, "missing APK entries")
        require(not any(n.startswith("/") or "\\" in n or ".." in n.split("/") for n in names),
                "unsafe APK paths")
        require(not any(e.flag_bits & 1 for e in entries), "encrypted ZIP entry")

def inspect(artifact, expected_sha, pin, build_tools):
    require(sha(expected_sha) and sha(pin), "trusted artifact and certificate digests required")
    source = pathlib.Path(artifact)
    require(source.is_file() and not source.is_symlink() and source.suffix == ".apk", "invalid artifact")
    signer = sdk_tool(build_tools, "apksigner")
    aapt = sdk_tool(build_tools, "aapt")
    # Verify a private bounded snapshot, not a mutable path between tool calls.
    with tempfile.TemporaryDirectory(prefix="negresco-m218-") as directory:
        copy = pathlib.Path(directory) / "candidate.apk"
        digest = hashlib.sha256()
        total = 0
        with source.open("rb") as stream, copy.open("xb") as target:
            while chunk := stream.read(1024 * 1024):
                total += len(chunk)
                require(total <= MAX_BYTES, "artifact too large")
                digest.update(chunk)
                target.write(chunk)
        require(total > 0 and digest.hexdigest() == expected_sha, "artifact digest mismatch")
        inspect_zip(copy)
        parse_signature(run_tool(signer, ["verify", "--verbose", "--print-certs", copy]), pin)
        parse_identity(run_tool(aapt, ["dump", "badging", copy]))
        return {"decision": "HOLD", "releaseAuthorization": False,
                "artifactSha256": expected_sha, "signatureAndIdentity": "MATCHED_OFFLINE",
                "blockers": ["BUILD_PROVENANCE_UNVERIFIED", "PHYSICAL_QUALIFICATION_REQUIRED",
                             "PRODUCTION_GATES_HOLD"]}

def main():
    try:
        require(len(sys.argv) == 5, "expected APK, artifact SHA-256, certificate SHA-256 and SDK build-tools directory")
        print(json.dumps(inspect(*sys.argv[1:]), sort_keys=True))
        return 0
    except (ValueError, OSError, zipfile.BadZipFile, subprocess.SubprocessError):
        print("BLOCK: APK signature, structure or identity verification incomplete", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
