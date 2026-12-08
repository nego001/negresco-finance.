# Negresco Finance — Parallel platform development within gates
Date: 2026-12-08. Owner request: develop platform versions in parallel while testing on Linux.

This supplements DESKTOP_MULTIPLATFORM_SCOPE_2026_12_08.md. The owner explicitly requested parallel versions; interpretation adopted here is platform work in parallel within the single active gate, not independent gate progression or bypass of R00. No authorization to release, install a production build, use real financial data, or relax security. Canonical gate order R00–R16 and HOLD unchanged. No separate product queue.

- R00: finish active R00.34R Android tooling qualification on CachyOS, reconcile firewall and outstanding canonical R00 items. Platform portability inventory and shared-contract assessment may be conducted as R00 audit work; no desktop product implementation or package installation yet.
- R01 onward: for each active gate, implement shared contracts once where appropriate; Android and Linux first physical validation where available, Windows/macOS native adapters and independent tests in parallel as applicable. Evidence is platform-specific; Linux host tests do not qualify the Linux app or other platforms.
- Retain existing Android functionality and require platform-specific threat models, storage, packaging and QA. Desktop framework selection remains open; assess actual code portability and architecture in the applicable gate. No desktop app claimed implemented.
- Do not silently alter canonical state or promote gates. Reconcile this decision with the canonical audit before R00 closure. Main and production HOLD preserved.
