package com.negresco.finance.security

import java.time.LocalDate
import java.util.UUID
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Bounded Debug-only custom entries. Legacy saved demo may lack this table. */
internal object SyntheticCustomEntryLedger {
  data class Row(val operationId: String, val entry: SyntheticEntryDraft.Entry, val revision: Int = 0)
  data class Snapshot(val rows: List<Row>, val income: Long, val expense: Long) {
    val balance: Long get() = Math.subtractExact(income,expense)
  }
  enum class Disposition { INSERTED, ALREADY_RECORDED }
  data class Result(val disposition: Disposition, val snapshot: Snapshot)
  private const val LIMIT = 1000
  private const val TABLE = "synthetic_custom_entry_v1"
  private const val CREATE = """CREATE TABLE synthetic_custom_entry_v1(
    operation_id TEXT PRIMARY KEY NOT NULL CHECK(typeof(operation_id)='text' AND length(operation_id)=36),
    cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
    category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')),
    description TEXT NOT NULL CHECK(typeof(description)='text' AND length(description) BETWEEN 1 AND 120),
    entry_date TEXT NOT NULL CHECK(typeof(entry_date)='text' AND length(entry_date)=10))"""
  private fun validateId(id: String) {
    require(id.length == 36 && UUID.fromString(id).toString() == id)
  }
  internal fun validated(entry: SyntheticEntryDraft.Entry): SyntheticEntryDraft.Entry {
    require(entry.cents in 1L..100_000_000L)
    val amount = "${entry.cents / 100},${(entry.cents % 100).toString().padStart(2,'0')}"
    val date = "%02d/%02d/%04d".format(java.util.Locale.ROOT,entry.date.dayOfMonth,entry.date.monthValue,entry.date.year)
    return SyntheticEntryDraft.parse(amount,entry.category,entry.description,date).also { check(it == entry) }
  }
  private fun present(db: SQLiteDatabase): Boolean = db.rawQuery(
    "SELECT type FROM sqlite_master WHERE name=?",arrayOf(TABLE)).use { c ->
      if (!c.moveToFirst()) false else {
        check(c.getString(0) == "table" && !c.moveToNext()); true
      }
    }
  internal fun initialize(db:SQLiteDatabase) { check(!present(db)); db.execSQL(CREATE) }
  fun read(db: SQLiteDatabase): Snapshot {
    if (!present(db)) return Snapshot(emptyList(),0,0)
    val rows = mutableListOf<Row>()
    db.rawQuery("""SELECT operation_id,cents,category,description,entry_date,
      typeof(operation_id),typeof(cents),typeof(category),typeof(description),typeof(entry_date)
      FROM synthetic_custom_entry_v1 ORDER BY entry_date,operation_id LIMIT 1001""",null).use { c ->
      while(c.moveToNext()) {
        check(rows.size < LIMIT && c.getString(5)=="text" && c.getString(6)=="integer" &&
          (7..9).all { c.getString(it)=="text" })
        val id=c.getString(0); validateId(id)
        val date=LocalDate.parse(c.getString(4)); check(date.toString()==c.getString(4))
        val entry=validated(SyntheticEntryDraft.Entry(c.getLong(1),
          SyntheticEntryDraft.Category.valueOf(c.getString(2)),c.getString(3),date))
        rows.add(Row(id,entry))
      }
    }
    check(rows.map { it.operationId }.toSet().size == rows.size)
    var income=0L; var expense=0L
    for(row in rows) {
      if(row.entry.category==SyntheticEntryDraft.Category.SALARY) income=Math.addExact(income,row.entry.cents)
      else expense=Math.addExact(expense,row.entry.cents)
    }
    return Snapshot(rows.toList(),income,expense)
  }
  fun append(db: SQLiteDatabase, operationId: String, entry: SyntheticEntryDraft.Entry): Result {
    validateId(operationId)
    val owned=validated(entry)
    db.beginTransaction()
    try {
      if(!present(db)) db.execSQL(CREATE)
      val before=read(db)
      val existing=before.rows.find { it.operationId==operationId }
      if(existing!=null) {
        check(existing.entry==owned)
        db.setTransactionSuccessful()
        return Result(Disposition.ALREADY_RECORDED,before)
      }
      check(before.rows.size<LIMIT)
      db.execSQL("INSERT INTO synthetic_custom_entry_v1(operation_id,cents,category,description,entry_date) VALUES(?,?,?,?,?)",
        arrayOf<Any>(operationId,owned.cents,owned.category.name,owned.description,owned.date.toString()))
      val after=read(db)
      check(after.rows.size==before.rows.size+1 && after.rows.toSet()==(before.rows+Row(operationId,owned)).toSet())
      db.setTransactionSuccessful()
      return Result(Disposition.INSERTED,after)
    } finally { db.endTransaction() }
  }
}
