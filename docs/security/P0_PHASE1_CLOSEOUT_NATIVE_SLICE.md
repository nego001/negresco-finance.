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
