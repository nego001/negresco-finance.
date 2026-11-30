# M219 — source input provenance manifest

Capture the exact expected Git HEAD and tree from a clean checkout, hash nine reviewed mobile inputs, and compare the npm manifest and lock against the already reviewed M148 SHA-256 pins. The existing contracts CI captures the actual checked-out revision, including the GitHub pull-request merge revision when applicable, and uploads the JSON manifest. No APK, signing, or build is performed. Seven unit methods use real disposable Git repositories to test capture, wrong commit, tracked/untracked changes, unreviewed dependency lock, missing inputs and wrong root.

Run locally from a trusted clean checkout using:
```sh
PYTHONDONTWRITEBYTECODE=1 python3 tooling/android/build_provenance_m219_test.py
PYTHONDONTWRITEBYTECODE=1 python3 tooling/android/build_provenance_m219.py "$(git rev-parse --show-toplevel)" "$(git rev-parse HEAD)"
```

The repository label is not remote authentication; the expected commit must be obtained from a trusted source. Git ignored files, native Gradle resolution, environment/toolchain, builder identity, build steps and generated artifacts are not covered by this manifest. This is not SLSA provenance, reproducibility, or a signed attestation. No release authorization is emitted. CI execution remains pending.
