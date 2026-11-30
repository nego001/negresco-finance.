package com.negresco.finance.security

import java.time.LocalDate
import java.util.UUID
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Single durable synthetic operation slot. Caller owns the keyed DB and file lock.
 * Stage before mutation; retain the last verified receipt until a new operation.
 * Recovery is explicit, not an automatic write on startup. */
internal object SyntheticCustomOperationRecovery {
  enum class Kind { CREATE, EDIT, DELETE }
  enum class Phase { PENDING, COMMITTED }
  enum class Stop { NONE, AFTER_STAGE, AFTER_MUTATION }
  data class Request(val id:String,val kind:Kind,val target:String,val revision:Int,
    val entry:SyntheticEntryDraft.Entry?)
  data class Record(val request:Request,val phase:Phase)
  private const val TABLE="synthetic_recovery_v1"
  private const val CREATE="""CREATE TABLE synthetic_recovery_v1(
    singleton INTEGER PRIMARY KEY CHECK(singleton=1), operation_id TEXT NOT NULL,
    kind TEXT NOT NULL, target_id TEXT NOT NULL, revision INTEGER NOT NULL,
    cents INTEGER NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
    entry_date TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('PENDING','COMMITTED')))"""
  fun creation(pending:SyntheticCustomEntryAttempt.Pending)=
    Request(pending.id,Kind.CREATE,"",0,pending.entry)
  fun correction(change:SyntheticCustomEntryChanges.Change)=
    Request(change.operationId,if(change.replacement==null) Kind.DELETE else Kind.EDIT,
      change.targetId,change.expectedRevision,change.replacement)
  private fun checkId(id:String) {
    require(id.length==36 && UUID.fromString(id).toString()==id)
  }
  private fun validate(r:Request) {
    checkId(r.id)
    if(r.kind==Kind.CREATE) require(r.target.isEmpty() && r.revision==0)
    else { checkId(r.target); require(r.id!=r.target && r.revision in 0..3999) }
    if(r.kind==Kind.DELETE) require(r.entry==null)
    else SyntheticCustomEntryLedger.validated(requireNotNull(r.entry))
  }
  private fun change(r:Request)=SyntheticCustomEntryChanges.Change(r.id,r.target,r.revision,r.entry)
  private fun present(db:SQLiteDatabase)=db.rawQuery(
    "SELECT type FROM sqlite_master WHERE name=?",arrayOf(TABLE)).use {
      if(!it.moveToFirst()) false else { check(it.getString(0)=="table" && !it.moveToNext()); true }
    }
  internal fun initialize(db:SQLiteDatabase) { check(!present(db)); db.execSQL(CREATE) }
  fun read(db:SQLiteDatabase):Record? {
    if(!present(db)) return null
    return db.rawQuery("""SELECT singleton,operation_id,kind,target_id,revision,cents,category,description,entry_date,phase,
      typeof(singleton),typeof(operation_id),typeof(kind),typeof(target_id),typeof(revision),
      typeof(cents),typeof(category),typeof(description),typeof(entry_date),typeof(phase)
      FROM synthetic_recovery_v1 LIMIT 2""",null).use { c ->
      if(!c.moveToFirst()) {
        check(SyntheticFinancialSchema.version(db)==1)
        check(SyntheticCustomEntryLedger.read(db).rows.isEmpty() && SyntheticCustomEntryChanges.read(db).events.isEmpty())
        return@use null
      }
      check(c.getLong(0)==1L && c.getString(10)=="integer" &&
        c.getString(14)=="integer" && c.getString(15)=="integer" &&
        listOf(11,12,13,16,17,18,19).all { c.getString(it)=="text" })
      check(c.getLong(4) in 0L..3999L)
      val kind=Kind.valueOf(c.getString(2))
      val e=if(kind==Kind.DELETE) {
        check(c.getLong(5)==0L && (6..8).all { c.getString(it).isEmpty() }); null
      } else {
        val date=LocalDate.parse(c.getString(8))
        check(date.toString()==c.getString(8))
        SyntheticEntryDraft.Entry(c.getLong(5),SyntheticEntryDraft.Category.valueOf(c.getString(6)),c.getString(7),date)
      }
      val r=Request(c.getString(1),kind,c.getString(3),c.getInt(4),e)
      validate(r)
      val result=Record(r,Phase.valueOf(c.getString(9)))
      check(!c.moveToNext())
      if(result.phase==Phase.COMMITTED) check(evidence(db,r))
      result
    }
  }
  private fun evidence(db:SQLiteDatabase,r:Request):Boolean {
    val base=SyntheticCustomEntryLedger.read(db)
    val history=SyntheticCustomEntryChanges.read(db)
    return if(r.kind==Kind.CREATE) {
      check(history.events.none { it.operationId==r.id })
      val row=base.rows.find { it.operationId==r.id } ?: return false
      check(row.entry==r.entry); true
    } else {
      check(base.rows.none { it.operationId==r.id })
      val event=history.events.find { it.operationId==r.id } ?: return false
      check(event==change(r)); true
    }
  }
  enum class Resolution { COMMITTED, PENDING, ABSENT }
  data class Inspection(val request:Request,val resolution:Resolution)

  /** Current verified database only. Never writes or treats conflicting evidence as absent.
   * Not proof against rollback of the entire database. */
  fun inspect(db:SQLiteDatabase,r:Request):Inspection {
    validate(r)
    val slot=read(db)
    if(slot?.request?.id==r.id) {
      check(slot.request==r)
      if(slot.phase==Phase.PENDING) {
        evidence(db,r) // Even pending evidence must match the immutable payload.
        return Inspection(r,Resolution.PENDING)
      }
      check(evidence(db,r))
      return Inspection(r,Resolution.COMMITTED)
    }
    return Inspection(r,if(evidence(db,r)) Resolution.COMMITTED else Resolution.ABSENT)
  }

  private fun preflight(db:SQLiteDatabase,r:Request) {
    validate(r)
    if(evidence(db,r)) return
    if(r.kind==Kind.CREATE) check(SyntheticCustomEntryLedger.read(db).rows.size<1000)
    else SyntheticCustomEntryChanges.preflight(db,change(r))
  }
  private fun stage(db:SQLiteDatabase,r:Request) {
    db.beginTransaction()
    try {
      val previous=read(db)
      if(previous?.request?.id==r.id) {
        check(previous.request==r)
      } else {
        check(previous?.phase!=Phase.PENDING) { "recover existing operation first" }
        preflight(db,r)
        if(!present(db)) db.execSQL(CREATE)
        else db.execSQL("DELETE FROM synthetic_recovery_v1 WHERE singleton=1")
        val e=r.entry
        db.execSQL("INSERT INTO synthetic_recovery_v1 VALUES(1,?,?,?,?,?,?,?,?,?)",
          arrayOf<Any>(r.id,r.kind.name,r.target,r.revision,e?.cents?:0L,e?.category?.name?:"",
            e?.description?:"",e?.date?.toString()?:"",Phase.PENDING.name))
        check(read(db)==Record(r,Phase.PENDING))
      }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }
  private fun complete(db:SQLiteDatabase,r:Request,stop:Stop):Record {
    if(!evidence(db,r)) {
      preflight(db,r)
      if(r.kind==Kind.CREATE) SyntheticCustomEntryLedger.append(db,r.id,requireNotNull(r.entry))
      else SyntheticCustomEntryChanges.apply(db,change(r))
    }
    check(evidence(db,r))
    if(stop==Stop.AFTER_MUTATION) error("injected interruption after mutation")
    db.beginTransaction()
    try {
      check(read(db)?.request==r)
      db.execSQL("UPDATE synthetic_recovery_v1 SET phase='COMMITTED' WHERE singleton=1 AND operation_id=?",arrayOf(r.id))
      val result=Record(r,Phase.COMMITTED)
      check(read(db)==result)
      db.setTransactionSuccessful()
      return result
    } finally { db.endTransaction() }
  }
  fun execute(db:SQLiteDatabase,r:Request,stop:Stop=Stop.NONE):Record {
    stage(db,r)
    if(stop==Stop.AFTER_STAGE) error("injected interruption after stage")
    return complete(db,r,stop)
  }
  fun recover(db:SQLiteDatabase):Record? {
    val record=read(db) ?: return null
    return if(record.phase==Phase.COMMITTED) record else complete(db,record.request,Stop.NONE)
  }
}
