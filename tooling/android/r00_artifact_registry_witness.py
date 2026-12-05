"""Offline witness laboratory. Independent deployment and root trust remain prerequisites."""
import hmac
import json
import time
from pathlib import Path

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed
import r00_artifact_trust_registry as registry
import r00_artifact_persistent_registry as persistent

DOMAIN = b"NEGRESCO-FINANCE/R00/REGISTRY-WITNESS/V1\x00"
MAX_RESPONSE = 16384
MAX_LIFETIME = 60
FIELDS = {"schemaVersion", "scope", "identity", "generation", "registrySha256",
          "witnessKeySha256", "witnessChallenge", "custodyChallenge", "issuedAt",
          "expiresAt", "releaseAuthorization"}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def clock(now):
    value = int(time.time()) if now is None else now
    require(type(value) is int and value > 0, "invalid clock")
    return value

def challenges(witness_challenge, custody_challenge):
    custody.checked_digest(witness_challenge)
    custody.checked_digest(custody_challenge)
    require(witness_challenge != custody_challenge, "challenge domains must be distinct")

def check_key(public_der, trusted_pin):
    custody.checked_digest(trusted_pin)
    require(isinstance(public_der, bytes) and len(public_der) == 44
            and public_der.startswith(signed.ED25519_SPKI)
            and hmac.compare_digest(signed.sha(public_der), trusted_pin), "untrusted witness key")

def initialize(state, initial_registry, trusted_pin, *, now=None):
    """Explicitly provision a distinct witness state directory."""
    return persistent.bootstrap(state, initial_registry, trusted_pin, now=now)

def advance(state, previous_pin, previous_generation, successor, successor_pin, *, now=None):
    """Authenticated pins must be supplied by the operator, not the artifact producer."""
    return persistent.rotate(state, previous_pin, previous_generation, successor, successor_pin, now=now)

def verify_checkpoint(raw, signature, public_der, trusted_pin, expected, witness_challenge,
                      custody_challenge, *, now=None):
    current = clock(now)
    custody.check_identity(expected)
    challenges(witness_challenge, custody_challenge)
    check_key(public_der, trusted_pin)
    require(isinstance(raw, bytes) and 0 < len(raw) <= MAX_RESPONSE, "invalid witness response size")
    require(isinstance(signature, bytes) and len(signature) == 64, "invalid witness signature")
    # Explicit nested domain separation: the reused primitive prepends its own
    # custody domain, followed by this distinct witness domain and exact bytes.
    signed.verify_signature(public_der, signature, DOMAIN + raw)
    doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                     parse_constant=policy.nonfinite)
    require(isinstance(doc, dict) and set(doc) == FIELDS, "invalid witness schema")
    require(type(doc["schemaVersion"]) is int and doc["schemaVersion"] == 1
            and doc["scope"] == "R00_REGISTRY_WITNESS_LAB_ONLY"
            and doc["releaseAuthorization"] is False, "invalid witness scope")
    custody.check_identity(doc["identity"])
    require(doc["identity"] == expected, "wrong evidence identity")
    require(hmac.compare_digest(custody.checked_digest(doc["witnessKeySha256"]), trusted_pin),
            "wrong witness key")
    require(hmac.compare_digest(custody.checked_digest(doc["witnessChallenge"]), witness_challenge)
            and hmac.compare_digest(custody.checked_digest(doc["custodyChallenge"]), custody_challenge),
            "wrong challenge")
    require(type(doc["generation"]) is int and doc["generation"] >= 1, "invalid generation")
    custody.checked_digest(doc["registrySha256"])
    a, b = doc["issuedAt"], doc["expiresAt"]
    require(type(a) is int and type(b) is int and 0 < a <= current < b
            and b-a <= MAX_LIFETIME, "invalid witness freshness")
    return doc

def issue(state, expected, witness_challenge, custody_challenge, public_der, trusted_pin,
          signer, *, now=None):
    """Lab issuer. Signer callback belongs to the separately trusted witness."""
    current = clock(now)
    custody.check_identity(expected)
    challenges(witness_challenge, custody_challenge)
    check_key(public_der, trusted_pin)
    require(callable(signer), "missing witness signer")
    with persistent.locked(state) as root:
        persistent.private_directory(root / persistent.LEDGER)
        snapshot = custody.read_bounded(root / persistent.CURRENT, registry.MAX_REGISTRY)
        pin = signed.sha(snapshot)
        doc = registry.parse_registry(snapshot, pin, 1, current)
        expiry = min(current + MAX_LIFETIME, doc["expiresAt"])
        response = {
            "schemaVersion": 1, "scope": "R00_REGISTRY_WITNESS_LAB_ONLY",
            "identity": dict(expected), "generation": doc["generation"], "registrySha256": pin,
            "witnessKeySha256": trusted_pin, "witnessChallenge": witness_challenge,
            "custodyChallenge": custody_challenge, "issuedAt": current, "expiresAt": expiry,
            "releaseAuthorization": False
        }
        raw = (json.dumps(response, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
        signature = signer(signed.DOMAIN + DOMAIN + raw)
        verify_checkpoint(raw, signature, public_der, trusted_pin, expected, witness_challenge,
                          custody_challenge, now=clock(now))
        require(custody.read_bounded(root / persistent.CURRENT, registry.MAX_REGISTRY) == snapshot,
                "witness registry changed")
        return raw, signature

def authenticate_with_witness(client_state, archive, anchor, envelope, signature, custody_public_key,
                              expected, custody_challenge, witness_challenge, witness_raw,
                              witness_signature, witness_public_der, trusted_witness_pin, *, now=None):
    """Compare the local state to a fresh signed witness snapshot, then verify custody."""
    checkpoint = verify_checkpoint(witness_raw, witness_signature, witness_public_der,
                                   trusted_witness_pin, expected, witness_challenge,
                                   custody_challenge, now=clock(now))
    custody_key = custody.read_bounded(custody_public_key, 44)
    require(not hmac.compare_digest(signed.sha(custody_key), trusted_witness_pin),
            "witness and custody authorities must be distinct")
    # The persistent verifier reads the key again; snapshot it to avoid a
    # path replacement between the separation check and custody verification.
    import tempfile
    with tempfile.TemporaryDirectory(prefix="r00-witness-client-") as tmp:
        key = Path(tmp).resolve() / "custody.der"
        key.write_bytes(custody_key)
        result = persistent.authenticate(
            client_state, checkpoint["registrySha256"], checkpoint["generation"],
            archive, anchor, envelope, signature, key, expected, custody_challenge, now=now)
    verify_checkpoint(witness_raw, witness_signature, witness_public_der, trusted_witness_pin,
                      expected, witness_challenge, custody_challenge, now=clock(now))
    return {"schemaVersion": 1, "scope": "R00_WITNESSED_CUSTODY_LAB_ONLY",
            "custodyReceipt": result, "witnessResponseSha256": signed.sha(witness_raw),
            "witnessKeySha256": trusted_witness_pin, "witnessChallenge": witness_challenge,
            "witnessGeneration": checkpoint["generation"], "witnessSignatureVerified": True,
            "externalRollbackWitnessVerified": False, "githubProvenanceVerified": False,
            "releaseAuthorization": False, "decision": "HOLD"}
