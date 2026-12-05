"""Local serialized custody registry and bound receipts; not an external rollback witness."""
from contextlib import contextmanager
import fcntl
import hmac
import os
from pathlib import Path
import stat
import tempfile
import time

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed
import r00_artifact_trust_registry as registry

CURRENT = "current-registry.json"
LOCK = "registry.lock"
LEDGER = "consumed"
JOURNAL = "pending-transaction.json"
MAX_RECEIPT = 64 * 1024

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def private_directory(path):
    root = policy.real_dir(Path(path))
    info = root.lstat()
    require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700,
            "unsafe state directory")
    return root

@contextmanager
def locked(state, *, initialize=False, allow_pending=False):
    root = private_directory(state)
    flags = os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK
    if initialize:
        flags |= os.O_CREAT
    fd = os.open(root / LOCK, flags, 0o600)
    try:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1
                and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o600,
                "unsafe state lock")
        fcntl.flock(fd, fcntl.LOCK_EX)
        current = (root / LOCK).lstat()
        require((current.st_dev, current.st_ino) == (info.st_dev, info.st_ino),
                "state lock replaced")
        require(allow_pending or not os.path.lexists(root / JOURNAL),
                "pending transaction requires reconciliation")
        yield root
    finally:
        os.close(fd)

def sync_directory(root):
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def persist(root, raw, *, initialize=False):
    target = root / CURRENT
    fd, temporary = tempfile.mkstemp(prefix=".registry-", dir=root)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        if initialize:
            # Lock held; exclusive destination creation via link then remove
            # temporary name. A crash in between fails closed on nlink != 1.
            os.link(temporary, target, follow_symlinks=False)
            os.unlink(temporary)
        else:
            os.replace(temporary, target)
        sync_directory(root)
    finally:
        if os.path.lexists(temporary):
            os.unlink(temporary)

def read_current(root, expected_pin, expected_generation, now):
    custody.checked_digest(expected_pin)
    require(type(expected_generation) is int and expected_generation >= 1, "invalid generation")
    private_directory(root / LEDGER)
    raw = custody.read_bounded(root / CURRENT, registry.MAX_REGISTRY)
    doc = registry.parse_registry(raw, expected_pin, expected_generation, now)
    require(doc["generation"] == expected_generation, "external checkpoint mismatch")
    return raw, doc

def bootstrap(state, initial_registry, trusted_pin, *, now=None):
    """Explicit genesis only; normal operations never recreate missing state."""
    current = int(time.time()) if now is None else now
    raw = custody.read_bounded(initial_registry, registry.MAX_REGISTRY)
    doc = registry.parse_registry(raw, trusted_pin, 1, current)
    require(doc["generation"] == 1, "bootstrap requires genesis")
    with locked(state, initialize=True) as root:
        require(not os.path.lexists(root / CURRENT) and not os.path.lexists(root / LEDGER),
                "state already initialized or incomplete")
        (root / LEDGER).mkdir(mode=0o700)
        sync_directory(root)
        persist(root, raw, initialize=True)
    return {"generation": 1, "registrySha256": trusted_pin, "releaseAuthorization": False}

def rotate(state, previous_pin, previous_generation, successor, successor_pin, *, now=None):
    """A separately trusted successor pin and exact prior checkpoint are mandatory."""
    current = int(time.time()) if now is None else now
    raw = custody.read_bounded(successor, registry.MAX_REGISTRY)
    with locked(state) as root:
        private_directory(root / LEDGER)
        old = custody.read_bounded(root / CURRENT, registry.MAX_REGISTRY)
        require(type(previous_generation) is int and previous_generation >= 1, "invalid prior generation")
        # verify_rotation validates historical snapshot at its issuance, including
        # its pin, and allows a valid successor after expiration of the prior one.
        doc = registry.verify_rotation(old, previous_pin, raw, successor_pin, current)
        require(doc["generation"] == previous_generation + 1, "prior checkpoint mismatch")
        persist(root, raw)
        return {"generation": doc["generation"], "registrySha256": successor_pin,
                "releaseAuthorization": False}

def authenticate(state, checkpoint_pin, checkpoint_generation, archive, anchor,
                 envelope, signature, public_key, expected, challenge, *, now=None):
    """Hold the same lock across authorization, verification and durable receipt."""
    with locked(state) as root:
        current = int(time.time()) if now is None else now
        _, doc = read_current(root, checkpoint_pin, checkpoint_generation, current)
        raw = custody.read_bounded(envelope, signed.MAX_ENVELOPE)
        key = custody.read_bounded(public_key, 44)
        sig = custody.read_bounded(signature, 64)
        key_sha = signed.sha(key)
        signed.verify_signature(key, sig, raw)
        parsed = signed.parse_envelope(raw, expected, key_sha, challenge, current)
        registry.authorize(doc, key_sha, expected, parsed, current)
        result = custody.verify_zip(archive, anchor, parsed["anchorSha256"], expected)
        final = int(time.time()) if now is None else now
        _, latest = read_current(root, checkpoint_pin, checkpoint_generation, final)
        signed.parse_envelope(raw, expected, key_sha, challenge, final)
        registry.authorize(latest, key_sha, expected, parsed, final)
        receipt = {
            "schemaVersion": 1, "scope": "R00_PERSISTENT_CUSTODY_ONLY",
            "identity": dict(expected), "challenge": challenge, "keySha256": key_sha,
            "registrySha256": checkpoint_pin, "registryGeneration": checkpoint_generation,
            "authority": "EXPERIMENTAL_CUSTODY", "envelopeSha256": signed.sha(raw),
            "anchorSha256": result["anchorSha256"], "archiveSha256": result["archiveSha256"],
            "manifestSha256": result["manifestSha256"], "verifiedFiles": result["verifiedFiles"],
            "totalBytes": result["totalBytes"], "signatureVerified": True,
            "githubProvenanceVerified": False, "externalRollbackWitnessVerified": False,
            "releaseAuthorization": False, "decision": "HOLD"
        }
        signed.consume_challenge(root / LEDGER, challenge, receipt)
        return receipt
