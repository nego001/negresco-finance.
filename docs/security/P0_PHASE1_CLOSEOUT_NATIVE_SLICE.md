# Phase 1 closeout — functional native slice

The goal is to finish the existing foundation, not increase the milestone counter. The actual Expo Android module Debug activity now creates three fixed synthetic financial records in one SQLCipher transaction after an OS-backed per-use biometric operation; a second biometric operation reopens the encrypted file read-only and verifies the exact records before showing a synthetic overview. No passphrase String is constructed by this code. Existing disposable key/file cleanup remains mandatory and Release AAR isolation includes the new class. Three actual Android instrumentation tests target reopen, duplicate creation and altered rows. CI and device execution of this new slice are pending.

This is a narrow Debug integration, not the full financial engine or production storage. The non-exported QA Activity can now also be launched through an explicit Home button in Android Debug. A separate variant-specific Expo module exposes a zero-argument navigation function in Debug; Release contains only an empty autolinking registration, with no callable preview function or QA Activity. Native launch checks foreground activity/window and lifecycle; opening the screen does not start biometric enrollment or create a database. The native button still requires two real biometric operations. No real user entry, persistent user data, financial operation API, key export, migration or production authority is enabled.

Closeout order:
1. Debug Home entry and native fixed-data flow implemented; verify compilation, navigation and device runtime before acceptance.
2. Reuse the validated ledger semantics for local entries/history and secure persistent storage; review operation identity, recovery and actual key custody before accepting real input.
3. Validate operation-bound strong authentication, lifecycle, key invalidation and safe migration in the actual app.
4. Run physical positive/negative QA on a dedicated test device; verify exact candidate APK signing and provenance. Resolve or explicitly record unmet production authority requirements.
5. Close Phase 1 only after functional and security acceptance criteria are actually demonstrated. No new independent audit-only milestones unless needed to fix a concrete blocker.

No production grant, release APK, publication, merge or physical QA claim.

## Functional entry registration (Debug)

Before the first biometric prompt, the native user can explicitly choose up to three fixed synthetic entries: R$250 income, R$35 food, R$15 transport. The selection is frozen through both biometric callbacks. The first authenticated flow creates the base ledger and atomically appends the chosen batch; the second keyed read-only reopen verifies the exact expected rows and recomputes income, expenses and history. The displayed result is cleared on backgrounding. All fixture storage and the key are still removed after the run, and real input is intentionally unavailable. Three additional instrumentation methods cover eight selection combinations, duplicate batch rejection, and rollback after an injected SQL insertion failure. New device/CI execution remains pending.

## Saved synthetic demonstration

A non-exported Debug screen now supports explicit one-time provisioning with a dedicated per-use AndroidKeyStore AES-GCM alias (Android 11+), a random 32-byte SQLCipher key and a fixed no-backup namespace. The encrypted key envelope is forced to disk and atomically published after database creation and checks. Existing-only read requires a fresh biometric CryptoObject, compares the envelope again under a cooperative file lock, checks SQLCipher integrity and exact supported synthetic rows, and returns the summary on the native screen only. No data or key crosses Expo. Background revokes the pending attempt and clears the displayed summary. Missing keys or incomplete files hold; there is no auto-reset, migration, arbitrary entries, independent anti-rollback authority or certified power-loss durability. There is no Release component. Four Android tests use a disposable software key for storage cases and verify idle launch has no side effects; actual hardware biometric and process-restart qualification still require execution. CI pending.

## Incremental saved entries

The saved Debug screen now exposes an explicit APPEND action with fresh per-use biometric decryption, selection captured before authentication, existing-only database open, exact row validation and an atomic insertion batch. A batch containing any already-present preset is rejected without inserting new rows. Read-only reopening remains separate. The same wrapped key and database namespace are retained, with no re-provisioning or overwrite. If confirmation is lost, the UI directs the user to reopen and inspect rather than blindly retry. Three new Android storage tests cover successive writes across instances, mixed duplicate/new rejection, and wrong-key rejection. Only three fixed additional presets are supported; arbitrary values, deletion, production data and physical qualification remain out of scope.

## Custom synthetic entries

The Debug native form validates amounts, categories, descriptions and dates. A new authenticated write action binds an immutable UUID and payload to the operation; an exact replay in the same Activity returns the existing entry, while a conflicting payload is rejected. The encrypted database combines preset and custom totals with negative balances supported; at most 30 custom rows are displayed. Legacy absent custom tables are interpreted as empty, not proof of integrity or anti-rollback. No persistent pending intent across process death, no arbitrary real data authorization, no Release access. Four added Android instrumentation tests cover exact replay, conflicting payload, totals, rollback and integrated reopen. Compilation and physical qualification pending. Branch staged separately to preserve the base PR CI.

## Authenticated history search

The new Debug search uses a fresh biometric CryptoObject and existing-only read-only SQLCipher access. The verified custom snapshot supports case/accent-insensitive description search, category, inclusive date range and 20-row pages (up to 1000 entries). Filtered totals cover all matching rows, not just a page. UUIDs identify records for future management; the result and filters are cleared on backgrounding. Fixed demonstration rows remain separate. Four added Android tests cover filters, pagination, invalid dates, wrong key and preservation of encrypted history. No editing, deletion, persistent pending UUID or production authorization is added by this change. New tests pending CI.
