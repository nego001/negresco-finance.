# M217 — Release readiness evidence boundary

The offline checker reconciles candidate commit, required CI job inventory, production blockers, physical QA inventory and optional artifact SHA-256/size. It cannot authenticate CI metadata, APK signatures, build provenance or physical evidence. It never grants release authorization. A successful process exit means evidence consistency only, not release approval.

Run the negative controls with `python3 tooling/android/release_candidate_readiness_m217_test.py`. The existing contracts workflow invokes them automatically. To inspect a candidate, run `python3 tooling/android/release_candidate_readiness_m217.py <evidence.json> [candidate.apk]`.

Production remains HOLD. Physical QA and an independently verified, signed release candidate are required before any future release decision. No production data, device identifiers, keys or credentials are required by this checker.
