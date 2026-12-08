# Negresco Finance — Desktop multiplatform scope (2026-12-08)

Status: owner-requested scope extension, recorded as backlog; implementation NOT_STARTED.
Reference integration commit b54f271a1082c21f7edbb016c39bfe0acd91c9e8. Owner requested native desktop targets Windows, Linux and macOS in addition to existing Android. Existing queue R00–R16 unchanged; no new parallel implementation track. Canonical audit state remains authoritative. Production HOLD.

## Verified starting point

The integration tree has apps/mobile (Expo/React Native/TypeScript) and shared packages agent-core, app-core, audit-core, auth-core, consent-core, contracts, module-registry, payment-core, preferences-core and security-core. No desktop app or Tauri/Electron project was found in this tree. Shared package names do not prove portability; audit runtime imports, contracts, data formats and platform dependencies before reuse.

## Target architecture proposal

One common domain and deterministic financial/security contract layer, with per-platform adapters for protected storage, authentication, lifecycle, filesystem and updates. Android remains supported. Desktop shell technology remains undecided (evaluate Tauri/Rust + React and Electron against measurable security, accessibility, packaging, runtime and maintenance criteria). No dependency installation authorized by this record. Linux native integration with future Negresco OS is a target, not an existing feature.

- R01: platform storage and key lifecycle design; SQLCipher candidate across all targets; Android Keystore, Windows DPAPI/credential facilities, macOS Keychain and Linux Secret Service or explicit passphrase-based fallback, independently qualified. Fail closed if the chosen provider is unavailable; no plaintext fallback. User authentication and data encryption are separate controls.
- R02: portable encrypted data format, authenticated backup/restore and migration; cross-platform compatibility tests, anti-rollback and recovery per existing gate. No automatic unencrypted sync.
- R03: platform-specific signed packaging and update verification; Windows x64 installer, Linux x86_64 package (Arch/CachyOS first, other formats evaluated), macOS Apple Silicon and Intel feasibility and signing/notarization. Targets provisional until minimum OS/hardware and distribution requirements agreed. Separate native QA per OS. No release credentials in repo.
- R04–R15: domain features shared where feasible, platform UI and integration adapters tested separately; preserve existing authorization and consent boundaries.
- R16: release only after applicable gates, signed builds, independent platform QA and explicit owner authorization. Accessibility, keyboard navigation, secure session locking and offline behavior required for desktop.

No Linux namespace test qualifies Windows or macOS. Define independent threat models and OS-specific controls (e.g. Windows restricted processes/AppContainer where applicable, macOS sandbox/entitlements where applicable); compare required security properties, not identical mechanisms. No claim that any of these controls is already implemented.

## Immediate work unchanged

R00.34R: native Linux qualification. User reported CachyOS kernel 7.3.7-2, util-linux 2.42.4, OpenSSL 4.1.1, Python 3.14.10, git 2.56.1, curl 8.23.0, user.max_user_namespaces 47145 and LSM list capability,landlock,lockdown,yama,bpf. Unprivileged namespace command printed no error in user output, but exit status was not supplied. User machine has not been accessed by agent. Next verify explicit exit status and official artifact bytes without root or execution; separately review risk of privileged lab on daily-use host before any such command. Previous 4/4 official byte checks on hosted runner remain historical. Real integrated transfer remains pending. No app code, workflows or gate order changed.
