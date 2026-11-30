# M218 — offline Android release artifact verification

The new offline verifier checks a bounded private snapshot of a local APK against an independently supplied expected SHA-256. It checks ZIP inventory (manifest, primary DEX, no duplicate/unsafe names or encrypted entries), runs official Android SDK apksigner verify --verbose --print-certs, requires one signer, verified v2/v3 signature and an independently retained SHA-256 signing certificate pin, and compares aapt dump badging package, versionCode and versionName against the current app configuration. Debuggable artifacts are refused. SDK binaries/JDK and both expected digests must come from reviewed trusted sources, never from the candidate itself.

Run with the exact reviewed Android SDK build-tools directory:

```sh
python3 tooling/android/release_artifact_verification_m218.py candidate.apk EXPECTED_ARTIFACT_SHA256 TRUSTED_CERTIFICATE_SHA256 /trusted/android-sdk/build-tools/VERSION
```

The seven test methods use synthetic ZIP data and mocked SDK output, not a real signed APK. CI runs them in the existing contracts job; real SDK integration and actual release artifact verification have not been executed. A digest and certificate match do not prove the build came from the expected commit, reproducible compilation, trusted signing infrastructure, or complete manifest/permission security. The verifier always reports HOLD with releaseAuthorization=false even on a match. M217 remains a separate offline consistency checker. Physical qualification and production gates remain open; no release APK, signing key, merge or publication.
