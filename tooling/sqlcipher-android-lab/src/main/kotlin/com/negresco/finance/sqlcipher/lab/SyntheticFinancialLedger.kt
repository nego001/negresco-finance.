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
      insertRows(owned)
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
  data class IntegritySummary(val totals: Totals, val operationCount: Int,
    val identifiedRows: Int, val unassignedRows: Int)
  internal class IntegrityViolation : IllegalStateException("Synthetic financial consistency check failed")
  private fun integrity(condition: Boolean) {
    if (!condition) throw IntegrityViolation()
  }
  /** Consistency of a single bounded database snapshot. Unassigned rows are
   * valid for legacy appendBatch. This cannot prove historical authenticity. */
  @Synchronized fun auditIntegrity(): IntegritySummary = auditSnapshot().first

  /** Digest of audited logical content, NOT raw ciphertext pages. */
  @Synchronized fun checkpointFixtureOnly(): SyntheticFinancialCheckpointLab = auditSnapshot().second

  /** Strict receipt coverage diagnostic, not an authorization or anti-rollback proof.
   * Legacy rows remain readable via the original compatibility audit. */
  data class StrictIntegritySnapshot(val summary: IntegritySummary, val checkpoint: SyntheticFinancialCheckpointLab)
  @Synchronized fun auditFullyIdentifiedFixtureOnly(): StrictIntegritySnapshot {
    val (summary,checkpoint)=auditSnapshot(requireFullCoverage=true)
    return StrictIntegritySnapshot(summary,checkpoint)
  }

  private fun auditSnapshot(requireFullCoverage:Boolean=false): Pair<IntegritySummary,SyntheticFinancialCheckpointLab> {
    requireOpen()
    db.beginTransaction()
    try {
      val digest = java.security.MessageDigest.getInstance("SHA-256")
      digest.update("negresco.finance.synthetic.ledger.checkpoint.v1".toByteArray(Charsets.US_ASCII))
      db.rawQuery("SELECT version,typeof(version) FROM synthetic_financial_meta",null).use { c ->
        integrity(c.moveToFirst() && c.getString(1)=="integer" && c.getLong(0)==2L && !c.moveToNext())
      }
      digest.update(2.toByte())
      val rows = mutableMapOf<Long,Entry>()
      db.rawQuery("SELECT id,cents,category,typeof(cents),typeof(id),typeof(category) FROM synthetic_financial_entry ORDER BY id LIMIT 1001",null).use { c ->
        while (c.moveToNext()) {
          integrity(rows.size < 1000 && c.getString(3)=="integer" && c.getString(4)=="integer" && c.getString(5)=="text")
          val row = checkedEntry(c.getLong(0),c.getLong(1),c.getString(2))
          integrity(rows.put(row.id,row)==null)
          digest.update(1.toByte())
          val encoded=canonicalBatch(listOf(row))
          try { digest.update(encoded) } finally { encoded.fill(0) }
        }
      }
      val totals = Totals(rows.size.toLong(),rows.values.filter { it.category==Category.SALARY }.sumOf { it.cents },
        rows.values.filter { it.category!=Category.SALARY }.sumOf { it.cents })
      integrity(totals==totals())
      val claimed = mutableSetOf<Long>()
      var operationCount = 0
      var previous = Totals(0,0,0)
      db.rawQuery("""SELECT operation_id,payload,inserted_count,total_count,income_cents,expense_cents,
        typeof(operation_id),typeof(payload),typeof(inserted_count),typeof(total_count),typeof(income_cents),typeof(expense_cents)
        FROM synthetic_financial_operation ORDER BY total_count,operation_id LIMIT 1001""",null).use { c ->
        while (c.moveToNext()) {
          integrity(++operationCount <= 1000)
          integrity(c.getString(6)=="text" && c.getString(7)=="blob" && (8..11).all { c.getString(it)=="integer" })
          val id = c.getString(0)
          integrity(id.length==36 && id.matches(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")))
          val size = c.getLong(2)
          integrity(size in 1L..100L)
          val blob = c.getBlob(1)
          var income = 0L
          var expense = 0L
          try {
            integrity(blob.size==4+17*size.toInt())
            val buffer = java.nio.ByteBuffer.wrap(blob)
            integrity(buffer.int==size.toInt())
            var previousId = 0L
            repeat(size.toInt()) {
              val rowId=buffer.long
              val cents=buffer.long
              val category=when(buffer.get().toInt()) {
                1 -> Category.SALARY
                2 -> Category.FOOD
                3 -> Category.TRANSPORT
                else -> throw IntegrityViolation()
              }
              integrity(rowId>previousId && rows[rowId]==Entry(rowId,cents,category))
              integrity(claimed.add(rowId))
              previousId=rowId
              if(category==Category.SALARY) income+=cents else expense+=cents
            }
            integrity(!buffer.hasRemaining())
            digest.update(2.toByte())
            digest.update(id.toByteArray(Charsets.US_ASCII))
            digest.update(blob)
          } finally { blob.fill(0) }
          val receipt=Totals(c.getLong(3),c.getLong(4),c.getLong(5))
          integrity(receipt.count in 1L..totals.count &&
            receipt.incomeCents in 0L..totals.incomeCents &&
            receipt.expenseCents in 0L..totals.expenseCents)
          val gap=receipt.count-previous.count-size
          val extraIncome=receipt.incomeCents-previous.incomeCents-income
          val extraExpense=receipt.expenseCents-previous.expenseCents-expense
          integrity(gap>=0 && extraIncome>=0 && extraExpense>=0 &&
            extraIncome+extraExpense in gap..(gap*100_000_000L))
          if(requireFullCoverage) integrity(gap==0L && extraIncome==0L && extraExpense==0L)
          digest.update(java.nio.ByteBuffer.allocate(32).putLong(size).putLong(receipt.count)
            .putLong(receipt.incomeCents).putLong(receipt.expenseCents).array())
          previous=receipt
        }
      }
      val tail=totals.count-previous.count
      val tailCents=totals.incomeCents-previous.incomeCents+totals.expenseCents-previous.expenseCents
      integrity(tail>=0 && tailCents in tail..(tail*100_000_000L))
      if(requireFullCoverage) integrity(tail==0L && claimed.size==rows.size && previous==totals)
      val summary=IntegritySummary(totals,operationCount,claimed.size,rows.size-claimed.size)
      digest.update(3.toByte())
      digest.update(java.nio.ByteBuffer.allocate(16).putLong(totals.count).putLong(operationCount.toLong()).array())
      val hash=digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
      val checkpoint=SyntheticFinancialCheckpointLab(totals.count,operationCount,hash)
      db.setTransactionSuccessful()
      return summary to checkpoint
    } finally { db.endTransaction() }
  }
  private fun insertRows(owned: List<Entry>) {
    for (entry in owned) {
      db.execSQL("INSERT INTO synthetic_financial_entry(id,cents,category) VALUES (?,?,?)",
        arrayOf<Any>(entry.id, entry.cents, entry.category.name))
    }
  }
  enum class OperationDisposition { COMMITTED_NOW, PREVIOUSLY_COMMITTED }
  data class IdentifiedReceipt(val disposition: OperationDisposition, val receipt: AppendReceipt)
  private fun canonicalBatch(batch: List<Entry>): ByteArray {
    val buffer = java.nio.ByteBuffer.allocate(4 + 17 * batch.size)
    buffer.putInt(batch.size)
    for (entry in batch.sortedBy { it.id }) {
      buffer.putLong(entry.id).putLong(entry.cents).put(when (entry.category) {
        Category.SALARY -> 1.toByte()
        Category.FOOD -> 2.toByte()
        Category.TRANSPORT -> 3.toByte()
      })
    }
    return buffer.array()
  }
  /** Exact payload and original receipt live in the same encrypted transaction.
   * This is local idempotency, not a signed receipt or anti-rollback authority.
   * A caller must reuse its original ID and unchanged payload after uncertainty. */
  @Synchronized fun appendIdentifiedBatch(operationId: String, entries: List<Entry>,
    crashProbe: SyntheticFinancialCrashProbe? = null): IdentifiedReceipt {
    requireOpen()
    require(operationId.length == 36 && operationId.matches(
      Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")))
    require(entries.size in 1..100)
    val owned = entries.toList()
    require(owned.size in 1..100 && owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    require(owned.map { it.id }.toSet().size == owned.size)
    if (crashProbe != null) {
      crashProbe.assertIsolated()
      db.rawQuery("PRAGMA journal_mode=WAL",null).use { c ->
        check(c.moveToFirst() && c.getString(0).equals("wal",ignoreCase=true))
      }
    }
    val payload = canonicalBatch(owned)
    val result: IdentifiedReceipt
    try {
      db.beginTransaction()
      try {
      val prior = db.rawQuery("""SELECT payload,inserted_count,total_count,income_cents,expense_cents
        FROM synthetic_financial_operation WHERE operation_id=?""",arrayOf(operationId)).use { c ->
        if (!c.moveToFirst()) null else {
          check(c.getBlob(0).contentEquals(payload))
          val count = c.getInt(1)
          val totals = Totals(c.getLong(2),c.getLong(3),c.getLong(4))
          check(count == owned.size && totals.count in count.toLong()..1000L)
          check(totals.incomeCents in 0L..100_000_000_000L && totals.expenseCents in 0L..100_000_000_000L)
          check(totals.incomeCents + totals.expenseCents in totals.count..(totals.count*100_000_000L))
          check(!c.moveToNext())
          AppendReceipt(count,totals)
        }
      }
      if (prior != null) {
        check(crashProbe == null)
        check(observeAttempt(owned).state == RecoveryState.ALL_MATCH)
        result = IdentifiedReceipt(OperationDisposition.PREVIOUSLY_COMMITTED,prior)
      } else {
        val before = totals().count
        check(before + owned.size <= 1000L)
        insertRows(owned)
        val committed = totals()
        check(committed.count == before + owned.size)
        db.execSQL("""INSERT INTO synthetic_financial_operation
          (operation_id,payload,inserted_count,total_count,income_cents,expense_cents) VALUES (?,?,?,?,?,?)""",
          arrayOf<Any>(operationId,payload,owned.size,committed.count,committed.incomeCents,committed.expenseCents))
        result = IdentifiedReceipt(OperationDisposition.COMMITTED_NOW,AppendReceipt(owned.size,committed))
      }
      crashProbe?.reach(SyntheticFinancialCrashProbe.Point.BEFORE_COMMIT)
      db.setTransactionSuccessful()
      } finally {
        db.endTransaction()
      }
    } finally {
      payload.fill(0)
    }
    crashProbe?.reach(SyntheticFinancialCrashProbe.Point.AFTER_COMMIT)
    return result
  }
  /** Read-only receipt lookup. Exact operation identity and payload must match.
   * Missing is not authorization to retry. No row or operation is inserted. */
  @Synchronized fun recoverIdentifiedBatch(operationId: String, entries: List<Entry>): AppendReceipt? =
    assessIdentifiedBatch(operationId, entries).receipt

  enum class RecoveryDisposition {
    RECEIPT_FOUND, MISSING_ALL_ABSENT, MISSING_ALL_MATCH, MISSING_PARTIAL_MATCH, MISSING_CONFLICT
  }
  data class RecoveryAssessment(val disposition: RecoveryDisposition, val receipt: AppendReceipt?)
  /** Receipt and row evidence are read in one native transaction. Missing
   * evidence never authorizes retry or repairs. Conflicting stored payload,
   * malformed receipts or inconsistent rows throw without returning a grant. */
  @Synchronized fun assessIdentifiedBatch(operationId: String, entries: List<Entry>): RecoveryAssessment {
    requireOpen()
    require(operationId.matches(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")))
    val owned = entries.toList()
    require(owned.size in 1..100 && owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L })
    require(owned.map { it.id }.toSet().size == owned.size)
    val payload = canonicalBatch(owned)
    try {
      db.beginTransaction()
      try {
        val result = db.rawQuery("""SELECT payload,inserted_count,total_count,income_cents,expense_cents
          FROM synthetic_financial_operation WHERE operation_id=?""", arrayOf(operationId)).use { c ->
          if (!c.moveToFirst()) null else {
            val stored = c.getBlob(0)
            try { check(stored.contentEquals(payload)) } finally { stored.fill(0) }
            val count = c.getInt(1)
            val totals = Totals(c.getLong(2), c.getLong(3), c.getLong(4))
            check(count == owned.size && totals.count in count.toLong()..1000L)
            check(totals.incomeCents in 0L..100_000_000_000L && totals.expenseCents in 0L..100_000_000_000L)
            check(totals.incomeCents + totals.expenseCents in totals.count..(totals.count * 100_000_000L))
            check(!c.moveToNext())
            AppendReceipt(count, totals)
          }
        }
        val observation = observeAttempt(owned)
        val assessment = if (result != null) {
          check(observation.state == RecoveryState.ALL_MATCH)
          RecoveryAssessment(RecoveryDisposition.RECEIPT_FOUND, result)
        } else {
          val disposition = when (observation.state) {
            RecoveryState.ALL_ABSENT -> RecoveryDisposition.MISSING_ALL_ABSENT
            RecoveryState.ALL_MATCH -> RecoveryDisposition.MISSING_ALL_MATCH
            RecoveryState.PARTIAL_MATCH -> RecoveryDisposition.MISSING_PARTIAL_MATCH
            RecoveryState.CONFLICT -> RecoveryDisposition.MISSING_CONFLICT
          }
          RecoveryAssessment(disposition, null)
        }
        db.setTransactionSuccessful()
        return assessment
      } finally { db.endTransaction() }
    } finally { payload.fill(0) }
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
          db.execSQL("CREATE TABLE synthetic_financial_meta(version INTEGER NOT NULL CHECK(version=2))")
          db.execSQL("INSERT INTO synthetic_financial_meta(version) VALUES (2)")
          db.execSQL("""CREATE TABLE synthetic_financial_entry(
            id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 1000000),
            cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
            category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')))""")
          db.execSQL("""CREATE TABLE synthetic_financial_operation(
            operation_id TEXT PRIMARY KEY NOT NULL CHECK(length(operation_id)=36),
            payload BLOB NOT NULL CHECK(typeof(payload)='blob' AND length(payload)=4+17*inserted_count),
            inserted_count INTEGER NOT NULL CHECK(inserted_count BETWEEN 1 AND 100),
            total_count INTEGER NOT NULL CHECK(total_count BETWEEN inserted_count AND 1000),
            income_cents INTEGER NOT NULL CHECK(income_cents BETWEEN 0 AND 100000000000),
            expense_cents INTEGER NOT NULL CHECK(expense_cents BETWEEN 0 AND 100000000000))""")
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
          check(c.moveToFirst() && c.getInt(0)==2 && !c.moveToNext())
        }
        db.rawQuery("SELECT count(*) FROM synthetic_financial_operation",null).use { c ->
          check(c.moveToFirst() && c.getLong(0) in 0L..1000L && !c.moveToNext())
        }
        val ledger = SyntheticFinancialLedger(db)
        ledger.auditIntegrity()
        return ledger
      } catch (e: Exception) {
        db.close()
        throw e
      }
    }
  }
}
