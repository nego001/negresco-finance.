package com.negresco.finance.security

import net.zetetic.database.sqlcipher.SQLiteDatabase

/** New saved Debug databases only. Legacy data is held, never silently migrated.
 * This is an internal schema invariant, not an independent rollback authority. */
internal object SyntheticFinancialSchema {
  private val required=setOf("synthetic_preview_entry","synthetic_custom_entry_v1",
    "synthetic_custom_change_v1","synthetic_recovery_v1")
  fun version(db:SQLiteDatabase):Int=db.rawQuery("PRAGMA user_version",null).use {
    check(it.moveToFirst())
    val value=it.getInt(0)
    check(!it.moveToNext())
    value
  }
  fun verify(db:SQLiteDatabase) {
    check(version(db)==1) { "unsupported saved demo schema; migration required" }
    val actual=mutableSetOf<String>()
    db.rawQuery("SELECT name,type FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'",null).use { c ->
      while(c.moveToNext()) {
        if(c.getString(1)=="table") check(actual.add(c.getString(0)))
      }
    }
    check(actual==required) { "missing or unexpected saved demo table" }
  }
  fun initialize(db:SQLiteDatabase) {
    db.beginTransaction()
    try {
      check(version(db)==0)
      SyntheticCustomEntryLedger.initialize(db)
      SyntheticCustomEntryChanges.initialize(db)
      SyntheticCustomOperationRecovery.initialize(db)
      db.execSQL("PRAGMA user_version=1")
      verify(db)
      check(SyntheticCustomEntryLedger.read(db).rows.isEmpty())
      check(SyntheticCustomEntryChanges.read(db).events.isEmpty())
      check(SyntheticCustomOperationRecovery.read(db)==null)
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }
}
