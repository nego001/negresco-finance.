"""Explicit local authority enrollment and pre-clear recovery audit; not remote trust."""
import json
import os
import stat

import r00_artifact_guard as guard
import r00_artifact_persistent_registry as p
import r00_artifact_signed_custody as signed
import r00_artifact_zip_custody as custody

POLICY = "recovery-policy.json"
AUDIT = "recovery-audit"
MAX_POLICY = 4096
MAX_RECORD = 32768


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def write_new(path, raw, limit):
    require(0 < len(raw) <= limit, "recovery record size")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())


def encode(doc):
    return (json.dumps(doc, sort_keys=True) + "\n").encode("utf-8")


def provision(state, registry_pin, generation, state_id, authority_pin, *, now):
    """Explicit operator enrollment before a pending intent exists; never overwrite."""
    custody.checked_digest(state_id)
    custody.checked_digest(authority_pin)
    with p.locked(state) as root:
        _, registry = p.read_current(root, registry_pin, generation, now)
        require(all(k["keySha256"] != authority_pin for k in registry["keys"]), "custody authority collision")
        require(set(x.name for x in root.iterdir()) == {p.CURRENT, p.LOCK, p.LEDGER}, "state already enrolled or incomplete")
        (root / AUDIT).mkdir(mode=0o700)
        p.sync_directory(root)
        raw = encode(dict(version=1, scope="R00_RECOVERY_POLICY_ONLY", repository=custody.REPOSITORY,
                          stateId=state_id, authoritySha256=authority_pin, releaseAuthorization=False))
        write_new(root / POLICY, raw, MAX_POLICY)
        p.sync_directory(root)
        return signed.sha(raw)


def read_policy(root):
    p.private_directory(root / AUDIT)
    path = root / POLICY
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o600,
            "unsafe recovery policy")
    raw = custody.read_bounded(path, MAX_POLICY)
    doc = json.loads(raw.decode("utf-8"), object_pairs_hook=guard.unique_pairs, parse_constant=guard.nonfinite)
    require(isinstance(doc, dict) and set(doc) == {"version", "scope", "repository", "stateId", "authoritySha256", "releaseAuthorization"}
            and type(doc["version"]) is int and doc["version"] == 1 and doc["scope"] == "R00_RECOVERY_POLICY_ONLY"
            and doc["repository"] == custody.REPOSITORY and doc["releaseAuthorization"] is False, "invalid recovery policy")
    custody.checked_digest(doc["stateId"])
    custody.checked_digest(doc["authoritySha256"])
    return raw, doc


def authorize(root, state_id, authority_pin):
    raw, doc = read_policy(root)
    require(doc["stateId"] == state_id and doc["authoritySha256"] == authority_pin, "recovery policy mismatch")
    return raw


def record(root, transaction_id, policy_raw, journal_raw, permit, signature, public_der, outcome):
    """Write authorization evidence BEFORE journal removal. Existing record requires manual review."""
    custody.checked_digest(transaction_id)
    audit = p.private_directory(root / AUDIT)
    path = audit / (transaction_id + ".json")
    doc = dict(version=1, scope="R00_RECOVERY_PRE_CLEAR_AUDIT_ONLY", transactionId=transaction_id,
               policySha256=signed.sha(policy_raw), journalSha256=signed.sha(journal_raw),
               journalHex=journal_raw.hex(), permitHex=permit.hex(), signatureHex=signature.hex(),
               publicDerHex=public_der.hex(), outcome=outcome, journalClearConfirmed=False,
               releaseAuthorization=False, decision="HOLD")
    raw = encode(doc)
    write_new(path, raw, MAX_RECORD)
    p.sync_directory(audit)
    return signed.sha(raw)
