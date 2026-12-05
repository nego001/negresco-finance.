"""Dedicated local checkpoint store; external state pins remain mandatory."""
import stat
import os
import r00_artifact_audit_checkpoint as c
import r00_artifact_persistent_registry as p

MAX_STATE = 128 * 1024
require = c.require


def bootstrap(state, state_id, signer_pin):
    """Explicit genesis; use a separate owner-only directory, never custody state."""
    c.custody.checked_digest(signer_pin)
    genesis = c.chain.build(state_id, [], {})
    doc = dict(version=1, scope="R00_LOCAL_AUDIT_CHECKPOINT_STORE_ONLY", stateId=state_id,
               signerSha256=signer_pin, checkpoint=dict(manifest_pin=c.signed.sha(genesis),
               count=0, head_pin=c.chain.genesis(state_id)), contextsSha256=c.context_digest([], {}),
               consumed=[], lastPermitSha256=None, releaseAuthorization=False)
    raw = c.chain.canonical(doc)
    with p.locked(state, initialize=True) as root:
        require(set(x.name for x in root.iterdir()) == {p.LOCK}, "state already initialized or incomplete")
        p.persist(root, raw, initialize=True)
    return c.signed.sha(raw)


def read(root, expected_state_pin):
    require(set(x.name for x in root.iterdir()) == {p.LOCK, p.CURRENT}, "unexpected checkpoint state entries")
    path = root / p.CURRENT
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o600,
            "unsafe checkpoint state")
    raw = c.custody.read_bounded(path, MAX_STATE)
    c.audit.pinned(raw, expected_state_pin)
    doc = c.audit.parse(raw, MAX_STATE)
    require(set(doc) == {"version", "scope", "stateId", "signerSha256", "checkpoint", "contextsSha256",
                         "consumed", "lastPermitSha256", "releaseAuthorization"}
            and type(doc["version"]) is int and doc["version"] == 1
            and doc["scope"] == "R00_LOCAL_AUDIT_CHECKPOINT_STORE_ONLY"
            and doc["releaseAuthorization"] is False and c.chain.canonical(doc) == raw, "invalid state")
    for x in (doc["stateId"], doc["signerSha256"], doc["contextsSha256"]):
        c.custody.checked_digest(x)
    cp = doc["checkpoint"]
    require(type(cp) is dict and set(cp) == {"manifest_pin", "count", "head_pin"}
            and type(cp["count"]) is int and 0 <= cp["count"] <= c.chain.MAX_ENTRIES, "invalid checkpoint")
    for x in (cp["manifest_pin"], cp["head_pin"]):
        c.custody.checked_digest(x)
    used = doc["consumed"]
    require(type(used) is list and len(used) <= cp["count"], "invalid challenge inventory")
    require(len({c.custody.checked_digest(x) for x in used}) == len(used), "duplicate challenge")
    if cp["count"] == 0:
        require(not used and doc["lastPermitSha256"] is None, "invalid genesis")
    else:
        require(bool(used), "missing challenge inventory")
        c.custody.checked_digest(doc["lastPermitSha256"])
    return doc


def derive(old, previous, current, records, contexts, permit, signature, public_der, *, challenge, now=None):
    """Compute the next state from an already validated checkpoint snapshot."""
    c.custody.checked_digest(challenge)
    require(challenge not in old["consumed"], "checkpoint challenge consumed")
    result = c.verify(previous, current, records, contexts, permit, signature, public_der,
                      state_id=old["stateId"], trusted_key_pin=old["signerSha256"], challenge=challenge,
                      previous_checkpoint=old["checkpoint"], previous_contexts_pin=old["contextsSha256"], now=now)
    new = dict(old, checkpoint=dict(manifest_pin=result["manifestSha256"], count=result["count"],
               head_pin=result["headSha256"]), contextsSha256=result["contextsSha256"],
               consumed=old["consumed"] + [challenge], lastPermitSha256=result["checkpointSha256"])
    raw = c.chain.canonical(new)
    require(len(raw) <= MAX_STATE, "checkpoint state limit")
    return result, new, raw


def preview(state, expected_state_pin, previous, current, records, contexts, permit, signature,
            public_der, *, challenge, now=None):
    """Return a prospective pin for independent retention before attempting advance."""
    with p.locked(state) as root:
        old = read(root, expected_state_pin)
        result, _, raw = derive(old, previous, current, records, contexts, permit, signature,
                                public_der, challenge=challenge, now=now)
        require(read(root, expected_state_pin) == old, "checkpoint state changed")
        return dict(scope="R00_CHECKPOINT_PREVIEW_ONLY", previousStateSha256=expected_state_pin,
                    prospectiveStateSha256=c.signed.sha(raw), count=result["count"],
                    permitSha256=result["checkpointSha256"], challenge=challenge,
                    localCheckpointPersisted=False, releaseAuthorization=False, decision="HOLD")


def advance(state, expected_state_pin, previous, current, records, contexts, permit, signature,
            public_der, *, challenge, now=None):
    """Serialize verification and atomically persist checkpoint plus replay history."""
    with p.locked(state) as root:
        old = read(root, expected_state_pin)
        result, new, raw = derive(old, previous, current, records, contexts, permit, signature,
                                  public_der, challenge=challenge, now=now)
        require(read(root, expected_state_pin) == old, "checkpoint state changed")
        p.persist(root, raw)
        pin = c.signed.sha(raw)
        require(read(root, pin) == new, "checkpoint persistence mismatch")
        return dict(result, stateSha256=pin, previousStateSha256=expected_state_pin,
                    localCheckpointPersisted=True, externalRollbackWitnessVerified=False)
