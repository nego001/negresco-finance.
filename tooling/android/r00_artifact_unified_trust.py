"""R00 unified experimental verification API; no publication or production authorization."""
import hmac
import time

import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed
import r00_artifact_trust_registry as registry
import r00_artifact_persistent_registry as persistent
import r00_artifact_registry_witness as witness
import r00_artifact_github_collector as collector
import r00_artifact_journal as journal

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def verify(state, archive, anchor, envelope, signature, custody_public_key, expected,
           custody_challenge, witness_challenge, witness_raw, witness_signature,
           witness_public_der, trusted_witness_pin, token, *, now=None):
    """Only returns success after every gate and one durable unified receipt.

    The caller must independently provision trust pins, fresh challenges,
    a least-privilege token and an honest clock. This is an experimental API,
    not a process isolation or release boundary.
    """
    expected = dict(expected)
    custody.check_identity(expected)
    collector.endpoint_paths(expected)
    collector.check_token(token)
    def clock():
        return witness.clock(now)

    # Reject untrusted witness before network or durable state mutation.
    checkpoint = witness.verify_checkpoint(
        witness_raw, witness_signature, witness_public_der, trusted_witness_pin,
        expected, witness_challenge, custody_challenge, now=clock())
    pin, generation = checkpoint["registrySha256"], checkpoint["generation"]
    with persistent.locked(state) as root:
        _, doc = persistent.read_current(root, pin, generation, clock())
        # Early replay check is a convenience; exclusive creation is the fence.
        marker = root / persistent.LEDGER / (custody_challenge + ".json")
        import os
        require(not os.path.lexists(marker), "custody challenge already consumed")
        raw = custody.read_bounded(envelope, signed.MAX_ENVELOPE)
        key = custody.read_bounded(custody_public_key, 44)
        sig = custody.read_bounded(signature, 64)
        key_pin = signed.sha(key)
        require(not hmac.compare_digest(key_pin, trusted_witness_pin), "authority key collision")
        signed.verify_signature(key, sig, raw)
        parsed = signed.parse_envelope(raw, expected, key_pin, custody_challenge, clock())
        registry.authorize(doc, key_pin, expected, parsed, clock())

        # Read size and digest independently of the later ZIP verification.
        # The signed anchor and ZIP verifier must agree with the same digest.
        archive_raw = custody.read_bounded(archive, custody.MAX_ZIP)
        archive_sha, archive_bytes = signed.sha(archive_raw), len(archive_raw)
        del archive_raw
        checked = custody.verify_zip(archive, anchor, parsed["anchorSha256"], expected)
        require(checked["archiveSha256"] == archive_sha
                and checked["anchorSha256"] == parsed["anchorSha256"], "custody archive mismatch")

        observed = collector.collect(expected, token, archive_sha, archive_bytes)
        require(observed["identity"] == expected and observed["archiveSha256"] == archive_sha
                and observed["archiveBytes"] == archive_bytes
                and observed["metadataConsistent"] is True and observed["observationPasses"] == 2
                and observed["tlsHost"] == collector.HOST
                and observed["trustSource"] == "DIRECT_HTTPS_SYSTEM_TRUST_STORE"
                and observed["releaseAuthorization"] is False, "metadata verification mismatch")
        pins = observed["metadataPins"]
        require(isinstance(pins, dict) and set(pins) == {"run", "attempt", "listing"},
                "metadata digest inventory mismatch")
        for digest in pins.values():
            custody.checked_digest(digest)

        # Revalidate witness, registry and envelope after network work.
        final = clock()
        final_checkpoint = witness.verify_checkpoint(
            witness_raw, witness_signature, witness_public_der, trusted_witness_pin,
            expected, witness_challenge, custody_challenge, now=final)
        require(final_checkpoint == checkpoint, "witness checkpoint changed")
        _, latest = persistent.read_current(root, pin, generation, final)
        signed.parse_envelope(raw, expected, key_pin, custody_challenge, final)
        registry.authorize(latest, key_pin, expected, parsed, final)
        receipt = {
            "schemaVersion": 1, "scope": "R00_UNIFIED_TRUST_EXPERIMENTAL_ONLY",
            "identity": expected, "challenge": custody_challenge,
            "keySha256": key_pin, "registryGeneration": generation, "registrySha256": pin,
            "witnessChallenge": witness_challenge, "witnessKeySha256": trusted_witness_pin,
            "witnessResponseSha256": signed.sha(witness_raw),
            "witnessSignatureSha256": signed.sha(witness_signature),
            "envelopeSha256": signed.sha(raw), "anchorSha256": checked["anchorSha256"],
            "archiveSha256": archive_sha, "archiveBytes": archive_bytes,
            "manifestSha256": checked["manifestSha256"], "verifiedFiles": checked["verifiedFiles"],
            "totalBytes": checked["totalBytes"], "metadataPins": dict(pins),
            "metadataObservationPasses": 2, "tlsHost": collector.HOST,
            "signatureVerified": True, "witnessSignatureVerified": True,
            "metadataConsistent": True, "githubProvenanceVerified": False,
            "portableAttestationVerified": False, "externalRollbackWitnessVerified": False,
            "releaseAuthorization": False, "decision": "HOLD"
        }
        # Persist the COMPLETE receipt, not an intermediate component result.
        journal.commit_receipt(root, custody_challenge, receipt)
        return receipt
