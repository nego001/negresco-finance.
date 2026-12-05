"""Signed, short-lived recovery permits; external trust provisioning is required."""
import hmac
import json

import r00_artifact_guard as policy
import r00_artifact_signed_custody as signed
import r00_artifact_zip_custody as custody

DOMAIN = b"NEGRESCO-FINANCE/R00/RECOVERY-PERMIT/V1\x00"
FIELDS = {"version", "scope", "repository", "stateId", "journalSha256", "registrySha256",
          "generation", "expectedConsumed", "challenge", "keySha256", "issuedAt", "expiresAt",
          "releaseAuthorization"}
MAX_LIFETIME = 120


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def verify(raw, signature, public_der, trusted_pin, state_id, challenge, journal_raw,
           registry_pin, generation, expected_consumed, now):
    require(type(expected_consumed) is bool and type(generation) is int and generation >= 1,
            "invalid recovery expectation")
    require(type(now) is int and now > 0, "invalid recovery clock")
    for value in (trusted_pin, state_id, challenge, registry_pin):
        custody.checked_digest(value)
    require(isinstance(raw, bytes) and 0 < len(raw) <= 4096, "invalid permit size")
    require(isinstance(public_der, bytes) and isinstance(signature, bytes), "invalid permit material")
    require(hmac.compare_digest(signed.sha(public_der), trusted_pin), "untrusted recovery authority")
    signed.verify_signature(public_der, signature, DOMAIN + raw)
    doc = json.loads(raw.decode("utf-8"), object_pairs_hook=policy.unique_pairs, parse_constant=policy.nonfinite)
    require(isinstance(doc, dict) and set(doc) == FIELDS, "invalid recovery permit schema")
    require(type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_RECOVERY_PERMIT_ONLY" and doc["repository"] == custody.REPOSITORY
            and doc["releaseAuthorization"] is False, "invalid permit scope")
    require(type(doc["generation"]) is int and doc["generation"] == generation
            and doc["expectedConsumed"] is expected_consumed, "invalid recovery decision")
    for field, expected in (("stateId", state_id), ("journalSha256", signed.sha(journal_raw)),
                            ("registrySha256", registry_pin), ("challenge", challenge), ("keySha256", trusted_pin)):
        require(hmac.compare_digest(custody.checked_digest(doc[field]), expected), "permit binding mismatch")
    a, b = doc["issuedAt"], doc["expiresAt"]
    require(type(a) is int and type(b) is int and 0 < a <= now < b and b-a <= MAX_LIFETIME,
            "expired or invalid recovery permit")
    return doc
