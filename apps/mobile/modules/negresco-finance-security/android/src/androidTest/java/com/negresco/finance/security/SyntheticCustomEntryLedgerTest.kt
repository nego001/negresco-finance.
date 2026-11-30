package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.zetetic.database.sqlcipher.SQLiteDatabase
import java.io.File
import java.security.SecureRandom
import java.util.UUID
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticCustomEntryLedgerTest {
  private fun fixture(block:(File,ByteArray)->Unit) {
    System.loadLibrary("sqlcipher")
    val context=InstrumentationRegistry.getInstrumentation().targetContext
    val root=File(context.cacheDir,"custom_entry_test_"+UUID.randomUUID())
    check(root.mkdir())
    val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
    try { block(File(root,"demo.db"),key) }
    finally { key.fill(0); assertTrue(root.deleteRecursively()) }
  }
  private fun create(file:File,key:ByteArray):SQLiteDatabase {
    check(file.createNewFile())
    return SQLiteDatabase.openDatabase(file.absolutePath,key,null,
      SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY,null)
  }
  private fun entry(amount:String,category:SyntheticEntryDraft.Category)=
    SyntheticEntryDraft.parse(amount,category,"Lançamento fictício","29/11/2026")

  @Test fun exactReplayDoesNotDuplicateAndChangedPayloadFails()=fixture { file,key ->
    val id=UUID.randomUUID().toString()
    val value=entry("19,99",SyntheticEntryDraft.Category.FOOD)
    create(file,key).use { db ->
      assertTrue(SyntheticCustomEntryLedger.read(db).rows.isEmpty())
      assertEquals(SyntheticCustomEntryLedger.Disposition.INSERTED,SyntheticCustomEntryLedger.append(db,id,value).disposition)
      assertEquals(SyntheticCustomEntryLedger.Disposition.ALREADY_RECORDED,SyntheticCustomEntryLedger.append(db,id,value).disposition)
      assertTrue(runCatching { SyntheticCustomEntryLedger.append(db,id,value.copy(cents=2000)) }.isFailure)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
    }
    SQLiteDatabase.openDatabase(file.absolutePath,key,null,SQLiteDatabase.OPEN_READONLY,null).use { db ->
      val result=SyntheticCustomEntryLedger.read(db)
      assertEquals(1999L,result.expense)
      assertEquals(-1999L,result.balance)
    }
  }

  @Test fun independentEntriesCalculateExactSignedBalance()=fixture { file,key ->
    create(file,key).use { db ->
      SyntheticCustomEntryLedger.append(db,UUID.randomUUID().toString(),entry("100,00",SyntheticEntryDraft.Category.SALARY))
      val result=SyntheticCustomEntryLedger.append(db,UUID.randomUUID().toString(),entry("35,01",SyntheticEntryDraft.Category.TRANSPORT)).snapshot
      assertEquals(10_000L,result.income)
      assertEquals(3501L,result.expense)
      assertEquals(6499L,result.balance)
    }
  }

  @Test fun failedInsertionPreservesCommittedRows()=fixture { file,key ->
    create(file,key).use { db ->
      val value=entry("10,00",SyntheticEntryDraft.Category.FOOD)
      SyntheticCustomEntryLedger.append(db,UUID.randomUUID().toString(),value)
      val before=SyntheticCustomEntryLedger.read(db)
      db.execSQL("CREATE TRIGGER reject_custom BEFORE INSERT ON synthetic_custom_entry_v1 BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
      assertTrue(runCatching { SyntheticCustomEntryLedger.append(db,UUID.randomUUID().toString(),value) }.isFailure)
      assertEquals(before,SyntheticCustomEntryLedger.read(db))
    }
  }
}
