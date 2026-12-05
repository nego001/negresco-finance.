"""Offline recipient verification. A trusted out-of-band manifest digest is mandatory."""
import hashlib
import hmac
import json
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import xml.etree.ElementTree as ET
import r00_artifact_guard as policy

MANIFEST = "R00-EVIDENCE-MANIFEST.json"
SHA256 = re.compile(r"[0-9a-f]{64}\Z")
MAX_MANIFEST = 256 * 1024

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def safe_path(value):
    require(isinstance(value, str) and 0 < len(value) <= 1024, "invalid manifest path")
    parts = value.split("/")
    require(len(parts) <= policy.MAX_DEPTH + 1, "path depth limit")
    for part in parts:
        policy.component(part)
    require(PurePosixPath(value).as_posix() == value, "noncanonical path")
    return value

def inventory(root):
    files, directories, folded = {}, set(), set()
    pending = [(root, 0)]
    entries = 0
    while pending:
        parent, depth = pending.pop()
        require(depth <= policy.MAX_DEPTH, "directory depth limit")
        policy.real_dir(parent)
        for child in parent.iterdir():
            entries += 1
            require(entries <= policy.MAX_ENTRIES + 1, "entry limit")
            relative = safe_path(child.relative_to(root).as_posix())
            require(relative.casefold() not in folded, "case collision")
            folded.add(relative.casefold())
            mode = child.lstat().st_mode
            if stat.S_ISDIR(mode):
                directories.add(relative)
                pending.append((child, depth + 1))
            elif stat.S_ISREG(mode):
                require(child.lstat().st_nlink == 1, "hardlinked evidence")
                files[relative] = child
                require(len(files) <= policy.MAX_FILES + 1, "file count limit")
            else:
                raise ValueError("nonregular evidence entry")
    return files, directories

def verify(route, directory, expected_manifest_sha256):
    require(route in policy.POLICY, "unknown evidence route")
    require(isinstance(expected_manifest_sha256, str) and SHA256.fullmatch(expected_manifest_sha256),
            "trusted manifest SHA-256 required")
    root = policy.real_dir(Path(directory))
    files, directories = inventory(root)
    require(MANIFEST in files, "manifest missing")
    raw = policy.read_regular(files.pop(MANIFEST))
    require(len(raw) <= MAX_MANIFEST, "manifest size limit")
    require(hmac.compare_digest(digest(raw), expected_manifest_sha256), "manifest digest mismatch")
    manifest = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                          parse_constant=policy.nonfinite)
    require(isinstance(manifest, dict) and set(manifest) == {
        "schemaVersion", "scope", "releaseAuthorization", "artifact", "files", "totalBytes"
    }, "unexpected manifest envelope")
    require(type(manifest["schemaVersion"]) is int and manifest["schemaVersion"] == 1
            and manifest["scope"] == "R00_EVIDENCE_STAGING_ONLY"
            and manifest["releaseAuthorization"] is False and manifest["artifact"] == route,
            "invalid manifest identity")
    records = manifest["files"]
    require(isinstance(records, list) and 0 < len(records) <= policy.MAX_FILES, "invalid file inventory")
    _, source, kind = policy.POLICY[route]
    expected, parent_dirs = {}, set()
    total = 0
    for record in records:
        require(isinstance(record, dict) and set(record) == {"path", "bytes", "sha256"}, "invalid record")
        name = safe_path(record["path"])
        require(name.casefold() != MANIFEST.casefold() and name not in expected, "duplicate or reserved path")
        require(type(record["bytes"]) is int and 0 < record["bytes"] <= policy.MAX_FILE, "invalid byte count")
        require(isinstance(record["sha256"], str) and SHA256.fullmatch(record["sha256"]), "invalid content digest")
        if kind == "junit":
            require(policy.SAFE_JUNIT.fullmatch(PurePosixPath(name).name), "unexpected JUnit name")
        else:
            require(name == Path(source).name, "unexpected JSON evidence name")
        expected[name] = record
        parent_dirs.update(p.as_posix() for p in PurePosixPath(name).parents if p.as_posix() != ".")
        total += record["bytes"]
        require(total <= policy.MAX_TOTAL, "aggregate size limit")
    require(type(manifest["totalBytes"]) is int and manifest["totalBytes"] == total, "aggregate byte mismatch")
    require(kind == "junit" or len(expected) == 1, "invalid JSON file count")
    require(set(expected) == set(files) and parent_dirs == directories, "missing or extra evidence entries")
    for name, record in expected.items():
        content = policy.read_regular(files[name])
        require(len(content) == record["bytes"] and hmac.compare_digest(digest(content), record["sha256"]),
                "evidence digest or size mismatch")
        policy.validate(content, kind)
    require(policy.read_regular(root / MANIFEST) == raw, "manifest changed during verification")
    final_files, final_dirs = inventory(root)
    require(set(final_files) == set(expected) | {MANIFEST} and final_dirs == directories,
            "evidence inventory changed during verification")
    return {"schemaVersion": 1, "scope": "R00_RECIPIENT_VERIFICATION_ONLY",
            "artifact": route, "manifestSha256": expected_manifest_sha256,
            "verifiedFiles": len(expected), "totalBytes": total, "releaseAuthorization": False,
            "decision": "HOLD"}

def main():
    try:
        require(len(sys.argv) == 4, "expected route, absolute directory and trusted manifest digest")
        result = verify(sys.argv[1], sys.argv[2], sys.argv[3])
        print(json.dumps(result, sort_keys=True))
        return 0
    except (OSError, ValueError, UnicodeError, ET.ParseError, KeyError, RecursionError):
        print("BLOCK: R00 recipient verification rejected", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
