#!/usr/bin/env bash
# Offline, unprivileged regression. No downloads, mounting, or Gradle execution.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ $(id -u) == 0 ]]; then echo "Run as unprivileged owner" >&2; exit 1; fi
/usr/bin/python3 -B -m unittest -v \
  test_r00_owner_profiles.py test_r00_real_artifact_gate.py \
  r00_authenticated_pipeline.Tests.test_valid_signature \
  r00_authenticated_pipeline.Tests.test_signature_modified \
  r00_authenticated_pipeline.Tests.test_manifest_modified \
  r00_authenticated_pipeline.Tests.test_wrong_key_anchor \
  r00_authenticated_pipeline.Tests.test_signature_length \
  r00_authenticated_pipeline.Tests.test_valid_signature_unexpected_manifest \
  r00_authenticated_pipeline.Tests.test_substitute_key_and_signature \
  r00_authenticated_pipeline.Tests.test_forced_timeout_reaped
echo "OWNER_OFFLINE_REGRESSION=PASS"
