"""Reconcile an already-visible checkpoint using independently retained expectations."""
import r00_artifact_audit_checkpoint_store as store
import r00_artifact_recovery as recovery


def reconcile(state, prospective_pin, *, expected_count, challenge, permit_pin):
    """Never restores, promotes or removes state. External pin must predate failure."""
    c, p = store.c, store.p
    for value in (prospective_pin, challenge, permit_pin):
        c.custody.checked_digest(value)
    store.require(type(expected_count) is int and 1 <= expected_count <= c.chain.MAX_ENTRIES,
                  "invalid expected successor count")
    with p.locked(state) as root:
        doc = store.read(root, prospective_pin)
        store.require(doc["checkpoint"]["count"] == expected_count
                      and doc["consumed"][-1:] == [challenge]
                      and doc["lastPermitSha256"] == permit_pin, "successor expectation mismatch")
        recovery.sync_existing(root / p.CURRENT, store.MAX_STATE)
        p.sync_directory(root)
        store.require(store.read(root, prospective_pin) == doc, "checkpoint changed during reconciliation")
        return dict(scope="R00_VISIBLE_CHECKPOINT_RECONCILIATION_ONLY", stateSha256=prospective_pin,
                    count=expected_count, challenge=challenge, permitSha256=permit_pin,
                    syncCompleted=True, challengeReusable=False, checkpointSignatureReverified=False,
                    externalRollbackWitnessVerified=False, releaseAuthorization=False, decision="HOLD")
