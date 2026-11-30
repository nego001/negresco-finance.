# Phase 1 closeout — functional native slice

The goal is to finish the existing foundation, not increase the milestone counter. The actual Expo Android module Debug activity now creates three fixed synthetic financial records in one SQLCipher transaction after an OS-backed per-use biometric operation; a second biometric operation reopens the encrypted file read-only and verifies the exact records before showing a synthetic overview. No passphrase String is constructed by this code. Existing disposable key/file cleanup remains mandatory and Release AAR isolation includes the new class. Three actual Android instrumentation tests target reopen, duplicate creation and altered rows. CI and device execution of this new slice are pending.

This is a narrow Debug integration, not the full financial engine or production storage. The existing non-exported QA Activity remains accessible through dedicated instrumentation only; no new Expo navigation, operation API, real user entry, persistent user data, key export, migration or production authority is enabled.

Closeout order:
1. Complete Debug end-to-end native financial flow from app UI, with explicit safe entry point and fixed test data.
2. Reuse the validated ledger semantics for local entries/history and secure persistent storage; review operation identity, recovery and actual key custody before accepting real input.
3. Validate operation-bound strong authentication, lifecycle, key invalidation and safe migration in the actual app.
4. Run physical positive/negative QA on a dedicated test device; verify exact candidate APK signing and provenance. Resolve or explicitly record unmet production authority requirements.
5. Close Phase 1 only after functional and security acceptance criteria are actually demonstrated. No new independent audit-only milestones unless needed to fix a concrete blocker.

No production grant, release APK, publication, merge or physical QA claim.
