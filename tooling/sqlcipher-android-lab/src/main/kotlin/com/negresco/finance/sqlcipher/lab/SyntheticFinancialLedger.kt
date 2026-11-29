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
  /** Local result of a successfully completed transaction, not an authority
   * receipt or a guarantee that no later transaction has committed. */
  data class AppendReceipt(val insertedCount: Int, val totalsAtCommit: Totals)
  @Synchronized fun appendBatch(entries: List<Entry>): AppendReceipt {
    requireOpen()
    require(entries.size in 1..100)
    val owned = entries.toList()
    require(owned.isNotEmpty() && owned.size <= 100)
    require(owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    require(owned.map { it.id }.toSet().size == owned.size)
    val committedTotals: Totals
    db.beginTransaction()
    try {
      val count = totals().count
      check(count + owned.size <= 1000L)
      for (entry in owned) {
        // Strict INSERT: repeated ID fails and rolls back the whole batch.
        db.execSQL("INSERT INTO synthetic_financial_entry(id,cents,category) VALUES (?,?,?)",
          arrayOf<Any>(entry.id, entry.cents, entry.category.name))
      }
      committedTotals = totals()
      check(committedTotals.count == count + owned.size)
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
    return AppendReceipt(owned.size, committedTotals)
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
  enum class RecoveryState { ALL_ABSENT, ALL_MATCH, PARTIAL_MATCH, CONFLICT }
  data class RecoveryObservation(val state: RecoveryState, val matched: Int,
    val missing: Int, val conflicting: Int)
  /**
   * Read-only reconciliation of a previously attempted synthetic batch.
   * One native SELECT observes a consistent set of rows. Exact matching
   * content is NOT proof of who wrote it or of a particular prior commit.
   * No retry, repair, deletion or authorization is performed here.
   */
  @Synchronized fun observeAttempt(entries: List<Entry>): RecoveryObservation {
    requireOpen()
    require(entries.size in 1..100)
    val owned = entries.toList()
    require(owned.isNotEmpty() && owned.size <= 100)
    require(owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    val expected = owned.associateBy { it.id }
    require(expected.size == owned.size)
    val placeholders = List(owned.size) { "?" }.joinToString(",")
    val args = owned.map { it.id.toString() }.toTypedArray()
    val seen = mutableSetOf<Long>()
    var matched = 0
    var conflicting = 0
    db.rawQuery("SELECT id,cents,category FROM synthetic_financial_entry WHERE id IN ($placeholders)",args).use { c ->
      while (c.moveToNext()) {
        val actual = checkedEntry(c.getLong(0),c.getLong(1),c.getString(2))
        val wanted = checkNotNull(expected[actual.id])
        check(seen.add(actual.id))
        if (actual == wanted) matched++ else conflicting++
      }
    }
    val missing = owned.size - seen.size
    val state = when {
      conflicting > 0 -> RecoveryState.CONFLICT
      missing == owned.size -> RecoveryState.ALL_ABSENT
      matched == owned.size -> RecoveryState.ALL_MATCH
      else -> RecoveryState.PARTIAL_MATCH
    }
    return RecoveryObservation(state,matched,missing,conflicting)
  }
  /** ID order, not chronological order. Each page is a new keyed query. */
  data class HistoryPage(val entries: List<Entry>, val nextAfterId: Long?)
  @Synchronized fun findById(id: Long): Entry? {
    requireOpen()
    require(id in 1L..1_000_000L)
    db.rawQuery("SELECT id,cents,category FROM synthetic_financial_entry WHERE id=?",
      arrayOf(id.toString())).use { c ->
      if (!c.moveToFirst()) return null
      val entry = checkedEntry(c.getLong(0),c.getLong(1),c.getString(2))
      check(!c.moveToNext())
      return entry
    }
  }
  private fun checkedEntry(id: Long, cents: Long, category: String): Entry {
    check(id in 1L..1_000_000L && cents in 1L..100_000_000L)
    return Entry(id,cents,Category.valueOf(category))
  }
  @Synchronized fun history(afterId: Long = 0, limit: Int = 25, category: Category? = null): HistoryPage {
    requireOpen()
    require(afterId in 0L..1_000_000L && limit in 1..100)
    val sql = if (category == null)
      "SELECT id,cents,category FROM synthetic_financial_entry WHERE id>? ORDER BY id ASC LIMIT ?"
    else
      "SELECT id,cents,category FROM synthetic_financial_entry WHERE id>? AND category=? ORDER BY id ASC LIMIT ?"
    val args = if (category == null) arrayOf(afterId.toString(),(limit+1).toString())
      else arrayOf(afterId.toString(),category.name,(limit+1).toString())
    val rows = ArrayList<Entry>(limit+1)
    var previous = afterId
    db.rawQuery(sql,args).use { c ->
      while (c.moveToNext()) {
        check(rows.size <= limit)
        val entry = checkedEntry(c.getLong(0),c.getLong(1),c.getString(2))
        check(entry.id > previous && (category == null || entry.category == category))
        previous = entry.id
        rows.add(entry)
      }
    }
    val page = rows.take(limit)
    return HistoryPage(page,if (rows.size > limit) page.last().id else null)
  }
  data class CategoryTotal(val category: Category, val count: Long, val cents: Long,
    val expenseBasisPoints: Int)
  data class Analytics(val totals: Totals, val categories: List<CategoryTotal>,
    val largestExpenseCategory: Category?)
  /** One grouped keyed read, exact integer cents and 0.01% units.
   * Equal largest expenses resolve to FOOD before TRANSPORT. For a
   * half-basis-point tie FOOD receives the extra point. No expenses = zero shares.
   */
  @Synchronized fun analytics(): Analytics {
    requireOpen()
    val sums = mutableMapOf<Category, Pair<Long,Long>>()
    db.rawQuery("SELECT category,count(*),sum(cents) FROM synthetic_financial_entry GROUP BY category",null).use { c ->
      while (c.moveToNext()) {
        val category = Category.valueOf(c.getString(0))
        val count = c.getLong(1)
        val cents = c.getLong(2)
        check(category !in sums && count in 1L..1000L && cents in count..(count*100_000_000L))
        sums[category] = count to cents
      }
    }
    val count = sums.values.sumOf { it.first }
    check(count <= 1000L)
    val income = sums[Category.SALARY]?.second ?: 0L
    val food = sums[Category.FOOD]?.second ?: 0L
    val transport = sums[Category.TRANSPORT]?.second ?: 0L
    val expense = food + transport
    val foodShare = if (expense == 0L) 0 else ((food * 10_000L + expense / 2L) / expense).toInt()
    val transportShare = if (expense == 0L) 0 else 10_000 - foodShare
    val categories = Category.entries.map { category ->
      val (n,cents) = sums[category] ?: (0L to 0L)
      val share = when (category) {
        Category.SALARY -> 0
        Category.FOOD -> foodShare
        Category.TRANSPORT -> transportShare
      }
      CategoryTotal(category,n,cents,share)
    }
    val largest = when {
      expense == 0L -> null
      food >= transport -> Category.FOOD
      else -> Category.TRANSPORT
    }
    return Analytics(Totals(count,income,expense),categories,largest)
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
