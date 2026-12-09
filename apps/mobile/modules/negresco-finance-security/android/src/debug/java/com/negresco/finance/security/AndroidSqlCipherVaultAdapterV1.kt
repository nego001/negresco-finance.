package com.negresco.finance.security

import android.content.ContentValues
import java.io.File
import java.util.UUID
import net.zetetic.database.sqlcipher.SQLiteDatabase

/**
 * R01.2 — Hardened Android SQLCipher 4.19.1 adapter implementing NativeVaultStorageContractV1.
 *
 * Lives in src/debug while M164/M170/M209 release dependency gates remain active
 * pending physical Android QA.
 *
 * R01.2 Hardening:
 * - Requires NativeOperationAuthorityV1 (caller-declared booleans eliminated).
 * - Strict verifyCipherIntegrity(): requires BOTH PRAGMA cipher_integrity_check (0 rows)
 *   AND PRAGMA integrity_check (exactly 1 row "ok").
 * - WAL-consistent encrypted backup via PRAGMA wal_checkpoint(TRUNCATE) + ATTACH KEY +
 *   sqlcipher_export into an isolated staging file, verified before moving to destination.
 * - Isolated staging restore: validates cipher_integrity_check, integrity_check, schema,
 *   and account_id isolation on a staging copy BEFORE touching the live database, with
 *   automatic rollback if swap/post-swap verification fails.
 * - Dedicated native authorization (VaultAction.WIPE) required for wipe().
 * - Zeroes key ByteArray immediately in finally blocks.
 */
internal class AndroidSqlCipherVaultAdapterV1(
  private val accountId: String,
  private val dbFile: File,
  private val authority: NativeOperationAuthorityV1,
  private val unwrapHardwareKey: () -> ByteArray?,
) : NativeVaultStorageContractV1 {

  @Volatile
  private var locked: Boolean = false
  private val dbLock = Any()

  private fun <T> withEncryptedDb(
    targetFile: File = dbFile,
    createIfMissing: Boolean = true,
    block: (SQLiteDatabase) -> T,
  ): NativeVaultStorageContractV1.Outcome<T> {
    if (locked && targetFile == dbFile) {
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
      targetFile.parentFile?.mkdirs()
      val flags = if (createIfMissing) {
        SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY
      } else {
        SQLiteDatabase.OPEN_READWRITE
      }
      db = SQLiteDatabase.openDatabase(targetFile.absolutePath, keyBytes, null, flags, null)
      db.rawExecSQL("PRAGMA journal_mode = WAL;")
      db.rawExecSQL("PRAGMA synchronous = FULL;")
      db.rawExecSQL("PRAGMA foreign_keys = ON;")
      if (createIfMissing) {
        ensureSchema(db)
      }
      NativeVaultStorageContractV1.Outcome.Success(block(db))
    } catch (_: Exception) {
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

  private fun verifyDbIntegrity(db: SQLiteDatabase): Boolean {
    // SQLCipher 4: PRAGMA cipher_integrity_check returns 0 rows when every page passes HMAC.
    val cipherOk = db.rawQuery("PRAGMA cipher_integrity_check;", null).use { c ->
      !c.moveToFirst()
    }
    if (!cipherOk) return false
    // SQLite: PRAGMA integrity_check must return strictly 1 row equal to "ok".
    return db.rawQuery("PRAGMA integrity_check;", null).use { c ->
      c.moveToFirst() && c.getString(0) == "ok" && !c.moveToNext()
    }
  }

  override fun appendAtomic(
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    entries: List<NativeVaultStorageContractV1.LedgerEntry>,
    nowMs: Long,
    isCancelled: () -> Boolean,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.TransactionReceipt> = synchronized(dbLock) {
    if (isCancelled()) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.OPERATION_CANCELLED,
        "Cancelled prior to authorization",
      )
    }
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.APPEND, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    if (entries.isEmpty() || entries.any { it.accountId != accountId }) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.ACCOUNT_ISOLATION_VIOLATION,
        "Empty or cross-account batch rejected",
      )
    }
    withEncryptedDb { db ->
      db.beginTransactionNonExclusive()
      try {
        db.rawQuery(
          "SELECT entries_count, committed_at_ms FROM r01_operation_receipts WHERE account_id = ? AND operation_id = ?",
          arrayOf(accountId, grant.operationId),
        ).use { c ->
          if (c.moveToFirst()) {
            val receipt = NativeVaultStorageContractV1.TransactionReceipt(
              operationId = grant.operationId,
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
          put("operation_id", grant.operationId)
          put("account_id", accountId)
          put("entries_count", entries.size)
          put("committed_at_ms", nowMs)
        }
        db.insertOrThrow("r01_operation_receipts", null, rc)
        db.setTransactionSuccessful()
        NativeVaultStorageContractV1.TransactionReceipt(
          operationId = grant.operationId,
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
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.OverviewSnapshot> = synchronized(dbLock) {
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.OVERVIEW, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    withEncryptedDb { db ->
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
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    targetOperationId: String,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<NativeVaultStorageContractV1.TransactionReceipt?> = synchronized(dbLock) {
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.RECOVER_RECEIPT, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    withEncryptedDb { db ->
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

  override fun verifyCipherIntegrity(): NativeVaultStorageContractV1.Outcome<Boolean> = synchronized(dbLock) {
    withEncryptedDb(createIfMissing = false) { db ->
      verifyDbIntegrity(db)
    }
  }

  override fun exportEncryptedBackup(
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    destinationFile: File,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<File> = synchronized(dbLock) {
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.EXPORT, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    if (locked) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.VAULT_LOCKED,
        "Vault is locked",
      )
    }
    val keyBytes = unwrapHardwareKey()
      ?: return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
        "Android Keystore hardware key unavailable",
      )
    if (keyBytes.size < 32) {
      keyBytes.fill(0)
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
        "Key shorter than 256 bits rejected",
      )
    }
    val stageFile = File(dbFile.parentFile, "backup-stage-${UUID.randomUUID()}.sqlcipher.db")
    var db: SQLiteDatabase? = null
    var verifyDb: SQLiteDatabase? = null
    try {
      dbFile.parentFile?.mkdirs()
      db = SQLiteDatabase.openDatabase(dbFile.absolutePath, keyBytes, null, SQLiteDatabase.OPEN_READWRITE, null)
      db.rawExecSQL("PRAGMA wal_checkpoint(TRUNCATE);")
      val keyHex = keyBytes.joinToString("") { "%02x".format(it) }
      val escapedPath = stageFile.absolutePath.replace("'", "''")
      db.rawExecSQL("ATTACH DATABASE '$escapedPath' AS backup KEY \"x'$keyHex'\";")
      try {
        db.rawQuery("SELECT sqlcipher_export('backup');", null).use { c -> c.moveToFirst() }
      } finally {
        db.rawExecSQL("DETACH DATABASE backup;")
      }
      db.close()
      db = null

      verifyDb = SQLiteDatabase.openDatabase(stageFile.absolutePath, keyBytes, null, SQLiteDatabase.OPEN_READONLY, null)
      if (!verifyDbIntegrity(verifyDb)) {
        return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.BACKUP_VALIDATION_FAILED,
          "Exported backup failed integrity check",
        )
      }
      verifyDb.close()
      verifyDb = null

      destinationFile.parentFile?.mkdirs()
      if (destinationFile.exists()) destinationFile.delete()
      if (!stageFile.renameTo(destinationFile)) {
        stageFile.copyTo(destinationFile, overwrite = true)
        stageFile.delete()
      }
      NativeVaultStorageContractV1.Outcome.Success(destinationFile)
    } catch (_: Exception) {
      NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.BACKUP_VALIDATION_FAILED,
        "WAL-consistent SQLCipher backup failed fail-closed",
      )
    } finally {
      keyBytes.fill(0)
      try { verifyDb?.close() } catch (_: Exception) {}
      try { db?.close() } catch (_: Exception) {}
      if (stageFile.exists()) stageFile.delete()
    }
  }

  override fun restoreEncryptedBackup(
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    backupFile: File,
    nowMs: Long,
    isCancelled: () -> Boolean,
  ): NativeVaultStorageContractV1.Outcome<Boolean> = synchronized(dbLock) {
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.RESTORE, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Authorization denied")
    }
    if (!backupFile.isFile || backupFile.length() == 0L) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.BACKUP_VALIDATION_FAILED,
        "Backup file missing or empty",
      )
    }
    val stageFile = File(dbFile.parentFile, "restore-stage-${UUID.randomUUID()}.sqlcipher.db")
    val rollbackFile = File(dbFile.parentFile, "restore-rollback-${UUID.randomUUID()}.sqlcipher.db")
    var swapped = false
    var hadExisting = false
    try {
      dbFile.parentFile?.mkdirs()
      backupFile.copyTo(stageFile, overwrite = true)

      // Validate staged backup BEFORE touching live database.
      val validation = withEncryptedDb(targetFile = stageFile, createIfMissing = false) { db ->
        if (!verifyDbIntegrity(db)) throw IllegalStateException("INTEGRITY_FAILED")
        val tableCount = db.rawQuery(
          "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('r01_ledger_entries','r01_operation_receipts')",
          null,
        ).use { c -> if (c.moveToFirst()) c.getInt(0) else 0 }
        if (tableCount != 2) throw IllegalStateException("MISSING_TABLES")
        val foreignRows = db.rawQuery(
          "SELECT (SELECT COUNT(*) FROM r01_ledger_entries WHERE account_id != ?) + (SELECT COUNT(*) FROM r01_operation_receipts WHERE account_id != ?)",
          arrayOf(accountId, accountId),
        ).use { c -> if (c.moveToFirst()) c.getInt(0) else 1 }
        if (foreignRows != 0) throw IllegalStateException("ACCOUNT_ISOLATION_VIOLATION")
        true
      }
      if (validation is NativeVaultStorageContractV1.Outcome.Denied) {
        return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.BACKUP_VALIDATION_FAILED,
          "Staged backup failed validation before live swap",
        )
      }
      if (isCancelled()) {
        return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.OPERATION_CANCELLED,
          "Restore cancelled before live swap",
        )
      }

      if (dbFile.isFile) {
        hadExisting = true
        dbFile.copyTo(rollbackFile, overwrite = true)
      }
      File("${dbFile.absolutePath}-wal").delete()
      File("${dbFile.absolutePath}-shm").delete()
      if (dbFile.exists()) dbFile.delete()
      if (!stageFile.renameTo(dbFile)) {
        stageFile.copyTo(dbFile, overwrite = true)
        stageFile.delete()
      }
      swapped = true
      locked = false

      val postCheck = verifyCipherIntegrity()
      if (postCheck is NativeVaultStorageContractV1.Outcome.Denied || (postCheck as NativeVaultStorageContractV1.Outcome.Success).value != true) {
        throw IllegalStateException("POST_SWAP_INTEGRITY_FAILED")
      }
      NativeVaultStorageContractV1.Outcome.Success(true)
    } catch (_: Exception) {
      if (swapped && hadExisting && rollbackFile.isFile) {
        File("${dbFile.absolutePath}-wal").delete()
        File("${dbFile.absolutePath}-shm").delete()
        rollbackFile.copyTo(dbFile, overwrite = true)
      }
      NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.BACKUP_VALIDATION_FAILED,
        "Restore failed; existing database preserved via rollback",
      )
    } finally {
      if (stageFile.exists()) stageFile.delete()
      if (rollbackFile.exists()) rollbackFile.delete()
    }
  }

  override fun wipe(
    grant: NativeVaultStorageContractV1.VerifiedOperationGrant,
    nowMs: Long,
  ): NativeVaultStorageContractV1.Outcome<Boolean> = synchronized(dbLock) {
    val authErr = authority.verifyAndConsume(grant, accountId, NativeVaultStorageContractV1.VaultAction.WIPE, nowMs)
    if (authErr != null) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(authErr, "Wipe authorization denied")
    }
    locked = true
    val mainDeleted = !dbFile.exists() || dbFile.delete()
    File("${dbFile.absolutePath}-wal").delete()
    File("${dbFile.absolutePath}-shm").delete()
    if (!mainDeleted) {
      return@synchronized NativeVaultStorageContractV1.Outcome.Denied(
        NativeVaultStorageContractV1.ErrorCode.INSECURE_FILESYSTEM_STATE,
        "Failed to delete encrypted vault database file",
      )
    }
    NativeVaultStorageContractV1.Outcome.Success(true)
  }

  override fun lock() {
    locked = true
  }
}
