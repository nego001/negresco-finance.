package com.negresco.finance.security

import android.content.ContentValues
import java.io.File
import net.zetetic.database.sqlcipher.SQLiteDatabase

/**
 * R01.1 — Incremental Android SQLCipher promotion implementing NativeVaultStorageContractV1.
 *
 * Promotes the core transactional SQLCipher 4.19.1 adapter logic from
 * tooling/sqlcipher-android-lab (M203/M207/M211) into the main Expo module's
 * isolated debug source set while M164/M170/M209 release dependency gates remain
 * active pending physical Android QA.
 *
 * Security invariants:
 * - Official SQLCipher 4.19.1 only (WAL + FULL sync + PRAGMA cipher_integrity_check).
 * - Zero plaintext fallback; rejects empty/short keys.
 * - Strictly isolates rows by accountId and enforces single-use operation authorization.
 * - Zeroes key ByteArray immediately in finally blocks.
 * - Checks cancellation before setTransactionSuccessful(); rolls back atomically on abort.
 */
internal class AndroidSqlCipherVaultAdapterV1(
  private val accountId: String,
  private val dbFile: File,
  private val unwrapHardwareKey: () -> ByteArray?,
) : NativeVaultStorageContractV1 {

  private val consumedOperations = mutableSetOf<String>()
  @Volatile
  private var locked: Boolean = false

  private fun <T> withEncryptedDb(block: (SQLiteDatabase) -> T): NativeVaultStorageContractV1.Outcome<T> {
    if (locked) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.VAULT_LOCKED,
        "Vault is locked",
      )
    }
    val keyBytes = unwrapHardwareKey()
      ?: return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
        "Android Keystore hardware key unavailable; plaintext fallback forbidden",
      )
    if (keyBytes.size < 32) {
      keyBytes.fill(0)
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
        "Key shorter than 256 bits rejected fail-closed",
      )
    }
    var db: SQLiteDatabase? = null
    return try {
      dbFile.parentFile?.mkdirs()
      db = SQLiteDatabase.openOrCreateDatabase(dbFile.absolutePath, keyBytes, null, null)
      db.rawExecSQL("PRAGMA journal_mode = WAL;")
      db.rawExecSQL("PRAGMA synchronous = FULL;")
      db.rawExecSQL("PRAGMA foreign_keys = ON;")
      ensureSchema(db)
      NativeVaultStorageContractV1.Outcome.Success(block(db))
    } catch (e: Exception) {
      NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.INTEGRITY_CORRUPTION_DETECTED,
        "Encrypted SQLCipher operation failed fail-closed",
      )
    } finally {
      keyBytes.fill(0)
      try {
        db?.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun ensureSchema(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS r01_ledger_entries (
        entry_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        occurred_at_ms INTEGER NOT NULL
      )
      """.trimIndent(),
    )
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS r01_operation_receipts (
        operation_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        entries_count INTEGER NOT NULL,
        committed_at_ms INTEGER NOT NULL
      )
      """.trimIndent(),
    )
  }

  @Synchronized
  private fun consumeAuthorization(
    auth: NativeVaultStorageContractV1.OperationAuthorization,
    expectedOp: NativeFinancialBridgeCapabilities.Operation,
    nowMs: Long,
  ): NativeVaultStorageContractV1.ErrorCode? {
    val err = auth.validateFailClosed(accountId, expectedOp, nowMs)
    if (err != null) return err
    val replayKey = "${auth.accountId}:${auth.operationId}"
    if (!consumedOperations.add(replayKey)) {
      return NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_REPLAYED
    }
    return null
  }

  override fun appendAtomic(
    auth: NativeVaultStorageContractV1.OperationAuthorization,
    entries: List<NativeVaultStorageContractV1.LedgerEntry>,
    nowMs: Long,
    isCancelled: () -> Boolean,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.TransactionReceipt> {
    if (isCancelled()) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.OPERATION_CANCELLED,
        "Cancelled prior to authorization",
      )
    }
    val authErr = consumeAuthorization(auth, NativeFinancialBridgeCapabilities.Operation.APPEND, nowMs)
    if (authErr != null) {
      return NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    if (entries.isEmpty() || entries.any { it.accountId != accountId }) {
      return NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.ACCOUNT_ISOLATION_VIOLATION,
        "Empty or cross-account batch rejected",
      )
    }
    return withEncryptedDb { db ->
      db.beginTransactionNonExclusive()
      try {
        // Idempotent receipt check inside the atomic transaction
        db.rawQuery(
          "SELECT entries_count, committed_at_ms FROM r01_operation_receipts WHERE account_id = ? AND operation_id = ?",
          arrayOf(accountId, auth.operationId),
        ).use { c ->
          if (c.moveToFirst()) {
            val receipt = NativeVaultStorageContractV1.TransactionReceipt(
              operationId = auth.operationId,
              accountId = accountId,
              entriesCount = c.getInt(0),
              idempotentReplay = true,
              committedAtMs = c.getLong(1),
            )
            db.setTransactionSuccessful()
            return@withEncryptedDb receipt
          }
        }
        for (entry in entries) {
          if (isCancelled()) throw IllegalStateException("CANCELLED_MID_TRANSACTION")
          val cv = ContentValues().apply {
            put("entry_id", entry.entryId)
            put("account_id", entry.accountId)
            put("amount_cents", entry.amountCents)
            put("currency", entry.currency)
            put("category", entry.category)
            put("description", entry.description)
            put("occurred_at_ms", entry.occurredAtMs)
          }
          val rowId = db.insertOrThrow("r01_ledger_entries", null, cv)
          if (rowId < 0L) throw IllegalStateException("INSERT_FAILED")
        }
        if (isCancelled()) throw IllegalStateException("CANCELLED_BEFORE_COMMIT")
        val rc = ContentValues().apply {
          put("operation_id", auth.operationId)
          put("account_id", accountId)
          put("entries_count", entries.size)
          put("committed_at_ms", nowMs)
        }
        db.insertOrThrow("r01_operation_receipts", null, rc)
        db.setTransactionSuccessful()
        NativeVaultStorageContractV1.TransactionReceipt(
          operationId = auth.operationId,
          accountId = accountId,
          entriesCount = entries.size,
          idempotentReplay = false,
          committedAtMs = nowMs,
        )
      } finally {
        db.endTransaction()
      }
    }
  }

  override fun overview(
    auth: NativeVaultStorageContractV1.OperationAuthorization,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.OverviewSnapshot> {
    val authErr = consumeAuthorization(auth, NativeFinancialBridgeCapabilities.Operation.OVERVIEW, nowMs)
    if (authErr != null) {
      return NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    return withEncryptedDb { db ->
      val totals = mutableMapOf<String, Long>()
      var count = 0
      db.rawQuery(
        "SELECT currency, COUNT(*), COALESCE(SUM(amount_cents), 0) FROM r01_ledger_entries WHERE account_id = ? GROUP BY currency",
        arrayOf(accountId),
      ).use { c ->
        while (c.moveToNext()) {
          totals[c.getString(0)] = c.getLong(2)
          count += c.getInt(1)
        }
      }
      NativeVaultStorageContractV1.OverviewSnapshot(accountId, count, totals)
    }
  }

  override fun recoverReceipt(
    auth: NativeVaultStorageContractV1.OperationAuthorization,
    targetOperationId: String,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.TransactionReceipt?> {
    val authErr = consumeAuthorization(auth, NativeFinancialBridgeCapabilities.Operation.RECOVER_RECEIPT, nowMs)
    if (authErr != null) {
      return NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    return withEncryptedDb { db ->
      db.rawQuery(
        "SELECT entries_count, committed_at_ms FROM r01_operation_receipts WHERE account_id = ? AND operation_id = ?",
        arrayOf(accountId, targetOperationId),
      ).use { c ->
        if (!c.moveToFirst()) null
        else NativeVaultStorageContractV1.TransactionReceipt(
          operationId = targetOperationId,
          accountId = accountId,
          entriesCount = c.getInt(0),
          idempotentReplay = true,
          committedAtMs = c.getLong(1),
        )
      }
    }
  }

  override fun verifyCipherIntegrity(): NativeVaultStorageContractV1.Outcome<Boolean> =
    withEncryptedDb { db ->
      var ok = true
      db.rawQuery("PRAGMA cipher_integrity_check;", null).use { c ->
        if (c.moveToFirst()) ok = false
      }
      ok
    }

  override fun lock() {
    locked = true
  }
}
