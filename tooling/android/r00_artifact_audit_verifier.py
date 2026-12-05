"""Read-only verification of externally pinned pre-clear recovery evidence."""
import hmac
import json
import re

import r00_artifact_guard as guard
import r00_artifact_signed_custody as signed
import r00_artifact_zip_custody as custody
import r00_artifact_trust_registry as registry
import r00_artifact_recovery_authority as authority
import r00_artifact_recovery_policy as enrollment
import r00_artifact_journal as journal

FIELDS = {"version", "scope", "transactionId", "policySha256", "journalSha256",
          "journalHex", "permitHex", "signatureHex", "publicDerHex", "outcome",
          "journalClearConfirmed", "releaseAuthorization", "decision"}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def parse(raw, limit):
    require(isinstance(raw, bytes) and 0 < len(raw) <= limit, "invalid evidence size")
    doc = json.loads(raw.decode("utf-8"), object_pairs_hook=guard.unique_pairs,
                     parse_constant=guard.nonfinite)
    require(isinstance(doc, dict), "invalid evidence object")
    return doc


def pinned(raw, pin):
    require(hmac.compare_digest(signed.sha(raw), custody.checked_digest(pin)), "external digest mismatch")


def unhex(value, limit):
    require(isinstance(value, str) and 0 < len(value) <= 2 * limit
            and len(value) % 2 == 0 and re.fullmatch(r"[0-9a-f]+", value), "invalid embedded evidence")
    return bytes.fromhex(value)


def verify(audit_raw, policy_raw, registry_raw, *, audit_pin, policy_pin, registry_pin,
           generation, state_id, authority_pin, transaction_id, challenge, expected_consumed,
           observed_at):
    """Verify historical evidence at an independently trusted observation time.

    External pins/identity/time must come from outside the evidence bundle.
    Does not prove journal clearance, receipt authenticity or completeness of the ledger.
    """
    require(type(generation) is int and generation >= 1 and type(expected_consumed) is bool,
            "invalid external expectation")
    for value in (state_id, authority_pin, transaction_id, challenge):
        custody.checked_digest(value)
    record = parse(audit_raw, enrollment.MAX_RECORD)
    pinned(audit_raw, audit_pin)
    require(set(record) == FIELDS and type(record["version"]) is int and record["version"] == 1
            and record["scope"] == "R00_RECOVERY_PRE_CLEAR_AUDIT_ONLY"
            and record["journalClearConfirmed"] is False and record["releaseAuthorization"] is False
            and record["decision"] == "HOLD" and record["transactionId"] == transaction_id, "invalid audit scope")
    policy = parse(policy_raw, enrollment.MAX_POLICY)
    pinned(policy_raw, policy_pin)
    require(record["policySha256"] == policy_pin and policy == dict(version=1,
            scope="R00_RECOVERY_POLICY_ONLY", repository=custody.REPOSITORY,
            stateId=state_id, authoritySha256=authority_pin, releaseAuthorization=False)
            and type(policy["version"]) is int and policy["releaseAuthorization"] is False, "policy mismatch")
    parse(registry_raw, registry.MAX_REGISTRY)
    reg = registry.parse_registry(registry_raw, registry_pin, generation, observed_at)
    require(reg["generation"] == generation and all(k["keySha256"] != authority_pin for k in reg["keys"]),
            "registry or authority mismatch")
    raw = unhex(record["journalHex"], journal.MAX_JOURNAL)
    pinned(raw, record["journalSha256"])
    intent = parse(raw, journal.MAX_JOURNAL)
    require(type(intent.get("version")) is int and intent["version"] == 1
            and intent.get("transactionId") == transaction_id, "invalid intent identity")
    permit = unhex(record["permitHex"], 4096)
    sig = unhex(record["signatureHex"], 64)
    der = unhex(record["publicDerHex"], 44)
    authority.verify(permit, sig, der, authority_pin, state_id, challenge, raw,
                     registry_pin, generation, expected_consumed, observed_at)
    cp = journal.checkpoint(registry_pin, generation)
    if intent.get("operation") == "ROTATE":
        require(set(intent) == {"version", "operation", "previous", "successor", "transactionId"}
                and expected_consumed is False, "invalid rotation intent")
        a, b = intent["previous"], intent["successor"]
        for x in (a, b):
            require(isinstance(x, dict) and set(x) == {"sha256", "generation"}
                    and x == journal.checkpoint(x["sha256"], x["generation"]), "invalid checkpoint")
        require(b["generation"] == a["generation"] + 1 and a["sha256"] != b["sha256"]
                and cp in (a, b), "invalid rotation chain")
        outcome = "PREVIOUS_VISIBLE" if cp == a else "SUCCESSOR_VISIBLE"
    elif intent.get("operation") == "RECEIPT":
        require(set(intent) == {"version", "operation", "current", "challenge", "receiptSha256", "transactionId"}
                and expected_consumed is True and intent["current"] == cp
                and type(intent["current"].get("generation")) is int, "invalid receipt intent")
        custody.checked_digest(intent["challenge"])
        custody.checked_digest(intent["receiptSha256"])
        outcome = "RECEIPT_VISIBLE"
    else:
        raise ValueError("unknown operation")
    require(record["outcome"] == outcome, "audit outcome mismatch")
    return dict(scope="R00_INDEPENDENT_PRE_CLEAR_AUDIT_ONLY", auditSha256=audit_pin,
                transactionId=transaction_id, registryGeneration=generation, outcome=outcome,
                permitSignatureVerified=True, externalPinsMatched=True, journalClearConfirmed=False,
                receiptAuthenticated=False, ledgerCompletenessVerified=False,
                externalRollbackWitnessVerified=False, releaseAuthorization=False, decision="HOLD")
