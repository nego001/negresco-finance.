package com.negresco.finance.sqlcipher.lab

import java.nio.ByteBuffer
import java.security.MessageDigest
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Instrumentation-only migration of an immutable bounded synthetic snapshot.
 * No legacy file access, cutover, delete, production data or authorization. */
internal object SecureFinancialMigrationM212 {
  enum class Kind { INCOME, EXPENSE }
  data class Entry(val id:Long,val cents:Long,val kind:Kind)
  enum class Stop { NONE, BEFORE_COMMIT, AFTER_COMMIT }
  enum class Disposition { COPIED, PREVIOUSLY_COPIED }
  data class Receipt(val disposition:Disposition,val count:Int,val balance:Long,val digest:String)
  internal class Hold : IllegalStateException("M212 migration held")
  internal class Interrupted : IllegalStateException("M212 injected interruption")

  fun snapshot(source:List<Entry>):List<Entry> {
    require(source.size in 1..1000)
    val owned=source.toList().sortedBy { it.id }
    require(owned.size in 1..1000 &&
      owned.all { it.id in 1L..1_000_000L && it.cents in 1L..100_000_000L } &&
      owned.map { it.id }.toSet().size==owned.size)
    return owned
  }
  private fun digest(rows:List<Entry>):String {
    val sha=MessageDigest.getInstance("SHA-256")
    sha.update("negresco.m212.synthetic.migration.v1".toByteArray(Charsets.US_ASCII))
    sha.update(ByteBuffer.allocate(4).putInt(rows.size).array())
    for(row in rows) sha.update(ByteBuffer.allocate(17).putLong(row.id).putLong(row.cents)
      .put(if(row.kind==Kind.INCOME)1.toByte() else 2.toByte()).array())
    return sha.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
  }
  private fun balance(rows:List<Entry>):Long=rows.fold(0L) { n,e ->
    if(e.kind==Kind.INCOME) Math.addExact(n,e.cents) else Math.subtractExact(n,e.cents)
  }
  private fun readRows(db:SQLiteDatabase):List<Entry> {
    val result=mutableListOf<Entry>()
    db.rawQuery("SELECT id,cents,kind,typeof(id),typeof(cents),typeof(kind) FROM m212_entry ORDER BY id LIMIT 1001",null).use { c ->
      while(c.moveToNext()) {
        if(result.size>=1000 || c.getString(3)!="integer" || c.getString(4)!="integer" || c.getString(5)!="text") throw Hold()
        result.add(Entry(c.getLong(0),c.getLong(1),Kind.valueOf(c.getString(2))))
      }
    }
    return snapshot(result)
  }
  data class AuditedSnapshot(val count:Int,val balance:Long,val digest:String)
  private fun verifyReceipt(db:SQLiteDatabase,rows:List<Entry>,hash:String,total:Long) {
    db.rawQuery("SELECT singleton,row_count,balance,digest,typeof(row_count),typeof(balance),typeof(digest) FROM m212_receipt",null).use { c ->
      if(!c.moveToFirst() || c.getLong(0)!=1L || c.getLong(1)!=rows.size.toLong() ||
        c.getLong(2)!=total || c.getString(3)!=hash || c.getString(4)!="integer" ||
        c.getString(5)!="integer" || c.getString(6)!="text" || c.moveToNext()) throw Hold()
    }
  }
  /** No table creation or replay: recompute destination and verify receipt. */
  fun auditExisting(db:SQLiteDatabase):AuditedSnapshot {
    db.beginTransaction()
    try {
      val rows=readRows(db)
      val hash=digest(rows)
      val total=balance(rows)
      verifyReceipt(db,rows,hash,total)
      db.setTransactionSuccessful()
      return AuditedSnapshot(rows.size,total,hash)
    } finally { db.endTransaction() }
  }
  fun copy(db:SQLiteDatabase,source:List<Entry>,stop:Stop):Receipt {
    val rows=snapshot(source)
    val hash=digest(rows)
    val total=balance(rows)
    var disposition=Disposition.COPIED
    db.beginTransaction()
    try {
      val names=mutableSetOf<String>()
      db.rawQuery("SELECT name FROM sqlite_master WHERE name IN ('m212_entry','m212_receipt') AND type='table'",null).use { c ->
        while(c.moveToNext()) names.add(c.getString(0))
      }
      if(names.isEmpty()) {
        db.execSQL("CREATE TABLE m212_entry(id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 1000000),cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),kind TEXT NOT NULL CHECK(kind IN ('INCOME','EXPENSE')))")
        db.execSQL("CREATE TABLE m212_receipt(singleton INTEGER PRIMARY KEY CHECK(singleton=1),row_count INTEGER NOT NULL CHECK(typeof(row_count)='integer' AND row_count BETWEEN 1 AND 1000),balance INTEGER NOT NULL CHECK(typeof(balance)='integer'),digest TEXT NOT NULL CHECK(length(digest)=64))")
        for(e in rows) db.execSQL("INSERT INTO m212_entry(id,cents,kind) VALUES(?,?,?)",arrayOf<Any>(e.id,e.cents,e.kind.name))
        db.execSQL("INSERT INTO m212_receipt VALUES(1,?,?,?)",arrayOf<Any>(rows.size,total,hash))
      } else {
        if(names!=setOf("m212_entry","m212_receipt")) throw Hold()
        disposition=Disposition.PREVIOUSLY_COPIED
      }
      // Verify the actual destination, not merely an asserted receipt/hash.
      if(readRows(db)!=rows) throw Hold()
      verifyReceipt(db,rows,hash,total)
      if(stop==Stop.BEFORE_COMMIT) throw Interrupted()
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
    if(stop==Stop.AFTER_COMMIT) throw Interrupted()
    return Receipt(disposition,rows.size,total,hash)
  }
}
