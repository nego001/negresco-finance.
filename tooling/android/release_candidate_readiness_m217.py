"""Offline release evidence consistency check; never authorizes distribution."""
import hashlib
import json
import pathlib
import re
import sys

JOBS = frozenset(("contracts", "expo-native-diagnostic-compile",
    "expo-native-diagnostic-emulator", "native-lock-spike",
    "native-lock-android-lab", "native-lock-android-emulator",
    "sqlcipher-android-lab", "sqlcipher-android-emulator", "authority-postgres-lab"))
GATES = frozenset(("key-custody", "strong-authentication", "encrypted-storage",
    "integrity-authority", "transaction-recovery", "physical-qa"))
PHYSICAL = frozenset(f"P{i:02d}" for i in range(1, 11))

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def hex_value(value, length):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{" + str(length) + "}", value) is not None

def inspect(evidence, artifact=None):
    require(isinstance(evidence, dict) and evidence.get("schemaVersion") == 1
            and evidence.get("scope") == "OFFLINE_CONSISTENCY_ONLY", "invalid schema")
    require(evidence.get("releaseAuthorization") is False, "unexpected authorization")
    commit = evidence.get("commit")
    require(hex_value(commit, 40), "invalid candidate commit")
    apk = evidence.get("artifact")
    jobs = evidence.get("jobs")
    gates = evidence.get("productionGates")
    physical = evidence.get("physical")
    require(isinstance(jobs, dict) and set(jobs) == JOBS, "CI inventory mismatch")
    require(isinstance(gates, dict) and set(gates) == GATES, "production inventory mismatch")
    require(isinstance(physical, dict) and set(physical) == PHYSICAL, "physical inventory mismatch")
    require(all(v in ("HOLD", "NOT_REVIEWED") for v in gates.values()), "unsupported production claim")
    require(all(v in ("PASS", "FAIL", "PENDING", "NOT_RUN", "CANCELLED") for v in jobs.values()), "invalid CI state")
    require(all(v in ("NOT_RUN", "BLOCKED") for v in physical.values()), "unreviewed physical claim")
    blockers = []
    if any(v != "PASS" for v in jobs.values()):
        blockers.append("CI_INCOMPLETE")
    # CI status is supplied metadata; not a verified Actions API response.
    if apk is None:
        require(artifact is None, "artifact metadata missing")
        blockers.append("NO_RELEASE_ARTIFACT")
    else:
        require(isinstance(apk, dict) and apk.get("commit") == commit
                and apk.get("variant") == "release"
                and hex_value(apk.get("sha256"), 64)
                and type(apk.get("bytes")) is int
                and 0 < apk["bytes"] <= 1_073_741_824, "invalid artifact metadata")
        if artifact is None:
            blockers.append("ARTIFACT_NOT_INSPECTED")
        else:
            path = pathlib.Path(artifact)
            require(path.is_file() and not path.is_symlink() and path.suffix == ".apk", "invalid local artifact")
            digest = hashlib.sha256()
            total = 0
            with path.open("rb") as stream:
                while chunk := stream.read(1024 * 1024):
                    total += len(chunk)
                    require(total <= apk["bytes"], "artifact length mismatch")
                    digest.update(chunk)
            require(total == apk["bytes"] and digest.hexdigest() == apk["sha256"], "artifact mismatch")
    blockers.extend(("ARTIFACT_SIGNATURE_AND_BUILD_PROVENANCE_UNVERIFIED",
                     "PHYSICAL_QUALIFICATION_REQUIRED", "PRODUCTION_GATES_HOLD"))
    return {"decision": "HOLD", "releaseAuthorization": False, "blockers": blockers}

def main():
    try:
        require(len(sys.argv) in (2, 3), "expected evidence JSON and optional local APK")
        manifest = pathlib.Path(sys.argv[1])
        require(manifest.is_file() and not manifest.is_symlink()
                and 0 < manifest.stat().st_size <= 65536, "invalid evidence manifest")
        result = inspect(json.loads(manifest.read_text(encoding="utf-8")),
                         sys.argv[2] if len(sys.argv) == 3 else None)
        print(json.dumps(result, sort_keys=True))
        # Successful inspection is still a release HOLD.
        return 0
    except (OSError, ValueError, TypeError):
        print("BLOCK: invalid or inconsistent release evidence", file=sys.stderr)
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
