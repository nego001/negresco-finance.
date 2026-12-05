"""Offline Ed25519 custody authentication with caller-pinned trust and replay fence."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
import xml.etree.ElementTree as ET

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody

OPENSSL = "/usr/bin/openssl"
DOMAIN = b"NEGRESCO-FINANCE/R00/CUSTODY/V1\x00"
ED25519_SPKI = bytes.fromhex("302a300506032b6570032100")
MAX_ENVELOPE = 16384
MAX_LIFETIME = 900
MAX_CLOCK_SKEW = 30
FIELDS = custody.IDENTITY_FIELDS | {
    "schemaVersion", "scope", "algorithm", "keySha256", "anchorSha256",
    "challenge", "issuedAt", "expiresAt", "releaseAuthorization"
}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def check_hex(value):
    return custody.checked_digest(value)

def parse_envelope(raw, expected, key_sha, challenge, now):
    custody.check_identity(expected)
    check_hex(key_sha)
    check_hex(challenge)
    require(type(now) is int and now > 0, "invalid trusted clock")
    doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                     parse_constant=policy.nonfinite)
    require(isinstance(doc, dict) and set(doc) == FIELDS, "invalid signed envelope schema")
    require(type(doc["schemaVersion"]) is int and doc["schemaVersion"] == 1
            and doc["scope"] == "R00_SIGNED_CUSTODY_ONLY"
            and doc["algorithm"] == "Ed25519" and doc["releaseAuthorization"] is False,
            "invalid signed envelope authorization")
    actual = {field: doc[field] for field in custody.IDENTITY_FIELDS}
    custody.check_identity(actual)
    require(actual == expected, "signed identity mismatch")
    require(hmac.compare_digest(check_hex(doc["keySha256"]), key_sha), "signer pin mismatch")
    require(hmac.compare_digest(check_hex(doc["challenge"]), challenge), "challenge mismatch")
    check_hex(doc["anchorSha256"])
    issued, expires = doc["issuedAt"], doc["expiresAt"]
    require(type(issued) is int and type(expires) is int and issued > 0
            and 0 < expires - issued <= MAX_LIFETIME, "invalid validity interval")
    require(issued <= now + MAX_CLOCK_SKEW and now < expires, "expired or future signed envelope")
    return doc

def verify_signature(public_der, signature, raw):
    require(len(public_der) == 44 and public_der.startswith(ED25519_SPKI), "not an Ed25519 SPKI key")
    require(len(signature) == 64, "invalid Ed25519 signature length")
    # No shell, no user-controlled executable, key or message paths.
    # The system OpenSSL executable, provider modules and OS are trusted prerequisites.
    with tempfile.TemporaryDirectory(prefix="r00-signature-") as temp:
        root = Path(temp).resolve()
        key, sig, message = root / "key.der", root / "signature.bin", root / "message.bin"
        key.write_bytes(public_der)
        sig.write_bytes(signature)
        message.write_bytes(DOMAIN + raw)
        result = subprocess.run(
            [OPENSSL, "pkeyutl", "-verify", "-pubin", "-keyform", "DER",
             "-inkey", str(key), "-rawin", "-in", str(message), "-sigfile", str(sig)],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            cwd=root, env={"PATH": "/usr/bin:/bin", "LANG": "C", "OPENSSL_CONF": "/dev/null"},
            timeout=15, check=False
        )
        require(result.returncode == 0, "signature rejected")

def consume_challenge(ledger, challenge, receipt):
    # Caller provisions an owner-only ledger outside the downloaded bundle.
    # An exclusive file creation is the local one-time fence; deletion/rollback
    # of this trusted storage is not prevented by this mechanism.
    root = policy.real_dir(Path(ledger))
    info = root.lstat()
    require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700, "unsafe replay ledger")
    name = check_hex(challenge) + ".json"
    root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        opened = os.fstat(root_fd)
        require((opened.st_dev, opened.st_ino) == (info.st_dev, info.st_ino)
                and opened.st_uid == os.getuid() and stat.S_IMODE(opened.st_mode) == 0o700,
                "replay ledger changed")
        fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=root_fd)
        # A failure after exclusive creation deliberately leaves a consumed marker.
        with os.fdopen(fd, "wb") as stream:
            stream.write((json.dumps(receipt, sort_keys=True) + "\n").encode("utf-8"))
            stream.flush()
            os.fsync(stream.fileno())
        os.fsync(root_fd)
    finally:
        os.close(root_fd)

def authenticate(archive, anchor, envelope, signature, public_key, trusted_key_sha,
                 expected, challenge, ledger, *, now=None):
    check_hex(trusted_key_sha)
    check_hex(challenge)
    custody.check_identity(expected)
    raw = custody.read_bounded(envelope, MAX_ENVELOPE)
    key = custody.read_bounded(public_key, 44)
    sig = custody.read_bounded(signature, 64)
    require(hmac.compare_digest(sha(key), trusted_key_sha), "untrusted public key")
    verify_signature(key, sig, raw)
    current = int(time.time()) if now is None else now
    doc = parse_envelope(raw, expected, trusted_key_sha, challenge, current)
    result = custody.verify_zip(archive, anchor, doc["anchorSha256"], expected)
    # Check the window again after potentially expensive verification.
    parse_envelope(raw, expected, trusted_key_sha, challenge, int(time.time()) if now is None else now)
    receipt = {
        "schemaVersion": 1, "scope": "R00_AUTHENTICATED_CUSTODY_ONLY",
        "identity": dict(expected), "challenge": challenge, "keySha256": trusted_key_sha,
        "envelopeSha256": sha(raw), "anchorSha256": result["anchorSha256"],
        "archiveSha256": result["archiveSha256"], "manifestSha256": result["manifestSha256"],
        "verifiedFiles": result["verifiedFiles"], "totalBytes": result["totalBytes"],
        "signatureVerified": True, "githubProvenanceVerified": False,
        "releaseAuthorization": False, "decision": "HOLD"
    }
    consume_challenge(ledger, challenge, receipt)
    return receipt

def main():
    try:
        require(len(sys.argv) == 14, "expected ZIP, anchor, envelope, signature, public DER, trusted key SHA, challenge, ledger, run, attempt, artifact, commit, route")
        expected = dict(repository=custody.REPOSITORY, runId=int(sys.argv[9]), runAttempt=int(sys.argv[10]),
                        artifactId=int(sys.argv[11]), headSha=sys.argv[12], route=sys.argv[13])
        receipt = authenticate(*sys.argv[1:7], expected, sys.argv[7], sys.argv[8])
        print(json.dumps(receipt, sort_keys=True))
        return 0
    except (OSError, ValueError, TypeError, KeyError, UnicodeError, RecursionError, RuntimeError,
            subprocess.SubprocessError, zipfile.BadZipFile, zipfile.LargeZipFile, ET.ParseError):
        print("BLOCK: R00 authenticated custody rejected", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
