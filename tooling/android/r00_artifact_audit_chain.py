"""Bounded ordered audit inventory; trust requires independent checkpoint pins."""
import json

import r00_artifact_audit_verifier as audit
import r00_artifact_recovery_policy as policy
import r00_artifact_signed_custody as signed
import r00_artifact_zip_custody as custody

DOMAIN = b"NEGRESCO-FINANCE/R00/AUDIT-CHAIN/V1\x00"
MAX_ENTRIES = 1024
MAX_MANIFEST = 512 * 1024
MAX_TOTAL = MAX_ENTRIES * policy.MAX_RECORD
FIELDS = {"version", "scope", "repository", "stateId", "entries", "count", "headSha256", "releaseAuthorization"}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def canonical(doc):
    return json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("ascii")


def genesis(state_id):
    return signed.sha(DOMAIN + b"genesis\x00" + bytes.fromhex(custody.checked_digest(state_id)))


def step(state_id, entry):
    return signed.sha(DOMAIN + b"entry\x00" + bytes.fromhex(state_id) + canonical(entry))


def record_digest(tx, raw):
    custody.checked_digest(tx)
    doc = audit.parse(raw, policy.MAX_RECORD)
    require(set(doc) == audit.FIELDS and type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_RECOVERY_PRE_CLEAR_AUDIT_ONLY" and doc["transactionId"] == tx
            and doc["journalClearConfirmed"] is False and doc["releaseAuthorization"] is False
            and doc["decision"] == "HOLD", "invalid audit inventory record")
    return signed.sha(raw)


def build(state_id, ordered_ids, records):
    """Propose an inventory in caller-supplied order; not a trusted checkpoint."""
    head = genesis(state_id)
    require(type(ordered_ids) in (list, tuple) and type(records) is dict
            and len(ordered_ids) == len(records) <= MAX_ENTRIES, "inventory size mismatch")
    seen, entries, total = set(), [], 0
    for seq, tx in enumerate(ordered_ids, 1):
        custody.checked_digest(tx)
        require(tx not in seen and tx in records, "missing or duplicate transaction")
        raw = records[tx]
        digest = record_digest(tx, raw)
        total += len(raw)
        require(total <= MAX_TOTAL, "inventory byte limit")
        entry = dict(sequence=seq, transactionId=tx, auditSha256=digest, previousSha256=head)
        head = step(state_id, entry)
        entries.append(dict(entry, entrySha256=head))
        seen.add(tx)
    return canonical(dict(version=1, scope="R00_AUDIT_INVENTORY_ONLY", repository=custody.REPOSITORY,
                          stateId=state_id, entries=entries, count=len(entries), headSha256=head,
                          releaseAuthorization=False))


def verify(raw, records, *, state_id, manifest_pin, count, head_pin):
    """Compare exact supplied records and chain to an independently held checkpoint."""
    audit.pinned(raw, manifest_pin)
    doc = audit.parse(raw, MAX_MANIFEST)
    custody.checked_digest(head_pin)
    require(type(count) is int and 0 <= count <= MAX_ENTRIES, "invalid external count")
    require(set(doc) == FIELDS and type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_AUDIT_INVENTORY_ONLY" and doc["repository"] == custody.REPOSITORY
            and doc["stateId"] == state_id and doc["releaseAuthorization"] is False
            and type(doc["count"]) is int and doc["count"] == count
            and doc["headSha256"] == head_pin, "checkpoint mismatch")
    entries = doc["entries"]
    require(type(entries) is list and len(entries) == count, "entry count mismatch")
    require(all(type(e) is dict and "transactionId" in e for e in entries), "invalid entries")
    rebuilt = build(state_id, [e["transactionId"] for e in entries], records)
    require(rebuilt == raw, "inventory or chain mismatch")
    return dict(scope="R00_AUDIT_CHAIN_VERIFICATION_ONLY", manifestSha256=manifest_pin,
                count=count, headSha256=head_pin, externalCheckpointMatched=True,
                suppliedInventoryMatched=True, historicalAuthenticityVerified=False,
                journalClearConfirmed=False, ledgerCompletenessVerified=False,
                externalRollbackWitnessVerified=False, releaseAuthorization=False, decision="HOLD")


def verify_extension(previous, current, records, *, state_id, previous_checkpoint, current_checkpoint):
    """Require a strict extension of a previously trusted inventory, without rewriting its prefix."""
    old = audit.parse(previous, MAX_MANIFEST)
    audit.pinned(previous, previous_checkpoint["manifest_pin"])
    entries = old.get("entries")
    require(type(entries) is list and len(entries) <= MAX_ENTRIES, "invalid previous entries")
    subset = {}
    for entry in entries:
        require(type(entry) is dict, "invalid previous entry")
        tx = custody.checked_digest(entry.get("transactionId"))
        require(tx in records, "previous record missing")
        subset[tx] = records[tx]
    verify(previous, subset, state_id=state_id, **previous_checkpoint)
    result = verify(current, records, state_id=state_id, **current_checkpoint)
    new = audit.parse(current, MAX_MANIFEST)
    require(len(new["entries"]) > len(entries) and new["entries"][:len(entries)] == entries,
            "not a strict append-only extension")
    return dict(result, previousCheckpointMatched=True, appendOnlyExtensionVerified=True)
