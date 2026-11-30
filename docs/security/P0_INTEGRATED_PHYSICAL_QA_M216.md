# M216 — integrated physical QA harness (NOT RUN)

Two new opt-in instrumentation scenarios compose existing laboratory components. The first requires three manually approved biometric CryptoObject prompts: wrap a random disposable root secret, unwrap for explicit SQLCipher provisioning and synthetic migration, and unwrap again for reopen, signed fixture verification and exact migration replay. The expected migration digest is computed separately from fixed synthetic input. The second approves a wrap, then requires the operator to cancel the unwrap; no storage candidate may appear. All authority decisions remain HOLD. No app user records, production keys or Expo API are involved.

## Safe execution
Use ONLY a dedicated disposable Android 11+ test phone with an already enrolled strong biometric, JDK 17, Gradle 8.11.1 and Android SDK 36. Confirm there is exactly one intended physical device connected with adb devices -l; do not expose device serials in published evidence. Do not change biometric enrollment or clear a personal installation. Existing lab fixture directories must be absent; never delete unknown artifacts to force a pass. Existing lab Keystore alias is not automatically replaced or deleted. Emulator detection is heuristic, not hardware attestation.

From the repository root on the exact reviewed revision:
```sh
gradle -p tooling/sqlcipher-android-lab connectedDebugAndroidTest --no-daemon \
  -PnegrescoIntegratedPhysicalQa=true \
  -Pandroid.testInstrumentationRunnerArguments.class=com.negresco.finance.sqlcipher.lab.IntegratedPhysicalQaM216Test
```

Follow the on-screen system prompts. For the cancellation scenario approve only the first prompt and cancel the second. Retain sanitized JUnit reports and exact commit/artifact provenance. Verify each named test separately. Default CI intentionally skips both; M214's 105 mandatory non-manual scenarios remain unchanged. A manual opt-in result requires actual operator/device evidence; a passing build or emulator does not qualify a physical device.

Limitations: the root secret exists in native test memory after unwrap; no atomic operation-bound production authorization, hardware attestation, durable remote authority, physical process-death coverage, enrollment-change test, or release APK qualification. The local fixture signer is not a production independent service. This exercises only two partial flows in the ten-scenario M214 plan; neither is a physical PASS until actually executed. No physical device is connected here, and compilation/runtime of the new harness remain pending. No production permissions, merge or release.
