"""Offline validation of independently trusted GitHub metadata snapshots.
No GitHub credentials, HTTP requests, download, attestation or release authority.
"""
import hmac
import json
from pathlib import Path
import re
import sys

import r00_artifact_guard as policy
import r00_artifact_zip_custody as custody
import r00_artifact_signed_custody as signed

REPOSITORY_ID = 1424598620
WORKFLOW_ID = 388603385
WORKFLOW_PATH = ".github/workflows/ci.yml"
BRANCH = "integration/r00-consolidation-firewall-20261204"
MAX_METADATA = 2 * 1024 * 1024

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def parse_snapshot(path, trusted_sha):
    custody.checked_digest(trusted_sha)
    raw = custody.read_bounded(path, MAX_METADATA)
    require(hmac.compare_digest(signed.sha(raw), trusted_sha), "metadata snapshot digest mismatch")
    doc = json.loads(raw.decode("utf-8", errors="strict"), object_pairs_hook=policy.unique_pairs,
                     parse_constant=policy.nonfinite)
    require(isinstance(doc, dict), "invalid metadata object")
    return doc

def integer(value, expected):
    return type(value) is int and value == expected

def check_repository(value):
    require(isinstance(value, dict) and integer(value.get("id"), REPOSITORY_ID)
            and value.get("full_name") == custody.REPOSITORY, "repository mismatch")

def check_run(run, expected):
    require(isinstance(run, dict), "invalid run metadata")
    check_repository(run.get("repository"))
    check_repository(run.get("head_repository"))
    require(integer(run.get("id"), expected["runId"])
            and integer(run.get("run_attempt"), 1)
            and integer(run.get("workflow_id"), WORKFLOW_ID), "run identity mismatch")
    require(run.get("head_sha") == expected["headSha"] and run.get("head_branch") == BRANCH
            and run.get("path") == WORKFLOW_PATH, "run source mismatch")
    require(run.get("event") == "workflow_dispatch" and run.get("status") == "completed"
            and run.get("conclusion") == "success", "unqualified execution")

def validate_metadata(run, attempt, listing, expected, archive_sha, archive_bytes):
    custody.check_identity(expected)
    require(expected["runAttempt"] == 1, "reruns lack independent artifact-attempt binding")
    custody.checked_digest(archive_sha)
    require(type(archive_bytes) is int and 0 < archive_bytes <= custody.MAX_ZIP, "invalid archive size")
    check_run(run, expected)
    check_run(attempt, expected)
    require(isinstance(listing, dict) and isinstance(listing.get("artifacts"), list),
            "invalid artifact listing")
    artifacts = listing["artifacts"]
    require(type(listing.get("total_count")) is int and listing["total_count"] == len(artifacts)
            and 0 < len(artifacts) <= 100, "incomplete artifact listing")
    seen = set()
    for a in artifacts:
        require(isinstance(a, dict) and type(a.get("id")) is int and a["id"] > 0
                and a["id"] not in seen, "invalid or duplicate artifact ID")
        seen.add(a["id"])
    matches = [a for a in artifacts if a["id"] == expected["artifactId"]]
    require(len(matches) == 1, "artifact missing")
    artifact = matches[0]
    require(artifact.get("name") == expected["route"]
            and sum(a.get("name") == expected["route"] for a in artifacts) == 1,
            "artifact name mismatch or ambiguity")
    require(artifact.get("expired") is False and integer(artifact.get("size_in_bytes"), archive_bytes),
            "expired artifact or archive size mismatch")
    require(artifact.get("digest") == "sha256:" + archive_sha, "GitHub archive digest mismatch")
    origin = artifact.get("workflow_run")
    require(isinstance(origin, dict) and integer(origin.get("id"), expected["runId"])
            and integer(origin.get("repository_id"), REPOSITORY_ID)
            and integer(origin.get("head_repository_id"), REPOSITORY_ID)
            and origin.get("head_sha") == expected["headSha"] and origin.get("head_branch") == BRANCH,
            "artifact origin mismatch")
    return {"schemaVersion": 1, "scope": "R00_GITHUB_METADATA_CONSISTENCY_ONLY",
            "identity": dict(expected), "archiveSha256": archive_sha, "archiveBytes": archive_bytes,
            "metadataConsistent": True, "githubProvenanceVerified": False,
            "releaseAuthorization": False, "decision": "HOLD"}

def verify_snapshots(archive, anchor, trusted_anchor_sha, run, run_sha, attempt, attempt_sha,
                     listing, listing_sha, expected):
    # The caller must obtain all pins through an independently authenticated channel.
    run_doc = parse_snapshot(run, run_sha)
    attempt_doc = parse_snapshot(attempt, attempt_sha)
    list_doc = parse_snapshot(listing, listing_sha)
    data = custody.read_bounded(archive, custody.MAX_ZIP)
    record = validate_metadata(run_doc, attempt_doc, list_doc, expected, signed.sha(data), len(data))
    verified = custody.verify_zip(archive, anchor, trusted_anchor_sha, expected)
    require(verified["archiveSha256"] == record["archiveSha256"], "archive changed between checks")
    return dict(record, manifestSha256=verified["manifestSha256"], verifiedFiles=verified["verifiedFiles"],
                metadataPins={"run": run_sha, "attempt": attempt_sha, "listing": listing_sha},
                trustSource="CALLER_PINNED_SNAPSHOTS_NOT_DIRECT_API_AUTHENTICATION")
