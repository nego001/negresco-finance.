"""Signed inventory extension with per-record permit verification, read only."""
import time
import r00_artifact_audit_chain as chain
import r00_artifact_audit_verifier as audit
import r00_artifact_signed_custody as signed
import r00_artifact_trust_registry as registry
import r00_artifact_zip_custody as custody

DOMAIN = b"NEGRESCO-FINANCE/R00/AUDIT-CHECKPOINT/V1\x00"
MAX_LIFETIME = 120
ARGS = {"audit_pin", "policy_pin", "registry_pin", "generation", "state_id", "authority_pin",
        "transaction_id", "challenge", "expected_consumed", "observed_at"}
FIELDS = {"version", "scope", "repository", "stateId", "keySha256", "challenge", "issuedAt",
          "expiresAt", "previous", "current", "contextsSha256", "previousContextsSha256", "releaseAuthorization"}
require = chain.require


def context_digest(ids, contexts):
    rows = []
    for tx in ids:
        item = contexts[tx]
        require(type(item) is dict and set(item) == {"policy", "registry", "args"}, "invalid context")
        args = item["args"]
        require(type(args) is dict and set(args) == ARGS and args["transaction_id"] == tx, "invalid expectations")
        audit.pinned(item["policy"], args["policy_pin"])
        audit.pinned(item["registry"], args["registry_pin"])
        rows.append(args)
    return signed.sha(DOMAIN + b"contexts\x00" + chain.canonical(rows))


def verify(previous, current, records, contexts, permit, signature, public_der, *,
           state_id, trusted_key_pin, challenge, previous_checkpoint, previous_contexts_pin, now=None):
    """Caller independently holds previous checkpoint/context pin, signer pin, challenge and clock."""
    def clock():
        return int(time.time()) if now is None else now
    for value in (state_id, trusted_key_pin, challenge, previous_contexts_pin):
        custody.checked_digest(value)
    require(type(public_der) is bytes and type(signature) is bytes and signed.sha(public_der) == trusted_key_pin,
            "checkpoint signer mismatch")
    doc = audit.parse(permit, 4096)
    signed.verify_signature(public_der, signature, DOMAIN + permit)
    require(set(doc) == FIELDS and type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_SIGNED_AUDIT_CHECKPOINT_ONLY" and doc["repository"] == custody.REPOSITORY
            and doc["stateId"] == state_id and doc["keySha256"] == trusted_key_pin
            and doc["challenge"] == challenge and doc["releaseAuthorization"] is False, "invalid checkpoint scope")
    def fresh():
        a, b, t = doc["issuedAt"], doc["expiresAt"], clock()
        require(type(a) is int and type(b) is int and type(t) is int and 0 < a <= t < b
                and b-a <= MAX_LIFETIME, "expired or invalid checkpoint")
    fresh()
    require(doc["previous"] == previous_checkpoint and doc["previousContextsSha256"] == previous_contexts_pin,
            "prior checkpoint mismatch")
    cp = doc["current"]
    require(type(cp) is dict and set(cp) == {"manifest_pin", "count", "head_pin"}, "invalid checkpoint schema")
    result = chain.verify_extension(previous, current, records, state_id=state_id,
                                    previous_checkpoint=previous_checkpoint, current_checkpoint=cp)
    ids = [e["transactionId"] for e in audit.parse(current, chain.MAX_MANIFEST)["entries"]]
    require(type(contexts) is dict and set(contexts) == set(ids), "context inventory mismatch")
    require(context_digest(ids, contexts) == doc["contextsSha256"]
            and context_digest(ids[:previous_checkpoint["count"]], contexts) == previous_contexts_pin,
            "context checkpoint mismatch")
    for tx in ids:
        item = contexts[tx]
        args = item["args"]
        require(args["state_id"] == state_id and args["authority_pin"] != trusted_key_pin
                and type(args["observed_at"]) is int and args["observed_at"] <= doc["issuedAt"], "authority or observation mismatch")
        reg = registry.parse_registry(item["registry"], args["registry_pin"], args["generation"], args["observed_at"])
        require(all(k["keySha256"] != trusted_key_pin for k in reg["keys"]), "checkpoint key is a custody key")
        audit.verify(records[tx], item["policy"], item["registry"], **args)
    fresh()
    return dict(result, scope="R00_SIGNED_AUDIT_CHECKPOINT_ONLY", checkpointSignatureVerified=True,
                checkpointSha256=signed.sha(permit), contextsSha256=doc["contextsSha256"],
                individualPermitsVerified=len(ids), releaseAuthorization=False, decision="HOLD")
