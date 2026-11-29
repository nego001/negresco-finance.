# M184 — synthetic financial transaction history

Extend the isolated JNI ledger with typed lookup by ID and bounded keyset pagination (1–100 entries) ordered by numeric ID, optionally filtered by fixed category. Query values are bound, no free-form SQL or raw DB handle. One extra row detects next page without claiming more data. Numeric ID order is not date order; each call sees its own database state, not a multi-page snapshot, and later inserts behind the cursor will not appear in a continuing traversal. No schema, key, app, Expo or production data change.

Five new instrumented tests extend the existing six (all six preserved) and exact report inventory now requires 11 ledger cases, plus the 15 original database cases. Static contract target 1980. At staging, M183 contracts 1979/1979, five mandatory jobs passed, Expo retry and JNI runtime still executing; wait before moving branch. No claim of M184 runtime approval.
