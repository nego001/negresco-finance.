"""Separate checkpoint authority laboratory; no remote deployment or rollback claim."""
import time
import r00_artifact_audit_checkpoint_store as store

c, p = store.c, store.p
require = store.require
DOMAIN = b"NEGRESCO-FINANCE/R00/EXTERNAL-CHECKPOINT/V1\x00"
MAX_LIFETIME = 60
FIELDS = {"version", "scope", "repository", "stateId", "authoritySha256", "signerSha256",
          "stateSha256", "count", "permitSha256", "checkpointChallenge", "observationChallenge",
          "issuedAt", "expiresAt", "releaseAuthorization"}


def clock(now):
    value = int(time.time()) if now is None else now
    require(type(value) is int and value > 0, "invalid clock")
    return value


def verify(raw, signature, public_der, *, authority_pin, state_id, signer_pin,
           state_pin, count, permit_pin, checkpoint_challenge, observation_challenge, now=None):
    for value in (authority_pin, state_id, signer_pin, state_pin, permit_pin,
                  checkpoint_challenge, observation_challenge):
        c.custody.checked_digest(value)
    require(authority_pin != signer_pin and checkpoint_challenge != observation_challenge,
            "authority and challenge domains must be distinct")
    require(type(count) is int and 1 <= count <= c.chain.MAX_ENTRIES, "invalid expected count")
    require(type(public_der) is bytes and type(signature) is bytes
            and c.signed.sha(public_der) == authority_pin, "untrusted observation key")
    doc = c.audit.parse(raw, 4096)
    c.signed.verify_signature(public_der, signature, DOMAIN + raw)
    require(set(doc) == FIELDS and type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_EXTERNAL_CHECKPOINT_LAB_ONLY" and doc["repository"] == c.custody.REPOSITORY
            and doc["releaseAuthorization"] is False, "invalid observation scope")
    for field, value in (("stateId", state_id), ("authoritySha256", authority_pin),
                         ("signerSha256", signer_pin), ("stateSha256", state_pin),
                         ("permitSha256", permit_pin), ("checkpointChallenge", checkpoint_challenge),
                         ("observationChallenge", observation_challenge)):
        require(c.custody.checked_digest(doc[field]) == value, "observation binding mismatch")
    require(type(doc["count"]) is int and doc["count"] == count, "count mismatch")
    a, b = doc["issuedAt"], doc["expiresAt"]
    require(type(a) is int and type(b) is int and 0 < a <= clock(now) < b
            and b-a <= MAX_LIFETIME, "expired or invalid observation")
    return doc


def issue(authority_state, state_pin, observation_challenge, public_der, authority_pin, signer, *, now=None):
    """Sign the separately retained state under lock; caller provisions independent pins/key."""
    with p.locked(authority_state) as root:
        doc = store.read(root, state_pin)
        current = clock(now)
        require(doc["consumed"], "genesis has no accepted checkpoint")
        require(callable(signer), "missing signer")
        expected = dict(authority_pin=authority_pin, state_id=doc["stateId"], signer_pin=doc["signerSha256"],
                        state_pin=state_pin, count=doc["checkpoint"]["count"], permit_pin=doc["lastPermitSha256"],
                        checkpoint_challenge=doc["consumed"][-1], observation_challenge=observation_challenge)
        # Reject invalid roles and challenges before invoking the signer.
        for value in expected.values():
            if type(value) is not int:
                c.custody.checked_digest(value)
        require(authority_pin != expected["signer_pin"] and observation_challenge != expected["checkpoint_challenge"],
                "authority and challenge domains must be distinct")
        require(type(public_der) is bytes and len(public_der) == 44 and public_der.startswith(c.signed.ED25519_SPKI)
                and c.signed.sha(public_der) == authority_pin, "untrusted observation key")
        raw = c.chain.canonical(dict(version=1, scope="R00_EXTERNAL_CHECKPOINT_LAB_ONLY", repository=c.custody.REPOSITORY,
              stateId=doc["stateId"], authoritySha256=authority_pin, signerSha256=doc["signerSha256"],
              stateSha256=state_pin, count=expected["count"], permitSha256=expected["permit_pin"],
              checkpointChallenge=expected["checkpoint_challenge"], observationChallenge=observation_challenge,
              issuedAt=current, expiresAt=current+MAX_LIFETIME, releaseAuthorization=False))
        signature = signer(c.signed.DOMAIN + DOMAIN + raw)
        verify(raw, signature, public_der, **expected, now=clock(now))
        require(store.read(root, state_pin) == doc, "authority state changed")
        return raw, signature


def compare_client(client_state, raw, signature, public_der, *, now=None, **expected):
    """Compare exact client state to a fresh observation; never repairs or advances it."""
    doc = verify(raw, signature, public_der, now=now, **expected)
    with p.locked(client_state) as root:
        local = store.read(root, doc["stateSha256"])
        require(local["stateId"] == doc["stateId"] and local["signerSha256"] == doc["signerSha256"]
                and local["checkpoint"]["count"] == doc["count"]
                and local["lastPermitSha256"] == doc["permitSha256"]
                and local["consumed"][-1:] == [doc["checkpointChallenge"]], "client observation mismatch")
        verify(raw, signature, public_der, now=now, **expected)
    return dict(scope="R00_EXTERNAL_CHECKPOINT_COMPARISON_LAB_ONLY", stateSha256=doc["stateSha256"],
                observationSha256=c.signed.sha(raw), authoritySignatureVerified=True, clientStateMatched=True,
                externalRollbackWitnessVerified=False, releaseAuthorization=False, decision="HOLD")
