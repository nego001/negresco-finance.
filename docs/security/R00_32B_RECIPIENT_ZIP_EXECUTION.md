# R00.32B — Recipient and ZIP custody offline execution

Source commit 29717bcb7521c3322525e1454b72293319019ce4. Local Linux Python 3.13.5 execution from disposable directory /tmp/r00-32-lab, environment stripped (PATH=/usr/bin:/bin HOME=/tmp PYTHONDONTWRITEBYTECODE=1), /usr/bin/python3 -B -m unittest. Six source/test blobs independently checked using git hash-object against pinned inventory:

| Module | Source blob | Test blob |
|---|---|---|
| guard | 102c532d01daefa602bda96af348f5c331c5a57f | fa3ce146c6bffbc4d249b94b20704d1cf1b5db7c |
| recipient | ca896797142d576a5aa32984bf28d58cc91ca009 | d5a5d3d9e2d29edf8c635702e9f62bddd4ea9655 |
| zip_custody | fee3b7bc8a3780800002370b56827ea7b435b58c | 17ac2f3179caec8390766e168a045f627e795f98 |

Actual recipient execution: Ran 18 tests in 0.065s, OK. Actual ZIP custody execution: Ran 25 tests in 0.139s, OK. Combined regression command `env -i PATH=/usr/bin:/bin HOME=/tmp PYTHONDONTWRITEBYTECODE=1 /usr/bin/python3 -B -m unittest r00_artifact_guard_test r00_artifact_recipient_test r00_artifact_zip_custody_test`: Ran 59 tests in 0.230s, OK. Zero failures, errors or skips reported. Cumulative unique tests 59/189, remaining 130. Tested synthetic data only; no real GitHub ZIP, Android report, production key, credentials or CI. Direct DNS resolution of github.com remains unavailable in execution container. Full pinned runner not exercised. No source/test changes required by this batch. Next: signed custody and registry synthetic tests with ephemeral Ed25519 keys. Production HOLD.
