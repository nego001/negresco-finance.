# M181 — isolate disposable biometric envelope across suspension

M179 CI 46209886304 six required jobs passed, 1976/1976 contracts and 12 actual gate scenarios. M180 active contracts 1967/1967 passed, real Android runtime still building.

In isolated SQLCipher lab, old unwrap read IV before prompt and ciphertext from caller-owned mutable array after prompt. Copy once before suspension, validate version/length on copy, use same owned snapshot for IV and body, return copies and clear owned frame on close. No change in wire format (5 magic/version + 12 IV + 32 ciphertext + 16 tag), AAD or key policy. This is not synchronization against concurrent mutation during the initial copy itself. Existing Android biometric key, strong prompt, lifecycle and GCM checks stay required. No Expo API, app source or production data changes.

Mandatory JVM compiles actual frame source and exercises nine scenarios with real JCE AES-256-GCM, generated throwaway software key and synthetic 32-byte payload: roundtrip, post-copy mutation, defensive slices, close, format, tampered IV/body/tag, wrong key, wrong AAD and distinct IV. No hardware/sensor proof, SQLCipher read/write or live key authorization. Android library compilation and tests pending. Target 1977 contracts. No production distribution.
