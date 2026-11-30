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
class SyntheticCustomOperationRecoveryTest {
  private fun id()=UUID.randomUUID().toString()
  private fun entry(cents:Long)=SyntheticEntryDraft.Entry(cents,SyntheticEntryDraft.Category.FOOD,
    "Despesa fictícia",java.time.LocalDate.of(2026,11,29))
  private fun request(cents:Long)=SyntheticCustomOperationRecovery.Request(id(),
    SyntheticCustomOperationRecovery.Kind.CREATE,"",0,entry(cents))
  private fun fixture(block:(File,ByteArray)->Unit) {
    System.loadLibrary("sqlcipher")
    val root=File(InstrumentationRegistry.getInstrumentation().targetContext.cacheDir,"recovery_test_"+id())
    check(root.mkdir())
    val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
    try {
      val file=File(root,"ledger.db")
      check(file.createNewFile())
      SQLiteDatabase.openDatabase(file.absolutePath,key,null,
        SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY,null).use {
          it.execSQL("CREATE TABLE recovery_fixture_marker(id INTEGER PRIMARY KEY)")
        }
      block(file,key)
    } finally { key.fill(0); assertTrue(root.deleteRecursively()) }
  }
  private fun open(file:File,key:ByteArray)=SQLiteDatabase.openDatabase(file.absolutePath,key,null,
    SQLiteDatabase.OPEN_READWRITE,null)

  @Test fun stageInterruptionRetainsExactIntentAndBlocksUnrelatedWrites()=fixture { file,key ->
    val r=request(1999)
    open(file,key).use { db ->
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,r,
        SyntheticCustomOperationRecovery.Stop.AFTER_STAGE) }.isFailure)
      assertTrue(SyntheticCustomEntryLedger.read(db).rows.isEmpty())
    }
    open(file,key).use { db ->
      assertEquals(SyntheticCustomOperationRecovery.Record(r,SyntheticCustomOperationRecovery.Phase.PENDING),
        SyntheticCustomOperationRecovery.read(db))
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,request(500)) }.isFailure)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,r.copy(entry=entry(2000))) }.isFailure)
      val recovered=SyntheticCustomOperationRecovery.recover(db)
      assertEquals(SyntheticCustomOperationRecovery.Phase.COMMITTED,recovered?.phase)
      assertEquals(1999L,SyntheticCustomEntryLedger.read(db).expense)
    }
    open(file,key).use { db ->
      assertEquals(r,SyntheticCustomOperationRecovery.recover(db)?.request)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
    }
  }

  @Test fun mutationInterruptionReconcilesExistingRowWithoutDuplicate()=fixture { file,key ->
    val r=request(1000)
    open(file,key).use { db ->
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,r,
        SyntheticCustomOperationRecovery.Stop.AFTER_MUTATION) }.isFailure)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
    }
    open(file,key).use { db ->
      assertEquals(SyntheticCustomOperationRecovery.Phase.PENDING,SyntheticCustomOperationRecovery.read(db)?.phase)
      assertEquals(SyntheticCustomOperationRecovery.Phase.COMMITTED,SyntheticCustomOperationRecovery.recover(db)?.phase)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
      assertEquals(1000L,SyntheticCustomEntryLedger.read(db).expense)
    }
  }

  @Test fun staleRevisionRejectedBeforeStagingAndDeleteReconciled()=fixture { file,key ->
    val original=request(1000)
    open(file,key).use { db ->
      val receipt=SyntheticCustomOperationRecovery.execute(db,original)
      val stale=SyntheticCustomOperationRecovery.Request(id(),SyntheticCustomOperationRecovery.Kind.DELETE,original.id,1,null)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,stale) }.isFailure)
      assertEquals(receipt,SyntheticCustomOperationRecovery.read(db))
      val remove=stale.copy(id=id(),revision=0)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,remove,
        SyntheticCustomOperationRecovery.Stop.AFTER_MUTATION) }.isFailure)
    }
    open(file,key).use { db ->
      assertEquals(SyntheticCustomOperationRecovery.Kind.DELETE,SyntheticCustomOperationRecovery.recover(db)?.request?.kind)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
      assertTrue(SyntheticCustomEntryChanges.read(db).active.rows.isEmpty())
      assertEquals(1,SyntheticCustomEntryChanges.read(db).events.size)
    }
  }

  @Test fun inspectionDistinguishesAbsentPendingAndHistoricalCommittedWithoutWriting()=fixture { file,key ->
    val first=request(1000)
    val second=request(2000)
    val absent=request(3000)
    open(file,key).use { db ->
      val resolution=SyntheticCustomOperationRecovery.Resolution.ABSENT
      assertEquals(resolution,SyntheticCustomOperationRecovery.inspect(db,first).resolution)
      assertNull(SyntheticCustomOperationRecovery.read(db))
      SyntheticCustomOperationRecovery.execute(db,first)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,second,
        SyntheticCustomOperationRecovery.Stop.AFTER_STAGE) }.isFailure)
    }
    SQLiteDatabase.openDatabase(file.absolutePath,key,null,SQLiteDatabase.OPEN_READONLY,null).use { db ->
      assertEquals(SyntheticCustomOperationRecovery.Resolution.COMMITTED,SyntheticCustomOperationRecovery.inspect(db,first).resolution)
      assertEquals(SyntheticCustomOperationRecovery.Resolution.PENDING,SyntheticCustomOperationRecovery.inspect(db,second).resolution)
      assertEquals(SyntheticCustomOperationRecovery.Resolution.ABSENT,SyntheticCustomOperationRecovery.inspect(db,absent).resolution)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.inspect(db,first.copy(entry=entry(999))) }.isFailure)
      assertTrue(runCatching { SyntheticCustomOperationRecovery.inspect(db,second.copy(entry=entry(999))) }.isFailure)
      assertEquals(1,SyntheticCustomEntryLedger.read(db).rows.size)
      assertEquals(second,SyntheticCustomOperationRecovery.read(db)?.request)
    }
  }
}
