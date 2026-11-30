# M221 — reviewed npm lock component inventory

M219's seven unit tests passed in run 46332853792 but actual source capture failed. The original workflow ran Python tests before capture, with bytecode suppression limited to the capture step; the repository does not ignore __pycache__. This is a plausible cause, not established by the generic failure log. M221 captures immediately after checkout/setup and applies PYTHONDONTWRITEBYTECODE to the entire contracts job. Clean-tree and reviewed digest checks remain intact.

The new inventory reuses the existing strict npm lock policy and records each locked installation location, package name, version, HTTPS registry URL, SHA-512 integrity, dev/optional flags and declared dependency requirements. It preserves manifest and lock SHA-256 and a deterministic ordering. Two Node contracts check all 762 expected lock records and reject corrupt integrity or registry metadata. CI uploads the inventory alongside the source manifest.

This is lock metadata, not an installed-package audit, resolved dependency edge graph, complete SBOM, vulnerability scan or signed build attestation. Native resolved-module evidence remains separate under M220. No dependency changes, production permissions, APK, merge or release. New checks and the clean capture correction await CI.
