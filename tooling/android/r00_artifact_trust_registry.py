"""Offline custody trust registry. No production or release authority."""
import hmac
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zipfile
import xml.etree.ElementTree as ET

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed

MAX_REGISTRY = 64 * 1024
MAX_KEYS = 64
MAX_REGISTRY_LIFETIME = 7 * 86400
MAX_KEY_LIFETIME = 90 * 86400
FIELDS = {"schemaVersion", "scope", "repository", "generation", "previousRegistrySha256",
          "issuedAt", "expiresAt", "keys", "releaseAuthorization"}
KEY_FIELDS = {"keySha256", "algorithm", "authority", "status", "notBefore", "notAfter", "routes"}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def parse_registry(raw, trusted_sha, min_generation, now):
    custody.checked_digest(trusted_sha)
    require(hmac.compare_digest(signed.sha(raw), trusted_sha), "registry digest mismatch")
    require(type(min_generation) is int and min_generation >= 1, "invalid generation floor")
    require(type(now) is int and now > 0, "invalid trusted clock")
    doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                     parse_constant=policy.nonfinite)
    require(isinstance(doc, dict) and set(doc) == FIELDS, "invalid registry schema")
    require(type(doc["schemaVersion"]) is int and doc["schemaVersion"] == 1
            and doc["scope"] == "R00_CUSTODY_TRUST_REGISTRY_ONLY"
            and doc["repository"] == custody.REPOSITORY
            and doc["releaseAuthorization"] is False, "invalid registry authority")
    gen = doc["generation"]
    require(type(gen) is int and gen >= min_generation, "registry generation below trusted floor")
    if gen == 1:
        require(doc["previousRegistrySha256"] is None, "unexpected predecessor")
    else:
        custody.checked_digest(doc["previousRegistrySha256"])
        require(doc["previousRegistrySha256"] != trusted_sha, "self predecessor")
    start, end = doc["issuedAt"], doc["expiresAt"]
    require(type(start) is int and type(end) is int and 0 < start <= now < end
            and end - start <= MAX_REGISTRY_LIFETIME, "invalid registry validity")
    keys = doc["keys"]
    require(isinstance(keys, list) and 0 < len(keys) <= MAX_KEYS, "invalid key inventory")
    seen = set()
    for key in keys:
        require(isinstance(key, dict) and set(key) == KEY_FIELDS, "invalid key record")
        pin = custody.checked_digest(key["keySha256"])
        require(pin not in seen, "duplicate key")
        seen.add(pin)
        require(key["algorithm"] == "Ed25519" and key["authority"] in ("EXPERIMENTAL_CUSTODY", "STABLE_RESERVED"),
                "invalid key authority")
        require(key["status"] in ("ACTIVE", "RETIRED", "REVOKED"), "invalid key state")
        a, b = key["notBefore"], key["notAfter"]
        require(type(a) is int and type(b) is int and 0 < a < b
                and b-a <= MAX_KEY_LIFETIME, "invalid key validity")
        routes = key["routes"]
        require(isinstance(routes, list) and 0 < len(routes) <= len(policy.POLICY)
                and all(isinstance(r, str) and r in policy.POLICY for r in routes)
                and len(set(routes)) == len(routes), "invalid key routes")
        require(key["authority"] != "STABLE_RESERVED" or key["status"] != "ACTIVE",
                "stable authority activation forbidden")
    return doc

def authorize(doc, key_sha, expected, envelope, now):
    custody.check_identity(expected)
    matches = [k for k in doc["keys"] if hmac.compare_digest(k["keySha256"], key_sha)]
    require(len(matches) == 1, "key not registered")
    key = matches[0]
    require(key["authority"] == "EXPERIMENTAL_CUSTODY" and key["status"] == "ACTIVE",
            "key authority inactive")
    require(expected["route"] in key["routes"], "key not permitted for route")
    require(key["notBefore"] <= now < key["notAfter"]
            and key["notBefore"] <= envelope["issuedAt"] < envelope["expiresAt"] <= key["notAfter"],
            "key validity mismatch")
    require(doc["issuedAt"] <= envelope["issuedAt"] and envelope["expiresAt"] <= doc["expiresAt"],
            "envelope outside registry validity")

def verify_rotation(previous_raw, previous_pin, current_raw, current_pin, now):
    """Compare authenticated snapshots. The previous snapshot may have expired."""
    previous = json.loads(previous_raw.decode("utf-8"), object_pairs_hook=policy.unique_pairs,
                          parse_constant=policy.nonfinite)
    require(isinstance(previous, dict) and type(previous.get("issuedAt")) is int, "invalid previous snapshot")
    old = parse_registry(previous_raw, previous_pin, 1, previous["issuedAt"])
    new = parse_registry(current_raw, current_pin, old["generation"] + 1, now)
    require(new["generation"] == old["generation"] + 1
            and new["previousRegistrySha256"] == previous_pin
            and new["issuedAt"] >= old["issuedAt"], "invalid registry rotation")
    indexed = {k["keySha256"]: k for k in new["keys"]}
    for key in old["keys"]:
        successor = indexed.get(key["keySha256"])
        require(successor is not None, "historical key removed")
        require(all(successor[f] == key[f] for f in ("algorithm", "authority", "notBefore", "notAfter", "routes")),
                "historical key policy changed")
        if key["status"] == "REVOKED":
            require(successor["status"] == "REVOKED", "revoked key reactivated")
        elif key["status"] == "RETIRED":
            require(successor["status"] in ("RETIRED", "REVOKED"), "retired key reactivated")
    return new

def authenticate_registered(archive, anchor, envelope, signature, public_key,
                            registry, trusted_registry_sha, min_generation,
                            expected, challenge, ledger, *, now=None):
    current = int(time.time()) if now is None else now
    registry_raw = custody.read_bounded(registry, MAX_REGISTRY)
    doc = parse_registry(registry_raw, trusted_registry_sha, min_generation, current)
    key = custody.read_bounded(public_key, 44)
    raw = custody.read_bounded(envelope, signed.MAX_ENVELOPE)
    sig = custody.read_bounded(signature, 64)
    key_sha = signed.sha(key)
    parsed = signed.parse_envelope(raw, expected, key_sha, challenge, current)
    authorize(doc, key_sha, expected, parsed, current)
    # Immutable snapshots in private temporary storage; avoid re-reading caller
    # supplied key/envelope/signature after authorization. ZIP/anchor hashes are
    # enforced by the underlying signed custody verifier.
    with tempfile.TemporaryDirectory(prefix="r00-trust-registry-") as tmp:
        root = Path(tmp).resolve()
        key_file, envelope_file, sig_file = root / "key.der", root / "envelope.json", root / "signature.bin"
        for path, data in ((key_file, key), (envelope_file, raw), (sig_file, sig)):
            path.write_bytes(data)
        receipt = signed.authenticate(archive, anchor, envelope_file, sig_file, key_file, key_sha,
                                      expected, challenge, ledger, now=now)
    final = int(time.time()) if now is None else now
    parse_registry(registry_raw, trusted_registry_sha, min_generation, final)
    authorize(doc, key_sha, expected, parsed, final)
    return dict(receipt, registrySha256=trusted_registry_sha, registryGeneration=doc["generation"],
                authority="EXPERIMENTAL_CUSTODY", registryTrustSource="CALLER_PIN_AND_FLOOR",
                decision="HOLD", releaseAuthorization=False)

def main():
    try:
        require(len(sys.argv) == 16, "expected ZIP, anchor, envelope, signature, public DER, registry, registry SHA, generation floor, challenge, ledger, run, attempt, artifact, commit, route")
        expected = dict(repository=custody.REPOSITORY, runId=int(sys.argv[11]),
                        runAttempt=int(sys.argv[12]), artifactId=int(sys.argv[13]),
                        headSha=sys.argv[14], route=sys.argv[15])
        result = authenticate_registered(*sys.argv[1:8], int(sys.argv[8]), expected,
                                         sys.argv[9], sys.argv[10])
        print(json.dumps(result, sort_keys=True))
        return 0
    except (OSError, ValueError, TypeError, KeyError, UnicodeError, RecursionError, RuntimeError,
            subprocess.SubprocessError, zipfile.BadZipFile, zipfile.LargeZipFile, ET.ParseError):
        print("BLOCK: R00 custody trust registry rejected", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
