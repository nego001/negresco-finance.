"""Offline Gradle byte verifier. Never executes or authorizes artifacts."""
import argparse
import hashlib
import hmac
import json
import os
import re
import stat
from pathlib import Path

PINS = {
    "8.10.2": "31c55713e40233a8303827ceb42ca48a47267a0ad4bab9177123121e71524c26",
    "8.11.1": "f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6",
}
WRAPPER = "2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046"
SOURCE = "https://gradle.org/release-checksums/"


def read_checked(path, limit, collect=False):
    # Trusted private staging directory required; refuse unsupported platforms.
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    fd = os.open(path, flags)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or not 0 < before.st_size <= limit:
            raise ValueError("invalid file type or size")
        digest = hashlib.sha256()
        data = bytearray()
        total = 0
        while chunk := stream.read(1024 * 1024):
            total += len(chunk)
            if total > limit:
                raise ValueError("file exceeds size limit")
            digest.update(chunk)
            if collect:
                data.extend(chunk)
        after = os.fstat(stream.fileno())
        fields = lambda s: (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
        if fields(before) != fields(after) or total != before.st_size:
            raise ValueError("file changed during read")
        if fields(after) != fields(os.stat(path, follow_symlinks=False)):
            raise ValueError("file replaced during read")
        return digest.hexdigest(), bytes(data)


def verify_digest(path, expected, limit):
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("invalid expected SHA-256")
    actual, _ = read_checked(path, limit)
    if not hmac.compare_digest(actual, expected):
        raise ValueError("SHA-256 mismatch")
    return actual


def verify_properties(raw, version, expected):
    # Strict subset of Java properties: no escaped keys, continuations or duplicates.
    allowed = {"distributionBase", "distributionPath", "distributionUrl",
               "distributionSha256Sum", "networkTimeout", "validateDistributionUrl",
               "zipStoreBase", "zipStorePath"}
    values = {}
    normalized = raw.decode("ascii").replace("\r\n", "\n")
    if re.search(r"[^\x20-\x7e\n]", normalized):
        raise ValueError("unsupported control character")
    for line in normalized.split("\n"):
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or key not in allowed or key in values:
            raise ValueError("unsupported or duplicate wrapper property")
        if not re.fullmatch(r"[A-Za-z0-9_./:\\-]+", value) or value.endswith("\\"):
            raise ValueError("unsupported wrapper property value")
        values[key] = value
    url = f"https://services.gradle.org/distributions/gradle-{version}-bin.zip"
    required = {"distributionUrl": url.replace(":", "\\:"),
                "distributionSha256Sum": expected, "distributionBase": "GRADLE_USER_HOME",
                "distributionPath": "wrapper/dists", "zipStoreBase": "GRADLE_USER_HOME",
                "zipStorePath": "wrapper/dists", "validateDistributionUrl": "true"}
    if any(values.get(k) != v for k, v in required.items()):
        raise ValueError("wrapper configuration not pinned")
    if "networkTimeout" in values and not re.fullmatch(r"[1-9][0-9]{0,5}", values["networkTimeout"]):
        raise ValueError("invalid networkTimeout")


def qualify(version, archive, jar, properties):
    expected = PINS[version]
    results = {}
    for label, path, digest, limit in (("archive", archive, expected, 512 * 1024**2),
                                       ("wrapperJar", jar, WRAPPER, 4 * 1024**2)):
        try:
            results[label] = {"passed": True, "sha256": verify_digest(path, digest, limit)}
        except (OSError, ValueError, AttributeError) as exc:
            results[label] = {"passed": False, "reason": str(exc)}
    try:
        digest, raw = read_checked(properties, 16 * 1024, collect=True)
        verify_properties(raw, version, expected)
        results["properties"] = {"passed": True, "sha256": digest}
    except (OSError, ValueError, AttributeError) as exc:
        results["properties"] = {"passed": False, "reason": str(exc)}
    return {"version": version, "source": SOURCE, "checks": results,
            "byteChecksPassed": all(row["passed"] for row in results.values()),
            "executionAuthorized": False, "releaseAuthorization": False, "decision": "HOLD"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True, choices=PINS)
    for name in ("archive", "jar", "properties"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    report = qualify(args.version, args.archive, args.jar, args.properties)
    print(json.dumps(report, indent=2))
    return 0 if report["byteChecksPassed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
