package com.negresco.finance.security

import java.time.LocalDate
import java.util.UUID
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Original entry rows are immutable. Corrections and removals are events.
 * No independent anti-rollback authority or protection against full DB replacement. */
internal object SyntheticCustomEntryChanges {
  data class Change(val operationId:String,val targetId:String,val expectedRevision:Int,
    val replacement:SyntheticEntryDraft.Entry?)
  data class History(val events:List<Change>,val active:SyntheticCustomEntryLedger.Snapshot)
  private const val LIMIT=4000
  private const val TABLE="synthetic_custom_change_v1"
  private const val CREATE="""CREATE TABLE synthetic_custom_change_v1(
    seq INTEGER PRIMARY KEY CHECK(seq BETWEEN 1 AND 4000),
    operation_id TEXT NOT NULL UNIQUE CHECK(length(operation_id)=36),
    target_id TEXT NOT NULL CHECK(length(target_id)=36),
    revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 0 AND 3999),
    kind TEXT NOT NULL CHECK(kind IN ('EDIT','DELETE')),
    cents INTEGER NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, entry_date TEXT NOT NULL)"""
  private fun id(raw:String) { require(raw.length==36 && UUID.fromString(raw).toString()==raw) }
  private fun entry(cents:Long,category:String,description:String,date:String):SyntheticEntryDraft.Entry {
    require(cents in 1L..100_000_000L)
    val parsed=LocalDate.parse(date)
    require(parsed.toString()==date)
    val formatted="%02d/%02d/%04d".format(java.util.Locale.ROOT,parsed.dayOfMonth,parsed.monthValue,parsed.year)
    return SyntheticEntryDraft.parse("${cents/100},${(cents%100).toString().padStart(2,'0')}",
      SyntheticEntryDraft.Category.valueOf(category),description,formatted)
  }
  private fun validate(change:Change) {
    id(change.operationId); id(change.targetId)
    require(change.expectedRevision in 0 until LIMIT)
    change.replacement?.let { require(entry(it.cents,it.category.name,it.description,it.date.toString())==it) }
  }
  private fun present(db:SQLiteDatabase):Boolean=db.rawQuery(
    "SELECT type FROM sqlite_master WHERE name=?",arrayOf(TABLE)).use {
    if(!it.moveToFirst()) false else { check(it.getString(0)=="table" && !it.moveToNext()); true }
  }
  private fun readEvents(db:SQLiteDatabase):List<Change> {
    if(!present(db)) return emptyList()
    val result=mutableListOf<Change>()
    db.rawQuery("""SELECT seq,operation_id,target_id,revision,kind,cents,category,description,entry_date,
      typeof(seq),typeof(operation_id),typeof(target_id),typeof(revision),typeof(kind),
      typeof(cents),typeof(category),typeof(description),typeof(entry_date)
      FROM synthetic_custom_change_v1 ORDER BY seq LIMIT 4001""",null).use { c ->
      while(c.moveToNext()) {
        check(result.size<LIMIT && c.getLong(0)==result.size.toLong()+1 &&
          c.getString(9)=="integer" && c.getString(12)=="integer" && c.getString(14)=="integer" &&
          listOf(10,11,13,15,16,17).all { c.getString(it)=="text" })
        check(c.getLong(3) in 0L until LIMIT.toLong())
        val replacement=when(c.getString(4)) {
          "EDIT" -> entry(c.getLong(5),c.getString(6),c.getString(7),c.getString(8))
          "DELETE" -> {
            check(c.getLong(5)==0L && (6..8).all { c.getString(it).isEmpty() })
            null
          }
          else -> error("unknown change")
        }
        result.add(Change(c.getString(1),c.getString(2),c.getInt(3),replacement).also(::validate))
      }
    }
    return result.toList()
  }
  private fun project(base:SyntheticCustomEntryLedger.Snapshot,events:List<Change>):History {
    val active=base.rows.associateBy { it.operationId }.toMutableMap()
    val operationIds=active.keys.toMutableSet()
    for(event in events) {
      validate(event)
      check(operationIds.add(event.operationId))
      val previous=active[event.targetId] ?: error("missing or removed target")
      check(previous.revision==event.expectedRevision)
      if(event.replacement==null) active.remove(event.targetId)
      else {
        check(previous.entry!=event.replacement)
        active[event.targetId]=previous.copy(entry=event.replacement,revision=previous.revision+1)
      }
    }
    val rows=active.values.sortedWith(compareBy<SyntheticCustomEntryLedger.Row> { it.entry.date }.thenBy { it.operationId })
    val income=rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents }
    val expense=rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents }
    return History(events,SyntheticCustomEntryLedger.Snapshot(rows,income,expense))
  }
  internal fun initialize(db:SQLiteDatabase) { check(!present(db)); db.execSQL(CREATE) }
  fun read(db:SQLiteDatabase):History=project(SyntheticCustomEntryLedger.read(db),readEvents(db))
  fun preflight(db:SQLiteDatabase,change:Change) {
    validate(change)
    val base=SyntheticCustomEntryLedger.read(db)
    val before=read(db)
    val existing=before.events.find { it.operationId==change.operationId }
    if(existing!=null) check(existing==change)
    else {
      check(before.events.size<LIMIT)
      project(base,before.events+change)
    }
  }
  fun apply(db:SQLiteDatabase,change:Change):History {
    validate(change)
    db.beginTransaction()
    try {
      val base=SyntheticCustomEntryLedger.read(db)
      val before=read(db)
      val existing=before.events.find { it.operationId==change.operationId }
      if(existing!=null) {
        check(existing==change)
        db.setTransactionSuccessful()
        return before
      }
      check(before.events.size<LIMIT)
      val expected=project(base,before.events+change)
      if(!present(db)) db.execSQL(CREATE)
      val e=change.replacement
      db.execSQL("INSERT INTO synthetic_custom_change_v1 VALUES(?,?,?,?,?,?,?,?,?)",
        arrayOf<Any>(before.events.size+1,change.operationId,change.targetId,change.expectedRevision,
          if(e==null) "DELETE" else "EDIT",e?.cents?:0L,e?.category?.name?:"",
          e?.description?:"",e?.date?.toString()?:""))
      val after=read(db)
      check(after==expected)
      db.setTransactionSuccessful()
      return after
    } finally { db.endTransaction() }
  }
}
