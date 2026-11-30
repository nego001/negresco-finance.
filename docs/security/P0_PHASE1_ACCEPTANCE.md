# Phase 1 — functional acceptance and release boundary

Status: HOLD until the candidate's exact CI and physical evidence are reviewed. Debug only. No merge or production authorization.

## Candidate evidence

- Previous integrated baseline: [CI 46341788565](https://github.com/nego001/negresco-finance./actions/runs/46341788565), 9/9 jobs, Expo instrumentation 170 passed, 6 skipped, 0 failed. This is not evidence for later commits.
- Central/dashboard/PDF baseline: [CI 46344168542](https://github.com/nego001/negresco-finance./actions/runs/46344168542). Verify final conclusion before incorporating its successor.
- Latest candidate adds selectable history, cancellation and read-only uncertainty resolution. Its integrated test `completeFinancialLifecycleReconcilesAcrossIndependentStorageInstances` is unexecuted at the time of writing.

## Automated candidate acceptance

- Exact candidate SHA: all nine CI jobs and Mobile static check successful; inspect native test counts and skipped cases.
- Integrated lifecycle test verifies persisted creation, exact history selection data, revision-bound correction, stale rejection, absence and historical committed evidence, injected interruption after mutation, PDF denial while pending, recovery, exact monthly and overall balances, report and PDF generation.
- Release AAR excludes all Debug classes, components and callable preview operations; no permission is unlocked.
- No regression in existing contract tests. Do not count physical-only skipped tests as passes.

## Physical acceptance (dedicated disposable Android 11+ device, strong biometric enrolled)

Record candidate SHA, APK SHA-256, signing certificate, build variant, device model, Android version, test timestamps and observed outcome. Use fake data only, no real banking accounts. Do not erase an existing demonstration or enroll a new biometric on a personal device solely for testing.

1. Cold launch: entering the Debug central does not create a database, prompt or grant authorization. Open each section; no financial results before consent.
2. Explicit provision, cancel biometric first, confirm no database was created; retry with consent. Reopen in a fresh session and verify the initial R$ 800,00 fixture balance.
3. Register R$ 500,00 income and R$ 125,50 expense in November 2026. Verify overall balance R$ 1.174,50 and monthly net R$ 374,50. Search expense, edit to R$ 100,00, then verify R$ 1.200,00 overall and R$ 400,00 monthly. Cancel a separate edit and confirm unchanged totals.
4. Select and explicitly delete the expense; verify R$ 1.300,00 overall and R$ 500,00 monthly. Review history and confirm no duplicate after repeat recovery. Test section switching and backgrounding clear displayed results. Verify process force-stop and reopen retain the committed data. Do not claim controlled process interruption mid-transaction without a dedicated fault harness.
5. Report 01/11/2026–30/11/2026: dated closing R$ 500,00. Select a local document provider, cancel biometric, confirm no financial content written (empty file may remain). Re-select destination and authorize PDF; open file and verify one A4 page, exact totals and fictitious/unencrypted warning. Delete only the disposable exported file when done.
6. Verify denied biometric, cancellation, background, no key export, and unusable key fail closed. Enrollment invalidation only on a disposable test device.
7. Record actual device observations, not expected values as evidence.

## Remaining security boundaries

- Software-key instrumentation is not physical biometric consent.
- New saved demos require schema version 1 and all four financial tables. A legacy version 0 or missing mandatory table blocks authenticated opening without automatic repair or migration. Two new instrumentation tests cover these denials. A whole-database rollback to a valid version 1 remains indistinguishable without independent authority; no certified power-loss protection.
- Real user data, migration, production authority and release publication remain prohibited. External PDF is plaintext after explicit consent.
- Actual process-kill at intermediate commit boundaries requires separate controlled evidence.

Freeze new product scope until candidate CI and physical QA are resolved. Fix observed blockers only. If a criterion cannot be demonstrated, record HOLD; do not relabel it as passed.
