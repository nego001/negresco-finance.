# R00 — Initial multiplatform portability inventory
Date: 2026-12-08. Inspected integration commit 6910e5d1a6946df6e110a9fda3d8ee7f43863017.
Owner request: parallel Android/Linux/Windows/macOS development within each active gate. This is structural audit only, permitted by docs/decisions/PARALLEL_PLATFORM_DEVELOPMENT_2026_12_08.md. R00 remains active; production HOLD. No framework selection, dependencies, desktop implementation or gate advancement.

## Verified tree inventory
Complete recursive tree (not truncated). apps/mobile is the only app directory. Root package.json is private ESM, Node >=22, test command node --test tests/*.test.mjs; 462 matching test files in the tree, not test methods and not executed. Mobile manifest: Expo ~54.0.0, React 19.1.0, React Native 0.81.4, TypeScript ~5.9.2, Expo secure-store, local-authentication, screen-capture, filesystem, print, sharing, updates and AsyncStorage. These dependencies identify integration boundaries, not verified secure storage implementations.

| Source directory | .mjs files |
|---|---:|
| agent-core | 19 |
| app-core | 1 |
| audit-core | 1 |
| auth-core | 1 |
| consent-core | 1 |
| contracts | 60 |
| module-registry | 1 |
| payment-core | 1 |
| preferences-core | 1 |
| security-core | 2 |
| Total | 88 |

No package-level package.json in these ten directories. The existing modules are not established standalone publishable packages. No desktop app found.

## Sampled source inspection: 16 of 88 modules
Candidate shared policy/data functions: app-core/orchestrator, audit-core/events, auth-core/session, consent-core/consent, contracts/finance, contracts/financial-state-v1, contracts/financial-export-v1, module-registry/registry, payment-core/idempotency, preferences-core/preferences, security-core/key-lifecycle, security-core/risk. Direct import/global inspection did not establish transitive portability or platform correctness. The financial export module imports financial-reports-v1; orchestrator imports agent policy and other shared modules. These dependencies must be followed before certification.

Explicit Node-specific dependencies:
- contracts/agent-cognitive-runtime-v1.mjs (blob 741d35b66bfe335f48102d938831ba82f04caa0a): node:worker_threads, node:os, node:perf_hooks, process.availableMemory. Requires appropriate runtime boundary; cannot assume browser or React Native compatibility.
- contracts/agent-cognitive-runtime-worker-v1.mjs (blob dfbb8930d7899ac4758e92d2d60ef0fdc28407af): node:worker_threads, node:perf_hooks and process memory/CPU measurements.
- contracts/agent-cognitive-authenticated-store-v1.mjs (blob 93b1e3f714f47c03ee4598a1068f8af543d9a388): node:fs/promises, node:path, node:crypto; directory fsync is explicitly skipped on Windows. Windows durability needs separate qualification, not assumed equivalent.
- agent-core/local-model-auto-runtime-v1.mjs (blob 9aea95359649f22c381a40bea6d81d6c663159f6): delegates to resource, lifecycle, pressure, energy and GPU policy modules; platform portability still unknown.

## Proposed audit follow-up
Classify all remaining modules and transitive imports; identify Node-only execution/storage boundaries; map mobile-specific interfaces to future adapter contracts; select a desktop architecture only after security/runtime/maintenance comparison. Do not reuse Node-only code directly in a webview or assume mobile storage or update controls transfer to desktop. Linux-first native QA, Windows/macOS separately. No plaintext fallback, production data, installation or release.

## Active blocker unchanged
R00.34R owner-host 8/8 and 2/2 real JAR transfer owner-reported at df515bd788e803c17d84d2d3dcb64cca32834b4b. Commit 6910e5d1a6946df6e110a9fda3d8ee7f43863017 added 37 intended offline regression methods, not executed; full old VM integration not rerun. Next run tooling/android/r00_owner_offline_regression.sh on owner host and reconcile canonical R00 evidence. This audit does not supersede DEVELOPMENT_STATE.json, close R00.34R or authorize R01. No tests or builds executed during inventory.
