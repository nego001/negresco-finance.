# Physical QA evidence — 2026-11-30

Status: FUNCTIONAL_MANUAL_BATCH_COMPLETE_WITH_RESERVATIONS; release HOLD.

## Exact build and automated evidence
- AAD-fix candidate: bcce4af35e77ca9800ee6003ff63969eebab91cc; CI 46430358435 (9/9), static 46430358437 passed.
- V5/build 16: 9ce3c8a8234fc51d5a167cf319c9c6cbfcb8271f; run 46430849547.
- V6/build 17: 0f86ef21df9deb99f1350320e03e644fdc91de53; run 46459529603 successful, artifact 15398651641; CI 46459529701 (9/9), static 46459529677 passed.
- Synthetic Debug package com.negresco.finance.phase1qa; V6 capture overlay is restricted to isolated debuggable central. Main tracked mobile source unchanged from AAD candidate.
- Evidence is user-reported terminal output, screenshots and exported PDF in conversation. No raw personal-device logs or screenshots stored here. Artifact digest is not the installed APK digest. Installed certificate, exact APK SHA-256, Android version and device model not independently bound in this record. Native test totals/skips not re-extracted; do not count skipped tests as passes.

## Observations
| Check | Observed | Disposition |
|---|---|---|
| Initial absent, cancel provision, authorized creation, reopen | Four V5 script PASS messages; R$800 initial | PASS observed |
| V5 persistence | Script HOLD when UI unavailable; later manual R$800 after reopening | PASS manual, automated HOLD retained |
| V6 upgrade | Existing demo and R$800 dashboard | PASS observed |
| Capture | Central screenshots received | PASS QA only |
| Create expense | FOOD R$500, total R$300 | PASS; category differed from initial intent |
| History and edit | One result; edit FOOD R$500 to R$100, R$700 total, revision 1 | PASS |
| Create income | SALARY R$500, R$1200 total, two custom rows | PASS |
| Logical delete | R$1300 total, R$500 monthly, four active rows | PASS active projection; physical immutable audit trail not independently inspected |
| Edit category | SALARY to TRANSPORT: R$300 total, -R$500 monthly; restored SALARY: R$1300 | PASS |
| Uncertain edit | EDIT absent, form released by read-only inspection | PASS read-only resolution |
| Attempted cancel edit | Salary remains R$500; uncertain form required read-only inspection | PASS unchanged amount; cancellation path/automatic release HOLD |
| Report November | R$500 dated closing, R$800 undated separate, one active dated row | PASS |
| PDF picker cancel | Export not initiated, confirmation disabled | PASS picker; biometric cancel after destination not independently shown |
| PDF export | First attachment empty; retry Relatorio-QA-V6.pdf contains one page, R$500 closing, plaintext/fictitious warning | PASS successful retry; empty-file UX issue |
| Background | Dashboard values cleared on return without authentication | PASS observed |
| Section switch | Summary cleared moving from History to Reports | PASS observed transition; return to History not separately evidenced |
| Final reopen | R$1300 total, R$1500 income, R$200 expense, R$500 monthly, four active rows | PASS manual; recents dismissal not controlled force-stop evidence |

## Follow-up (no extra manual loop now)
- Make date entry forgiving with unambiguous normalization, field-level validation, decimal input; integer amounts are already valid under parser contract.
- Detect no-op edits before biometric dispatch and give explicit message. Do not weaken revision checks or uncertainty handling. Initial no-op hypothesis not proven.
- Investigate why attempted edit cancellation produced an uncertain dispatched request; do not auto-discard a genuinely dispatched operation.
- Clarify destination selection vs actual PDF write, cancellation and empty placeholder files.
- Maintain synthetic-only capture overlay, no production relaxation.
- Acceptance protocol used a different expense fixture (R$125.50); actual physical sequence used R$500 then R$100. Do not report exact protocol as fully executed.
- Remaining release gates: exact installed metadata, controlled force-stop evidence for final state, biometric-denial and unusable-key/enrollment cases where safe, PDF biometric cancellation, legacy migration, rollback authority and interrupted-commit/power-loss limitations. No real user data, production authority, Release or merge authorized.
