package com.negresco.finance.sqlcipher.lab

import android.content.Context
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Disposable typed financial ledger, isolated JNI test library ONLY.
 * No Expo entry point, biometric grant, user database or external path. */
internal class SyntheticFinancialLedger private constructor(private val db: SQLiteDatabase) : AutoCloseable {
  enum class Category { SALARY, FOOD, TRANSPORT }
  data class Entry(val id: Long, val cents: Long, val category: Category)
  data class Totals(val count: Long, val incomeCents: Long, val expenseCents: Long) {
    val balanceCents: Long get() = incomeCents - expenseCents
  }
  private var closed = false
  private fun requireOpen() { check(!closed) }
  @Synchronized fun appendBatch(entries: List<Entry>) {
    requireOpen()
    val owned = entries.toList()
    require(owned.isNotEmpty() && owned.size <= 100)
    require(owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    require(owned.map { it.id }.toSet().size == owned.size)
    db.beginTransaction()
    try {
      val count = totals().count
      check(count + owned.size <= 1000L)
      for (entry in owned) {
        // Strict INSERT: repeated ID fails and rolls back the whole batch.
        db.execSQL("INSERT INTO synthetic_financial_entry(id,cents,category) VALUES (?,?,?)",
          arrayOf<Any>(entry.id, entry.cents, entry.category.name))
      }
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }
  @Synchronized fun totals(): Totals {
    requireOpen()
    db.rawQuery("""SELECT count(*),
      coalesce(sum(CASE WHEN category='SALARY' THEN cents ELSE 0 END),0),
      coalesce(sum(CASE WHEN category IN ('FOOD','TRANSPORT') THEN cents ELSE 0 END),0)
      FROM synthetic_financial_entry""", null).use { c ->
      check(c.moveToFirst())
      val t = Totals(c.getLong(0), c.getLong(1), c.getLong(2))
      check(!c.moveToNext())
      return t
    }
  }
  @Synchronized override fun close() {
    if (!closed) {
      closed = true
      db.close()
    }
  }
  companion object {
    fun create(context: Context, passphrase: ByteArray): SyntheticFinancialLedger {
      val db = SyntheticSqlCipherDatabase.createFreshSynthetic(context, passphrase)
      try {
        db.beginTransaction()
        try {
          db.execSQL("CREATE TABLE synthetic_financial_meta(version INTEGER NOT NULL CHECK(version=1))")
          db.execSQL("INSERT INTO synthetic_financial_meta(version) VALUES (1)")
          db.execSQL("""CREATE TABLE synthetic_financial_entry(
            id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 1000000),
            cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
            category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')))""")
          db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        return SyntheticFinancialLedger(db)
      } catch (e: Exception) {
        db.close()
        throw e
      }
    }
    fun open(context: Context, passphrase: ByteArray): SyntheticFinancialLedger {
      val db = SyntheticSqlCipherDatabase.openExistingSynthetic(context, passphrase)
      try {
        db.rawQuery("SELECT version FROM synthetic_financial_meta", null).use { c ->
          check(c.moveToFirst() && c.getInt(0)==1 && !c.moveToNext())
        }
        val ledger = SyntheticFinancialLedger(db)
        ledger.totals()
        return ledger
      } catch (e: Exception) {
        db.close()
        throw e
      }
    }
  }
}
