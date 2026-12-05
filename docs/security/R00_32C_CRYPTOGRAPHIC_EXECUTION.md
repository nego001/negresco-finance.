# R00.32C — Signed custody and trust registry offline execution

Source commit 29717bcb7521c3322525e1454b72293319019ce4. Linux x86-64, Python 3.13.5, OpenSSL 3.5.5. Disposable local directory /tmp/r00-32-lab; stripped environment PATH=/usr/bin:/bin HOME=/tmp PYTHONDONTWRITEBYTECODE=1, /usr/bin/python3 -B. Verified previously recovered six source/test hashes and four additional blobs with git hash-object against the original inventory:

| Module | Source blob | Test blob |
|---|---|---|
| signed_custody | 96d7e90cd6384f91bf2151b7986e6622ad51ba6a | dac99f6321b5af124b7d1b2d51637eea92efad30 |
| trust_registry | 96f1395cc6e390f4f3dbc8f22c1ad1a7ce6d76a8 | 9a7622f584825cd0c6b46bf34affbbe1c0bfc034 |

Actual results: SignedCustodyTests: Ran 19 tests in 0.679s, OK. RegistryTests: Ran 23 tests in 0.051s, OK. Combined regression: `env -i PATH=/usr/bin:/bin HOME=/tmp PYTHONDONTWRITEBYTECODE=1 /usr/bin/python3 -B -m unittest r00_artifact_guard_test.ArtifactGuardTests r00_artifact_recipient_test.RecipientTests r00_artifact_zip_custody_test.ZipCustodyTests r00_artifact_signed_custody_test.SignedCustodyTests r00_artifact_trust_registry_test.RegistryTests`: Ran 101 tests in 0.875s, OK. Explicit class selection avoids duplicate discovery of imported SignedCustodyTests fixture. Zero failures/errors/skips reported. 101/189 unique tests approved; 88 pending. Test keys generated temporarily by OpenSSL, no production keys or real credentials; no CI dispatch, build or network API operation by suite. DNS resolution for github.com unavailable in execution container; full pinned runner not yet exercised. No source/test changes required in this batch. Next: persistent registry and witness tests (30 unique tests). Production HOLD.
