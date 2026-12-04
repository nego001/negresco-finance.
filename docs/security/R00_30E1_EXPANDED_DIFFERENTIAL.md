# R00.30E.1 — Expand inert differential to known historical inventory

Base e8c7c11c3045dc4e39d8278c5ec50bbfd406b8f2. Production HOLD. 37 remaining historical files converted to the pinned selector, 38 read references redirected, no assertions removed. The 5-file pilot now enumerates all 42 previously migrated Android/mobile/M161 files. Both modes run against the same inventory, TAP comparison M140/M142 remains fail-closed, active workflow and pinned fixture snapshots checked. M159 lab invokes the expanded differential without replacing active YAML; branch-specific trigger preserved, timeout increased to 35 minutes. No test execution, no CI dispatch, no approval. 457 top-level test files observed at base: coverage of all other consumers (including OTA and indirect references) not established; fullSuiteCovered remains false. No main/app/release/QA change.

## Inventory
- tests/android-apk-backup-resource-pins.test.mjs
- tests/android-apk-ci-permissions.test.mjs
- tests/android-cleartext-network-policy.test.mjs
- tests/android-compiled-backup-policy.test.mjs
- tests/android-compiled-network-policy.test.mjs
- tests/android-compiled-ota-manifest.test.mjs
- tests/android-compiled-ota-runtime.test.mjs
- tests/android-downloaded-apk-runtime-rehearsal.test.mjs
- tests/android-downloaded-expo-config-consistency.test.mjs
- tests/android-downloaded-preview-ota-isolation.test.mjs
- tests/android-draft-release-atomicity.test.mjs
- tests/android-draft-rest-crosscheck.test.mjs
- tests/android-explicit-release-tag.test.mjs
- tests/android-generated-ota-manifest.test.mjs
- tests/android-immutable-release-policy.test.mjs
- tests/android-no-debug-signed-publication.test.mjs
- tests/android-npm-lock-review-artifact.test.mjs
- tests/android-ota-release-signing.test.mjs
- tests/android-ota-runtime-override-firewall.test.mjs
- tests/android-ota-runtime-string-lock.test.mjs
- tests/android-postpublish-immutable-audit.test.mjs
- tests/android-publish-apk-identity.test.mjs
- tests/android-publish-apk-manifest-security.test.mjs
- tests/android-publish-artifact-reverification.test.mjs
- tests/android-publish-compiled-backup-xml.test.mjs
- tests/android-publish-compiled-network-xml.test.mjs
- tests/android-publish-compiled-ota-policy.test.mjs
- tests/android-publisher-backup-resource-gate.test.mjs
- tests/android-publisher-ota-runtime-proof.test.mjs
- tests/android-readonly-release-policy-credential.test.mjs
- tests/android-release-apk-debug-surface.test.mjs
- tests/android-release-bundle-consistency.test.mjs
- tests/android-release-collision-preflight.test.mjs
- tests/android-release-provenance.test.mjs
- tests/android-rest-authoritative-assets.test.mjs
- tests/android-signing.test.mjs
- tests/android-stable-npm-advisory-gate.test.mjs
- tests/android-stable-npm-lock-gate.test.mjs
- tests/android-strict-sha256-manifest.test.mjs
- tests/android-upgrade-313-preflight.test.mjs
- tests/guardiao_distribution_activation_m161.test.mjs
- tests/mobile-baseline.test.mjs
