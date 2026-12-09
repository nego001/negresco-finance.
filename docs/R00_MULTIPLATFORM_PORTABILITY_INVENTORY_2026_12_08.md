# R00 — Multiplatform portability inventory (88/88 classified)
Date: 2026-12-08. Initial inspection at `6910e5d1a6946df6e110a9fda3d8ee7f43863017`; complete 88/88 static + transitive classification completed at `77780bdfa70ef7a018bd88e3befcd175a922e170`.
Owner request: parallel Android/Linux/Windows/macOS development within each active gate. This is structural static audit only, permitted by `docs/decisions/PARALLEL_PLATFORM_DEVELOPMENT_2026_12_08.md`. R00 remains active; R01–R16 LOCKED; production HOLD. No framework selection, dependencies, desktop implementation or gate advancement.

## Verified tree inventory (88/88 modules classified)
Complete recursive tree of `packages/` (not truncated). `apps/mobile` is the only app directory. Root `package.json` is private ESM, Node >=22, test command `node --test tests/*.test.mjs`; 462 matching test files in the tree (structural count, not full suite execution). Mobile manifest: Expo ~54.0.0, React 19.1.0, React Native 0.81.4, TypeScript ~5.9.2, Expo secure-store, local-authentication, screen-capture, filesystem, print, sharing, updates and AsyncStorage. No package-level `package.json` in the ten directories; no desktop app exists in this tree.

Static import + global + transitive dependency closure over all **88** `.mjs` files across the ten `packages/` directories (0 unresolved relative imports, 0 external npm package imports, 0 Web/DOM globals `window`/`document`/`localStorage`/`navigator`/`crypto.subtle`):

| Source directory | Total `.mjs` | Pure portable candidate | Direct Node-only | Transitive Node-only |
|---|---:|---:|---:|---:|
| `packages/agent-core` | 19 | 2 | 9 | 8 |
| `packages/app-core` | 1 | 1 | 0 | 0 |
| `packages/audit-core` | 1 | 1 | 0 | 0 |
| `packages/auth-core` | 1 | 1 | 0 | 0 |
| `packages/consent-core` | 1 | 1 | 0 | 0 |
| `packages/contracts` | 60 | 54 | 6 | 0 |
| `packages/module-registry` | 1 | 1 | 0 | 0 |
| `packages/payment-core` | 1 | 1 | 0 | 0 |
| `packages/preferences-core` | 1 | 1 | 0 | 0 |
| `packages/security-core` | 2 | 2 | 0 | 0 |
| **Total** | **88** | **65 (73.9%)** | **15 (17.0%)** | **8 (9.1%)** |

## Classification details

### 1. Pure portable candidates — 65/88 modules
No direct or transitive `node:*` imports, no Node globals (`process.`, `Buffer`, `require`, `__dirname`), and no Web/DOM globals:
- **100% pure across 8 core directories (9/9):** `app-core` (1), `audit-core` (1), `auth-core` (1), `consent-core` (1), `module-registry` (1), `payment-core` (1), `preferences-core` (1), `security-core` (2).
- **`packages/contracts` (54/60):** all financial domain, state, export, reports, identity, consent, security policy and contract schemas outside the 6 Node-only cognitive runtime/storage modules below.
- **`packages/agent-core` (2/19):** `packages/agent-core/src/fixture-financial-verification-v1.mjs`, `packages/agent-core/src/policy.mjs`.

*Audit limit:* static portability does not prove runtime behavior, numeric edge cases, or storage/crypto compliance on Android/Linux/Windows/macOS; each platform still requires independent tests in applicable gates.

### 2. Direct Node-only boundaries — 15/88 modules
Require explicit platform adapters or host-runtime boundaries (cannot be assumed compatible with React Native, WebView, or unadapted desktop renderers):

**`packages/agent-core` (9):**
- `local-model-energy-v1.mjs`: `node:fs/promises`, `node:os`, `node:timers/promises` (Linux-specific probes)
- `local-model-gpu-v1.mjs`: `node:fs/promises`, `node:os`, `node:path` (Linux-specific probes)
- `local-model-resources-v1.mjs`: `node:fs/promises`, `node:os`, `Buffer`, `process.` (Linux-specific probes)
- `supervised-model-coordinator-v1.mjs`: `node:crypto`, `node:perf_hooks`
- `local-model-v1.mjs`: `node:perf_hooks`, `Buffer`
- `local-model-adaptive-v1.mjs`, `local-model-council-v1.mjs`, `local-model-queue-v1.mjs`: `node:perf_hooks`
- `local-model-lifecycle-v1.mjs`: `Buffer`

**`packages/contracts` (6):**
- `agent-cognitive-authenticated-store-v1.mjs`: `node:crypto`, `node:fs/promises`, `node:path`, `process.platform` (directory `fsync` skipped on `win32` — Windows durability requires separate qualification)
- `agent-cognitive-recovery-v1.mjs`: `node:crypto`, `node:fs/promises`, `node:path`, `process.platform` (`fsync`/`win32` handling)
- `agent-cognitive-lease-v1.mjs`: `node:crypto`, `node:fs/promises`, `node:path`, `process.platform` (`linux` handling)
- `agent-cognitive-integrity-v1.mjs`: `node:crypto`, `Buffer`
- `agent-cognitive-runtime-v1.mjs`: `node:os`, `node:perf_hooks`, `node:worker_threads`, `process.availableMemory`
- `agent-cognitive-runtime-worker-v1.mjs`: `node:perf_hooks`, `node:worker_threads`, `process.`

### 3. Transitive Node-only boundaries — 8/88 modules
No direct `node:*` imports, but transitively import `direct_node_only` modules inside `packages/agent-core`:
- `packages/agent-core/src/local-model-auto-runtime-v1.mjs`
- `packages/agent-core/src/local-model-conversation-v1.mjs`
- `packages/agent-core/src/local-model-group-v1.mjs`
- `packages/agent-core/src/local-model-memory-v1.mjs`
- `packages/agent-core/src/local-model-peer-dialogue-v1.mjs`
- `packages/agent-core/src/local-model-pressure-v1.mjs`
- `packages/agent-core/src/local-model-revision-v1.mjs`
- `packages/agent-core/src/local-specialist-evaluation-v1.mjs`

## Architectural implications for future gates (no implementation in R00)
- **Shared core boundary:** the 65 pure modules are the primary candidate shared core for Android, Linux, Windows and macOS.
- **Adapter isolation:** the 23 Node-dependent modules (15 direct + 8 transitive) concentrate in local AI runtime/telemetry (`agent-core`, 17/19) and cognitive persistence/workers (`contracts`, 6/60). Separating `perf_hooks`/`Buffer`/`crypto` behind narrow adapters and isolating OS-specific filesystem/GPU/energy probes per OS (`linux`, `win32`, `darwin`, Android) will be needed in their respective gates (R01 storage/security, R07+ agents).
- **Desktop decision deferred:** architecture comparison (Tauri/Rust+React vs. Electron) remains deferred to the applicable gate; Linux-first physical QA, independent Windows/macOS qualification, fail-closed storage without plaintext fallback.

## Active gate status
R00 remains active (`IN_PROGRESS`). R00.34R offline regression 37/37 PASS at `68f36522` (recorded in `77780bdf`); old VM full integration remains not rerun. See `docs/R00_CANONICAL_RECONCILIATION_2026_12_08.md` for canonical R00 reconciliation and the 2 remaining firewall contracts pending migration. This inventory does not supersede `DEVELOPMENT_STATE.json`, close R00, or authorize R01.
