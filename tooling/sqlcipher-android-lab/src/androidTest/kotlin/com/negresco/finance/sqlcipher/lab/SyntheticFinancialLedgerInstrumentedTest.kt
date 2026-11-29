package com.negresco.finance.sqlcipher.lab

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.SecureRandom
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.*

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialLedgerInstrumentedTest {
  private val ctx get() = InstrumentationRegistry.getInstrumentation().targetContext
  private val file get() = File(ctx.noBackupFilesDir,"negresco_sqlcipher_synthetic_v1.db")
  private val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
  private var owned = false
  private fun files() = listOf(file,File(file.path+"-wal"),File(file.path+"-shm"),File(file.path+"-journal"))
  @Before fun cleanStart() { assertTrue(files().none { it.exists() }) }
  @After fun cleanup() {
    try {
      if (owned) {
        files().forEach { if (it.exists()) assertTrue(it.delete()) }
      }
    } finally { key.fill(0) }
  }
  private fun create(): SyntheticFinancialLedger {
    owned = true
    return SyntheticFinancialLedger.create(ctx,key)
  }
  private fun entry(id:Long,cents:Long,category:SyntheticFinancialLedger.Category) =
    SyntheticFinancialLedger.Entry(id,cents,category)
  private val salary = SyntheticFinancialLedger.Category.SALARY
  private val food = SyntheticFinancialLedger.Category.FOOD
  private val transport = SyntheticFinancialLedger.Category.TRANSPORT

  @Test fun integerTotalsSurviveKeyedReopen() {
    create().use { it.appendBatch(listOf(entry(1,100001,salary),entry(2,20002,food),entry(3,3003,transport))) }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.Totals(3,100001,23005),it.totals())
      assertEquals(76996L,it.totals().balanceCents)
    }
  }
  @Test fun duplicateExistingIdRollsBackEntireBatch() {
    create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      assertTrue(runCatching { it.appendBatch(listOf(entry(2,20,food),entry(1,99,salary))) }.isFailure)
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),it.totals())
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(1L,it.totals().count) }
  }
  @Test fun invalidAmountAndDuplicateBatchRejectedBeforeWrite() {
    create().use {
      for (bad in listOf(listOf(entry(1,0,food)),listOf(entry(1,-1,food)),
        listOf(entry(0,1,food)),listOf(entry(1,100000001,food)),
        listOf(entry(1,1,food),entry(1,2,food)),emptyList())) {
        assertTrue(runCatching { it.appendBatch(bad) }.isFailure)
      }
      assertEquals(0L,it.totals().count)
    }
  }
  @Test fun closedLedgerRejectsAccess() {
    val ledger = create()
    ledger.close()
    ledger.close()
    assertTrue(runCatching { ledger.totals() }.isFailure)
    assertTrue(runCatching { ledger.appendBatch(listOf(entry(1,1,food))) }.isFailure)
  }
  @Test fun wrongKeyCannotReadPersistedFinancialFixture() {
    create().use { it.appendBatch(listOf(entry(1,123,salary))) }
    val wrong = key.copyOf().also { it[0]=(it[0].toInt() xor 1).toByte() }
    try { assertTrue(runCatching { SyntheticFinancialLedger.open(ctx,wrong).close() }.isFailure) }
    finally { wrong.fill(0) }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(123L,it.totals().balanceCents) }
  }
  @Test fun emptyOrLegacyDatabaseNeverMigratesImplicitly() {
    assertTrue(runCatching { SyntheticFinancialLedger.open(ctx,key).close() }.isFailure)
    assertFalse(file.exists())
    owned = true
    SyntheticSqlCipherDatabase.createFreshSynthetic(ctx,key).close()
    assertTrue(runCatching { SyntheticFinancialLedger.open(ctx,key).close() }.isFailure)
    SyntheticSqlCipherDatabase.openExistingSynthetic(ctx,key).close()
  }

  @Test fun historyUsesStableIdOrderAndExactCursor() {
    create().use {
      it.appendBatch(listOf(entry(90,90,food),entry(2,200,salary),entry(50,50,transport),entry(8,8,food)))
      val a=it.history(limit=2)
      assertEquals(listOf(2L,8L),a.entries.map { e -> e.id })
      assertEquals(8L,a.nextAfterId)
      val b=it.history(afterId=requireNotNull(a.nextAfterId),limit=2)
      assertEquals(listOf(50L,90L),b.entries.map { e -> e.id })
      assertNull(b.nextAfterId)
      assertTrue(it.history(afterId=90).entries.isEmpty())
    }
  }
  @Test fun historyCategoryFilterPaginatesOnlyMatchingEntries() {
    create().use {
      it.appendBatch(listOf(entry(1,101,food),entry(2,202,salary),entry(3,303,food),entry(4,404,transport)))
      val a=it.history(limit=1,category=food)
      assertEquals(listOf(entry(1,101,food)),a.entries)
      assertEquals(1L,a.nextAfterId)
      val b=it.history(afterId=1,limit=1,category=food)
      assertEquals(listOf(entry(3,303,food)),b.entries)
      assertNull(b.nextAfterId)
      assertTrue(it.history(afterId=4,category=food).entries.isEmpty())
    }
  }
  @Test fun historyAndLookupPersistAfterReopen() {
    create().use { it.appendBatch(listOf(entry(3,123,transport),entry(9,456,salary))) }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(entry(3,123,transport),it.findById(3))
      assertNull(it.findById(4))
      assertEquals(listOf(entry(3,123,transport),entry(9,456,salary)),it.history().entries)
      assertEquals(333L,it.totals().balanceCents)
    }
  }
  @Test fun historyRejectsInvalidParametersAndClosedHandle() {
    val ledger=create()
    try {
      assertTrue(runCatching { ledger.history(limit=0) }.isFailure)
      assertTrue(runCatching { ledger.history(limit=101) }.isFailure)
      assertTrue(runCatching { ledger.history(afterId=-1) }.isFailure)
      assertTrue(runCatching { ledger.history(afterId=1000001) }.isFailure)
      assertTrue(runCatching { ledger.findById(0) }.isFailure)
      assertTrue(runCatching { ledger.findById(1000001) }.isFailure)
      assertNull(ledger.history(afterId=1000000).nextAfterId)
    } finally { ledger.close() }
    assertTrue(runCatching { ledger.history() }.isFailure)
    assertTrue(runCatching { ledger.findById(1) }.isFailure)
  }
  @Test fun historyDoesNotExposeRolledBackEntries() {
    create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      assertTrue(runCatching { it.appendBatch(listOf(entry(2,5,food),entry(1,7,food))) }.isFailure)
      assertNull(it.findById(2))
      assertEquals(listOf(entry(1,100,salary)),it.history().entries)
    }
  }
}
