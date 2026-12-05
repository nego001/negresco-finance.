"""Explicit reconciliation of visible local state; never restores or releases a marker."""
import json
import os
import stat
import time

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_persistent_registry as persistent
import r00_artifact_trust_registry as registry
import r00_artifact_signed_custody as signed


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def sync_existing(path, limit):
    """Flush an existing owner-only regular file, including an empty consumed marker."""
    before = path.lstat()
    require(stat.S_ISREG(before.st_mode) and before.st_nlink == 1
            and before.st_uid == os.getuid() and stat.S_IMODE(before.st_mode) == 0o600
            and before.st_size <= limit, "unsafe recovery file")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        opened = os.fstat(fd)
        require((opened.st_dev, opened.st_ino) == (before.st_dev, before.st_ino), "recovery file replaced")
        os.fsync(fd)
        after = path.lstat()
        require((after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns)
                == (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns),
                "recovery file changed")
    finally:
        os.close(fd)


def marker_status(marker, challenge):
    if not os.path.lexists(marker):
        return "ABSENT_NOT_PROOF_UNUSED"
    sync_existing(marker, persistent.MAX_RECEIPT)
    if marker.stat().st_size == 0:
        return "CONSUMED_INCOMPLETE"
    raw = custody.read_bounded(marker, persistent.MAX_RECEIPT)
    try:
        doc = json.loads(raw.decode("utf-8"), object_pairs_hook=policy.unique_pairs,
                         parse_constant=policy.nonfinite)
        require(isinstance(doc, dict) and doc.get("challenge") == challenge
                and doc.get("releaseAuthorization") is False and doc.get("decision") == "HOLD",
                "unrecognized receipt")
    except (ValueError, UnicodeError, RecursionError):
        return "CONSUMED_INCOMPLETE"
    return "CONSUMED_RECEIPT_UNAUTHENTICATED"


def reconcile(state, trusted_pin, trusted_generation, challenge, *, expected_consumed, now=None):
    """Require externally selected checkpoint and consumed expectation; never repair by rollback.

    The caller supplies independently trusted inputs. An absent marker cannot establish
    that a challenge was unused. No orphan file is removed or promoted automatically.
    """
    custody.checked_digest(trusted_pin)
    custody.checked_digest(challenge)
    require(type(expected_consumed) is bool, "explicit consumption expectation required")
    with persistent.locked(state) as root:
        current = int(time.time()) if now is None else now
        raw, _ = persistent.read_current(root, trusted_pin, trusted_generation, current)
        # Fail closed on interrupted initialization or rotation residue; operator review.
        entries = set(p.name for p in root.iterdir())
        base = {persistent.CURRENT, persistent.LOCK, persistent.LEDGER}
        require(entries in (base, base | {"recovery-policy.json", "recovery-audit"}),
                "unexpected state entries; manual review required")
        marker = root / persistent.LEDGER / (challenge + ".json")
        status = marker_status(marker, challenge)
        require(not expected_consumed or status != "ABSENT_NOT_PROOF_UNUSED", "expected consumed marker missing")
        sync_existing(root / persistent.CURRENT, registry.MAX_REGISTRY)
        persistent.sync_directory(root / persistent.LEDGER)
        persistent.sync_directory(root)
        final = int(time.time()) if now is None else now
        latest, _ = persistent.read_current(root, trusted_pin, trusted_generation, final)
        require(latest == raw, "registry changed during recovery")
        require(marker_status(marker, challenge) == status, "marker changed during recovery")
        return {"schemaVersion": 1, "scope": "R00_LOCAL_RECOVERY_ONLY", "registrySha256": signed.sha(raw),
                "registryGeneration": trusted_generation, "challenge": challenge, "markerStatus": status,
                "checkpointMatched": True, "syncCompleted": True, "receiptAuthenticated": False,
                "challengeReusable": False, "externalRollbackWitnessVerified": False,
                "releaseAuthorization": False, "decision": "HOLD"}
