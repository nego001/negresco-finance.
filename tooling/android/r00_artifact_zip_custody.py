"""Offline bounded ZIP verification; no network and no release authorization."""
import hashlib
import hmac
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET

import r00_artifact_guard as policy
import r00_artifact_recipient as recipient

REPOSITORY = "nego001/negresco-finance."
MAX_ZIP = 40 * 1024 * 1024
MAX_ANCHOR = 16 * 1024
MAX_RATIO = 200
IDENTITY_FIELDS = {"repository", "runId", "runAttempt", "artifactId", "headSha", "route"}
ANCHOR_FIELDS = IDENTITY_FIELDS | {"schemaVersion", "scope", "archiveSha256", "manifestSha256", "releaseAuthorization"}
HEX40 = re.compile(r"[0-9a-f]{40}\Z")

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def checked_digest(value):
    require(isinstance(value, str) and recipient.SHA256.fullmatch(value), "invalid SHA-256")
    return value

def read_bounded(path, limit):
    path = Path(path)
    require(path.is_absolute() and path.resolve(strict=True) == path, "unsafe input path")
    before = path.lstat()
    require(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and 0 < before.st_size <= limit,
            "invalid input file")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        opened = os.fstat(stream.fileno())
        require(stat.S_ISREG(opened.st_mode) and opened.st_nlink == 1
                and (opened.st_dev, opened.st_ino) == (before.st_dev, before.st_ino), "input changed")
        data = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
        require(len(data) == before.st_size == after.st_size and len(data) <= limit
                and before.st_mtime_ns == after.st_mtime_ns and before.st_ctime_ns == after.st_ctime_ns
                and after.st_nlink == 1, "input changed during read")
    return data

def check_identity(identity):
    require(isinstance(identity, dict) and set(identity) == IDENTITY_FIELDS, "invalid identity")
    require(identity["repository"] == REPOSITORY, "wrong repository")
    for field in ("runId", "runAttempt", "artifactId"):
        require(type(identity[field]) is int and 0 < identity[field] <= 2**63 - 1, "invalid numeric identity")
    require(isinstance(identity["headSha"], str) and HEX40.fullmatch(identity["headSha"]), "invalid commit identity")
    require(isinstance(identity["route"], str) and identity["route"] in policy.POLICY, "unknown evidence route")

def load_anchor(path, trusted_sha, expected):
    check_identity(expected)
    checked_digest(trusted_sha)
    raw = read_bounded(path, MAX_ANCHOR)
    require(hmac.compare_digest(digest(raw), trusted_sha), "anchor digest mismatch")
    doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                     parse_constant=policy.nonfinite)
    require(isinstance(doc, dict) and set(doc) == ANCHOR_FIELDS, "invalid anchor schema")
    require(type(doc["schemaVersion"]) is int and doc["schemaVersion"] == 1
            and doc["scope"] == "R00_EXTERNAL_CUSTODY_ANCHOR_ONLY"
            and doc["releaseAuthorization"] is False, "invalid anchor authorization")
    actual = {field: doc[field] for field in IDENTITY_FIELDS}
    check_identity(actual)
    require(actual == expected, "identity mismatch")
    checked_digest(doc["archiveSha256"])
    checked_digest(doc["manifestSha256"])
    return doc

def inspect_zip(archive):
    """Validate central directory before materializing any member."""
    records, folded, explicit_dirs, file_names = [], {}, set(), set()
    total = 0
    infos = archive.infolist()
    require(0 < len(infos) <= policy.MAX_ENTRIES + 1, "archive entry limit")
    for item in infos:
        raw = item.orig_filename
        require(raw == item.filename and "\x00" not in raw, "truncated filename")
        is_dir = item.is_dir()
        name = recipient.safe_path(raw[:-1] if is_dir else raw)
        require(name.casefold() not in folded, "duplicate or case collision")
        folded[name.casefold()] = name
        require(not item.flag_bits & (1 | 64), "encrypted archive member")
        require(item.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), "unsupported compression")
        mode = item.external_attr >> 16
        require(stat.S_IFMT(mode) in (0, stat.S_IFDIR if is_dir else stat.S_IFREG), "nonregular archive member")
        require(not item.external_attr & 0x400, "reparse point")
        if is_dir:
            require(item.file_size == 0 and len(PurePosixPath(name).parts) <= policy.MAX_DEPTH, "invalid directory")
            explicit_dirs.add(name)
            continue
        limit = recipient.MAX_MANIFEST if name == recipient.MANIFEST else policy.MAX_FILE
        require(0 < item.file_size <= limit and 0 < item.compress_size <= MAX_ZIP, "member size limit")
        require(item.file_size <= MAX_RATIO * item.compress_size, "compression ratio limit")
        total += item.file_size
        require(total <= policy.MAX_TOTAL + recipient.MAX_MANIFEST, "aggregate expansion limit")
        file_names.add(name)
        records.append((name, item))
        require(len(records) <= policy.MAX_FILES + 1, "file count limit")
    require(recipient.MANIFEST in file_names and len(records) >= 2, "missing evidence or manifest")
    inferred_dirs = {p.as_posix() for name in file_names for p in PurePosixPath(name).parents if p.as_posix() != "."}
    require(not file_names & inferred_dirs and explicit_dirs <= inferred_dirs, "file/directory conflict or empty directory")
    require(len(file_names | inferred_dirs) <= policy.MAX_ENTRIES + 1, "expanded entry limit")
    all_names = file_names | inferred_dirs
    require(len({n.casefold() for n in all_names}) == len(all_names), "implicit directory case collision")
    return records

def verify_zip(archive_path, anchor_path, trusted_anchor_sha256, expected):
    anchor = load_anchor(anchor_path, trusted_anchor_sha256, expected)
    raw = read_bounded(archive_path, MAX_ZIP)
    require(hmac.compare_digest(digest(raw), anchor["archiveSha256"]), "archive digest mismatch")
    require(raw.startswith(b"PK\x03\x04"), "invalid ZIP signature")
    with zipfile.ZipFile(io.BytesIO(raw), "r") as archive:
        records = inspect_zip(archive)
        # Private disposable directory. No extract/extractall and no caller output path.
        with tempfile.TemporaryDirectory(prefix="r00-verified-zip-") as temp:
            root = Path(temp).resolve()
            actual_total = 0
            for name, item in records:
                with archive.open(item, "r") as stream:
                    content = stream.read(item.file_size + 1)
                    require(len(content) == item.file_size and not stream.read(1), "member expansion mismatch")
                actual_total += len(content)
                require(actual_total <= policy.MAX_TOTAL + recipient.MAX_MANIFEST, "actual expansion limit")
                target = root / name
                require(target.is_relative_to(root), "destination escape")
                policy.write_new(target, content)
            verified = recipient.verify(expected["route"], root, anchor["manifestSha256"])
    return {"schemaVersion": 1, "scope": "R00_OFFLINE_ZIP_CUSTODY_CHECK_ONLY",
            "identity": dict(expected), "anchorSha256": trusted_anchor_sha256,
            "archiveSha256": anchor["archiveSha256"], "manifestSha256": anchor["manifestSha256"],
            "verifiedFiles": verified["verifiedFiles"], "totalBytes": verified["totalBytes"],
            "identitySource": "CALLER_EXPECTATION_AND_EXTERNAL_DIGEST_ONLY",
            "githubProvenanceVerified": False, "releaseAuthorization": False, "decision": "HOLD"}

def main():
    try:
        require(len(sys.argv) == 9, "expected ZIP, anchor, trusted digest, run ID, attempt, artifact ID, head SHA, route")
        expected = dict(repository=REPOSITORY, runId=int(sys.argv[4]), runAttempt=int(sys.argv[5]),
                        artifactId=int(sys.argv[6]), headSha=sys.argv[7], route=sys.argv[8])
        result = verify_zip(sys.argv[1], sys.argv[2], sys.argv[3], expected)
        print(json.dumps(result, sort_keys=True))
        return 0
    except (OSError, ValueError, UnicodeError, ET.ParseError, KeyError, TypeError, RecursionError,
            zipfile.BadZipFile, zipfile.LargeZipFile, RuntimeError, NotImplementedError):
        print("BLOCK: R00 offline ZIP custody check rejected", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
