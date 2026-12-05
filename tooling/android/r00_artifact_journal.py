"""Local write-ahead intent journal; external rollback protection remains required."""
import json
import os
import secrets
import time

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed
import r00_artifact_trust_registry as registry
import r00_artifact_persistent_registry as p
import r00_artifact_recovery as recovery
import r00_artifact_recovery_authority as authority
import r00_artifact_recovery_policy as enrollment

MAX_JOURNAL = 4096


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def encode(doc):
    return (json.dumps(doc, sort_keys=True) + "\n").encode("utf-8")


def checkpoint(pin, generation):
    custody.checked_digest(pin)
    require(type(generation) is int and generation >= 1, "invalid generation")
    return {"sha256": pin, "generation": generation}


def begin(root, intent):
    raw = encode(dict(intent, transactionId=secrets.token_hex(32)))
    require(len(raw) <= MAX_JOURNAL, "journal limit")
    fd = os.open(root / p.JOURNAL, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    p.sync_directory(root)


def finish(root):
    (root / p.JOURNAL).unlink()
    p.sync_directory(root)


def commit_receipt(root, challenge, receipt):
    """Internal helper; caller MUST hold the persistent lock and authorize the receipt."""
    custody.checked_digest(challenge)
    require(receipt.get("challenge") == challenge and receipt.get("releaseAuthorization") is False
            and receipt.get("decision") == "HOLD", "invalid receipt intent")
    pin = checkpoint(receipt["registrySha256"], receipt["registryGeneration"])
    if os.path.lexists(root / p.LEDGER / (challenge + ".json")):
        raise FileExistsError("challenge consumed")
    raw = encode(receipt)
    require(len(raw) <= p.MAX_RECEIPT, "receipt limit")
    begin(root, dict(version=1, operation="RECEIPT", current=pin, challenge=challenge,
                     receiptSha256=signed.sha(raw)))
    signed.consume_challenge(root / p.LEDGER, challenge, receipt)
    finish(root)


def rotate(state, previous_pin, previous_generation, successor, successor_pin, *, now=None):
    """Shared journaled rotation API for persistent and witness state."""
    old_cp = checkpoint(previous_pin, previous_generation)
    raw = custody.read_bounded(successor, registry.MAX_REGISTRY)
    with p.locked(state) as root:
        p.private_directory(root / p.LEDGER)
        old = custody.read_bounded(root / p.CURRENT, registry.MAX_REGISTRY)
        current = int(time.time()) if now is None else now
        new = registry.verify_rotation(old, previous_pin, raw, successor_pin, current)
        require(new["generation"] == previous_generation + 1, "generation mismatch")
        new_cp = checkpoint(successor_pin, new["generation"])
        begin(root, dict(version=1, operation="ROTATE", previous=old_cp, successor=new_cp))
        p.persist(root, raw)
        finish(root)
        return dict(registrySha256=successor_pin, generation=new["generation"], releaseAuthorization=False)


def reconcile(state, trusted_pin, trusted_generation, *, expected_consumed=False,
              permit=None, signature=None, public_der=None, trusted_authority_pin=None,
              state_id=None, challenge=None, now=None):
    """Clear only a verifiable intent; never reconstruct state or release a challenge."""
    cp = checkpoint(trusted_pin, trusted_generation)
    require(type(expected_consumed) is bool, "explicit boolean recovery decision required")
    with p.locked(state, allow_pending=True) as root:
        path = root / p.JOURNAL
        require(set(x.name for x in root.iterdir()) == {p.CURRENT, p.LOCK, p.LEDGER, p.JOURNAL, enrollment.POLICY, enrollment.AUDIT},
                "unexpected state entries require manual review")
        recovery.sync_existing(path, MAX_JOURNAL)
        raw = custody.read_bounded(path, MAX_JOURNAL)
        doc = json.loads(raw.decode("utf-8"), object_pairs_hook=policy.unique_pairs, parse_constant=policy.nonfinite)
        require(isinstance(doc, dict) and type(doc.get("version")) is int and doc["version"] == 1,
                "invalid journal version")
        current = int(time.time()) if now is None else now
        _, registry_doc = p.read_current(root, trusted_pin, trusted_generation, current)
        require(all(k["keySha256"] != trusted_authority_pin for k in registry_doc["keys"]),
                "custody key cannot authorize recovery")
        policy_raw = enrollment.authorize(root, state_id, trusted_authority_pin)
        authority.verify(permit, signature, public_der, trusted_authority_pin, state_id, challenge,
                         raw, trusted_pin, trusted_generation, expected_consumed, current)
        custody.checked_digest(doc.get("transactionId"))
        if doc.get("operation") == "ROTATE":
            require(set(doc) == {"version", "operation", "previous", "successor", "transactionId"}, "invalid rotation intent")
            require(expected_consumed is False, "rotation requires no receipt decision")
            a, b = doc["previous"], doc["successor"]
            require(a == checkpoint(a["sha256"], a["generation"]) and b == checkpoint(b["sha256"], b["generation"])
                    and b["generation"] == a["generation"] + 1 and a["sha256"] != b["sha256"], "invalid rotation chain")
            require(cp in (a, b), "checkpoint outside journal")
            outcome = "PREVIOUS_VISIBLE" if cp == a else "SUCCESSOR_VISIBLE"
        elif doc.get("operation") == "RECEIPT":
            require(set(doc) == {"version", "operation", "current", "challenge", "receiptSha256", "transactionId"}
                    and doc["current"] == cp and expected_consumed is True, "receipt recovery requires external consumption confirmation")
            receipt_challenge = custody.checked_digest(doc["challenge"])
            marker = root / p.LEDGER / (receipt_challenge + ".json")
            recovery.sync_existing(marker, p.MAX_RECEIPT)
            actual = custody.read_bounded(marker, p.MAX_RECEIPT)
            require(signed.sha(actual) == custody.checked_digest(doc["receiptSha256"]), "incomplete or changed receipt; manual review")
            outcome = "RECEIPT_VISIBLE"
        else:
            raise ValueError("unknown journal operation")
        recovery.sync_existing(root / p.CURRENT, registry.MAX_REGISTRY)
        p.sync_directory(root / p.LEDGER)
        p.sync_directory(root)
        final = int(time.time()) if now is None else now
        p.read_current(root, trusted_pin, trusted_generation, final)
        require(custody.read_bounded(path, MAX_JOURNAL) == raw, "journal changed")
        if doc["operation"] == "RECEIPT":
            require(custody.read_bounded(marker, p.MAX_RECEIPT) == actual, "receipt changed")
        authority.verify(permit, signature, public_der, trusted_authority_pin, state_id, challenge,
                         raw, trusted_pin, trusted_generation, expected_consumed, final)
        require(enrollment.authorize(root, state_id, trusted_authority_pin) == policy_raw, "recovery policy changed")
        audit_sha = enrollment.record(root, doc["transactionId"], policy_raw, raw, permit, signature, public_der, outcome)
        finish(root)
        return dict(scope="R00_JOURNAL_RECONCILIATION_ONLY", outcome=outcome, registrySha256=trusted_pin,
                    registryGeneration=trusted_generation, recoveryPermitSha256=signed.sha(permit),
                    recoveryAuthoritySha256=trusted_authority_pin, recoverySignatureVerified=True, recoveryAuditSha256=audit_sha,
                    challengeReusable=False, receiptAuthenticated=False,
                    releaseAuthorization=False, decision="HOLD")
