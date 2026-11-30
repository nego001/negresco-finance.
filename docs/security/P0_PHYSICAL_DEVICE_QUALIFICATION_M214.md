# M214 — financial qualification evidence and physical-device plan

## Automated evidence (not physical QA)
At baseline M213 (04f0f5c25c0c7756ac0b06affb29414f0e0a82b2), the M206 CI passed 9/9; M207 SQLCipher emulator passed, broader later CI was incomplete. The new exact inventory contains 105 named Android tests across six financial test classes: 68 ledger, 6 adapter, 6 Keystore diagnostic, 8 provisioning candidate, 8 migration, 9 signed authority. CI audits XML after the existing SQLCipher emulator run and retains reports on success or failure. An unrelated skipped test cannot substitute for a named financial scenario; missing, duplicate, failed, skipped or unknown targeted cases block qualification. The auditor has six offline test methods and does not authenticate the origin of an arbitrary XML supplied manually. All new checks await CI. Do not equate successful emulator or AAR isolation evidence with a qualified physical release APK.

## Physical-device protocol — NOT RUN
Use a dedicated disposable test installation and synthetic data only; never clear an existing personal finance installation or enroll/remove biometrics on a personal device merely to run QA. No physical device is connected to the current workflow. Existing Debug-only manual QA activities can exercise their existing Keystore primitives, but they do not exercise the complete M207/M211/M212/M213 composition. A dedicated integrated physical test harness is still needed. No production release APK has been qualified.

Record the exact tested commit, artifact SHA-256, device model (not serial/IMEI), Android API and patch level, build variant, scenario identifier, result (PASS/FAIL/BLOCKED/NOT_RUN), date and sanitized observation. No keys, biometric images, identifiers, balances or real data in reports. A missing result is NOT_RUN, never PASS.

| ID | Physical scenario | Expected result | Initial state |
|---|---|---|---|
| P01 | Strong enrolled biometric and exact CryptoObject | Scoped native fixture verification, no JS grant | NOT_RUN |
| P02 | Cancel or reject biometric prompt | No secret release or transaction | NOT_RUN |
| P03 | Background/stop/destroy during prompt | Revoked attempt; no late success | NOT_RUN |
| P04 | Expired attempt and repeated callback | No renewed permission | NOT_RUN |
| P05 | Invalidated key in dedicated test environment | Preserve encrypted artifacts; hold | NOT_RUN |
| P06 | Native encrypted database reopen, wrong key, corrupt page | Valid fixture opens; negative cases hold | NOT_RUN |
| P07 | Actual process death at provision/migration boundaries | Recover verified state or preserve pending state | NOT_RUN |
| P08 | Independent pinned authority and replaced snapshot | Reject divergence; no grant on match | NOT_RUN |
| P09 | Repeat/parallel operations and migration | No duplicate commit or blind retry | NOT_RUN |
| P10 | Release candidate audit and upgrade compatibility | No Debug fixture or unintended grant; exact artifact evidence | NOT_RUN |

M214 does not fulfill the production readiness gates. M211 uses synthetic root keys, M212 synthetic input and simulated exceptions, and M213 a local authority fixture. Prior pending CI results must be reconciled before expanding the stack. Any future physical run needs explicit test-device access and a reviewed disposable harness. No production changes, merge, release, or authority grant.
