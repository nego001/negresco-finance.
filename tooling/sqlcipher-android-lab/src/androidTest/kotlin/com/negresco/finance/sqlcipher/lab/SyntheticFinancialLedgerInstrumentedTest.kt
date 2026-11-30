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
  private fun files() = listOf(file,File(file.path+"-wal"),File(file.path+"-shm"),File(file.path+"-journal"),financialWitness,financialPending,financialAck)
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

  @Test fun analyticsEmptyAndIncomeOnlyHaveNoExpenseShare() {
    create().use {
      val empty=it.analytics()
      assertEquals(SyntheticFinancialLedger.Totals(0,0,0),empty.totals)
      assertEquals(3,empty.categories.size)
      assertTrue(empty.categories.all { c -> c.count==0L && c.cents==0L && c.expenseBasisPoints==0 })
      assertNull(empty.largestExpenseCategory)
      it.appendBatch(listOf(entry(1,100,salary)))
      val income=it.analytics()
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),income.totals)
      assertEquals(0,income.categories.sumOf { c -> c.expenseBasisPoints })
      assertNull(income.largestExpenseCategory)
    }
  }
  @Test fun analyticsGroupedAmountsAndSharesPersistAfterReopen() {
    create().use { it.appendBatch(listOf(entry(1,100001,salary),entry(2,10000,food),
      entry(3,10002,food),entry(4,3003,transport))) }
    SyntheticFinancialLedger.open(ctx,key).use {
      val a=it.analytics()
      assertEquals(it.totals(),a.totals)
      assertEquals(listOf(1L,2L,1L),a.categories.map { c -> c.count })
      assertEquals(listOf(100001L,20002L,3003L),a.categories.map { c -> c.cents })
      assertEquals(listOf(0,8695,1305),a.categories.map { c -> c.expenseBasisPoints })
      assertEquals(food,a.largestExpenseCategory)
    }
  }
  @Test fun analyticsRoundingComplementAndLargestTieAreDeterministic() {
    create().use {
      it.appendBatch(listOf(entry(1,1,food),entry(2,31,transport)))
      val a=it.analytics()
      assertEquals(listOf(0,313,9687),a.categories.map { c -> c.expenseBasisPoints })
      assertEquals(10000,a.categories.sumOf { c -> c.expenseBasisPoints })
      assertEquals(transport,a.largestExpenseCategory)
      it.appendBatch(listOf(entry(3,30,food)))
      val tie=it.analytics()
      assertEquals(listOf(0,5000,5000),tie.categories.map { c -> c.expenseBasisPoints })
      assertEquals(food,tie.largestExpenseCategory)
    }
  }
  @Test fun analyticsOneExpenseCategoryReceivesAllShare() {
    create().use {
      it.appendBatch(listOf(entry(1,100,transport)))
      val a=it.analytics()
      assertEquals(listOf(0,0,10000),a.categories.map { c -> c.expenseBasisPoints })
      assertEquals(transport,a.largestExpenseCategory)
      assertEquals(-100L,a.totals.balanceCents)
    }
  }
  @Test fun analyticsRollbacksDoNotChangeGroupsAndCloseDeniesRead() {
    val ledger=create()
    try {
      ledger.appendBatch(listOf(entry(1,500,food)))
      val before=ledger.analytics()
      assertTrue(runCatching { ledger.appendBatch(listOf(entry(2,100,salary),entry(1,1,transport))) }.isFailure)
      assertEquals(before,ledger.analytics())
    } finally { ledger.close() }
    assertTrue(runCatching { ledger.analytics() }.isFailure)
  }
  @Test fun analyticsLargeAmountsRetainIntegerPrecision() {
    create().use {
      it.appendBatch((1L..100L).map { id -> entry(id,100000000,food) })
      it.appendBatch(listOf(entry(101,100000000,transport),entry(102,99999999,salary)))
      val a=it.analytics()
      assertEquals(10100000000L,a.totals.expenseCents)
      assertEquals(99999999L,a.totals.incomeCents)
      assertEquals(listOf(0,9901,99),a.categories.map { c -> c.expenseBasisPoints })
      assertEquals(it.totals(),a.totals)
    }
  }

  private fun parallelWrites(a: () -> SyntheticFinancialLedger.AppendReceipt,
    b: () -> SyntheticFinancialLedger.AppendReceipt): List<Result<SyntheticFinancialLedger.AppendReceipt>> {
    val executor = java.util.concurrent.Executors.newFixedThreadPool(2)
    val ready = java.util.concurrent.CountDownLatch(2)
    val start = java.util.concurrent.CountDownLatch(1)
    val seconds = java.util.concurrent.TimeUnit.SECONDS
    try {
      val jobs = listOf(a,b).map { operation ->
        executor.submit(java.util.concurrent.Callable {
          ready.countDown()
          check(start.await(15,seconds))
          runCatching { operation() }
        })
      }
      assertTrue(ready.await(15,seconds))
      start.countDown()
      return jobs.map { it.get(45,seconds) }
    } finally {
      start.countDown()
      executor.shutdownNow()
      assertTrue("Writer threads did not terminate",executor.awaitTermination(45,seconds))
    }
  }
  @Test fun concurrentSameHandleCommitsEachDistinctBatchExactlyOnce() {
    create().use { ledger ->
      val results=parallelWrites(
        { ledger.appendBatch(listOf(entry(1,100,salary),entry(2,30,food))) },
        { ledger.appendBatch(listOf(entry(3,200,salary),entry(4,50,transport))) })
      val receipts=results.map { it.getOrThrow() }
      assertTrue(receipts.all { it.insertedCount==2 })
      assertEquals(listOf(2L,4L),receipts.map { it.totalsAtCommit.count }.sorted())
      assertEquals(SyntheticFinancialLedger.Totals(4,300,80),ledger.totals())
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(220L,it.totals().balanceCents) }
  }
  @Test fun independentConnectionsCommitDistinctBatchesWithoutLostUpdate() {
    create().use { first ->
      SyntheticFinancialLedger.open(ctx,key).use { second ->
        val results=parallelWrites(
          { first.appendBatch(listOf(entry(1,100,salary))) },
          { second.appendBatch(listOf(entry(2,33,food))) })
        val receipts=results.map { it.getOrThrow() }
        assertEquals(listOf(1L,2L),receipts.map { it.totalsAtCommit.count }.sorted())
        assertEquals(SyntheticFinancialLedger.Totals(2,100,33),first.totals())
        assertEquals(first.totals(),second.totals())
      }
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(67L,it.totals().balanceCents) }
  }
  @Test fun independentConnectionsDuplicateRaceRollsBackLosingBatch() {
    create().use { first ->
      SyntheticFinancialLedger.open(ctx,key).use { second ->
        val results=parallelWrites(
          { first.appendBatch(listOf(entry(11,10,food),entry(99,100,salary))) },
          { second.appendBatch(listOf(entry(22,20,transport),entry(99,200,salary))) })
        assertEquals(1,results.count { it.isSuccess })
        assertEquals(1,results.count { it.isFailure })
        val winner=if (results[0].isSuccess) 11L else 22L
        val loser=if (winner==11L) 22L else 11L
        assertNotNull(first.findById(winner))
        assertNull(second.findById(loser))
        assertEquals(listOf(winner,99L),first.history().entries.map { it.id })
        assertEquals(results.single { it.isSuccess }.getOrThrow().totalsAtCommit,second.totals())
      }
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(2L,it.totals().count) }
  }
  @Test fun independentConnectionsCannotExceedSharedCapacity() {
    create().use { first ->
      (1L..999L).toList().chunked(100).forEach { ids ->
        first.appendBatch(ids.map { id -> entry(id,1,food) })
      }
      SyntheticFinancialLedger.open(ctx,key).use { second ->
        val results=parallelWrites(
          { first.appendBatch(listOf(entry(1000,1,salary))) },
          { second.appendBatch(listOf(entry(1001,1,transport))) })
        assertEquals(1,results.count { it.isSuccess })
        assertEquals(1,results.count { it.isFailure })
        assertEquals(1000L,first.totals().count)
        assertEquals(first.totals(),second.totals())
        assertEquals(1,listOf(first.findById(1000),second.findById(1001)).count { it!=null })
      }
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(1000L,it.totals().count) }
  }
  @Test fun receiptReportsOnlyCommittedBatchAndRejectsOversizedInput() {
    create().use { ledger ->
      val receipt=ledger.appendBatch(listOf(entry(1,100,salary),entry(2,25,food)))
      assertEquals(SyntheticFinancialLedger.AppendReceipt(2,SyntheticFinancialLedger.Totals(2,100,25)),receipt)
      assertTrue(runCatching { ledger.appendBatch((3L..103L).map { entry(it,1,food) }) }.isFailure)
      assertTrue(runCatching { ledger.appendBatch(listOf(entry(3,1,food),entry(1,1,food))) }.isFailure)
      assertEquals(receipt.totalsAtCommit,ledger.totals())
      ledger.appendBatch(listOf(entry(3,10,transport)))
      assertEquals(75L,receipt.totalsAtCommit.balanceCents)
      assertEquals(65L,ledger.totals().balanceCents)
    }
  }

  @Test fun recoveryObservesExactBatchAfterKeyedReopen() {
    val batch=listOf(entry(1,100,salary),entry(9,30,food))
    create().use { it.appendBatch(batch) } // deliberately discard local receipt
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.RecoveryObservation(
        SyntheticFinancialLedger.RecoveryState.ALL_MATCH,2,0,0),it.observeAttempt(batch))
      assertEquals(SyntheticFinancialLedger.Totals(2,100,30),it.totals())
      assertEquals(SyntheticFinancialLedger.RecoveryState.ALL_MATCH,it.observeAttempt(batch.reversed()).state)
    }
  }
  @Test fun recoveryObservesAbsentBatchWithoutCreatingRows() {
    val batch=listOf(entry(3,10,food),entry(4,20,transport))
    create().use { it.appendBatch(listOf(entry(1,100,salary))) }
    SyntheticFinancialLedger.open(ctx,key).use {
      val before=it.totals()
      assertEquals(SyntheticFinancialLedger.RecoveryObservation(
        SyntheticFinancialLedger.RecoveryState.ALL_ABSENT,0,2,0),it.observeAttempt(batch))
      assertEquals(before,it.totals())
      assertNull(it.findById(3))
    }
  }
  @Test fun recoveryDistinguishesPartialMatchFromConflict() {
    create().use {
      it.appendBatch(listOf(entry(1,100,salary),entry(2,30,food)))
      assertEquals(SyntheticFinancialLedger.RecoveryObservation(
        SyntheticFinancialLedger.RecoveryState.PARTIAL_MATCH,1,1,0),
        it.observeAttempt(listOf(entry(1,100,salary),entry(3,10,food))))
      assertEquals(SyntheticFinancialLedger.RecoveryObservation(
        SyntheticFinancialLedger.RecoveryState.CONFLICT,1,1,1),
        it.observeAttempt(listOf(entry(1,100,salary),entry(2,30,transport),entry(3,10,food))))
      assertEquals(SyntheticFinancialLedger.RecoveryState.CONFLICT,
        it.observeAttempt(listOf(entry(2,31,food))).state)
      assertEquals(SyntheticFinancialLedger.Totals(2,100,30),it.totals())
    }
  }
  @Test fun recoveryAfterDuplicateRollbackNeverReportsFullMatch() {
    val attempted=listOf(entry(2,20,food),entry(1,99,salary))
    create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      assertTrue(runCatching { it.appendBatch(attempted) }.isFailure)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.RecoveryObservation(
        SyntheticFinancialLedger.RecoveryState.CONFLICT,0,1,1),it.observeAttempt(attempted))
      assertNull(it.findById(2))
      assertEquals(100L,it.totals().balanceCents)
    }
  }
  @Test fun recoveryRejectsInvalidBatchAndClosedConnection() {
    val ledger=create()
    try {
      val valid=entry(1,100,salary)
      for (bad in listOf(emptyList(),listOf(valid,valid),listOf(entry(0,1,food)),
        listOf(entry(1,0,food)),(1L..101L).map { entry(it,1,food) })) {
        assertTrue(runCatching { ledger.observeAttempt(bad) }.isFailure)
      }
      assertEquals(0L,ledger.totals().count)
    } finally { ledger.close() }
    assertTrue(runCatching { ledger.observeAttempt(listOf(entry(1,1,food))) }.isFailure)
  }
  @Test fun recoveryReconcilesMaximumBatchAcrossIndependentConnections() {
    val batch=(1L..100L).map { entry(it,it,food) }
    create().use { first ->
      SyntheticFinancialLedger.open(ctx,key).use { second ->
        assertEquals(SyntheticFinancialLedger.RecoveryState.ALL_ABSENT,second.observeAttempt(batch).state)
        first.appendBatch(batch)
        assertEquals(SyntheticFinancialLedger.RecoveryObservation(
          SyntheticFinancialLedger.RecoveryState.ALL_MATCH,100,0,0),second.observeAttempt(batch))
        assertEquals(5050L,second.totals().expenseCents)
      }
    }
  }

  @Test fun biometricFinancialAppendRejectsMalformedFrameWithoutChangingLedger() {
    create().use { it.appendBatch(listOf(entry(1,100,salary))) }
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      val failure=runCatching { kotlinx.coroutines.runBlocking {
        BiometricFinancialAppendLab.appendExistingForLabOnly(activity.get(),ByteArray(1),listOf(entry(2,10,food)))
      }}.exceptionOrNull()
      assertTrue(failure is BiometricSqlCipherKeyEnvelopeLab.Unavailable)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),it.totals())
      assertNull(it.findById(2))
    }
  }
  @Test fun biometricFinancialAppendRejectsStoppedActivityBeforeKeyAccess() {
    create().use { it.appendBatch(listOf(entry(1,100,salary))) }
    val frame=byteArrayOf(0x4e,0x42,0x4b,0x57,0x01)+ByteArray(60)
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
      val failure=runCatching { kotlinx.coroutines.runBlocking {
        BiometricFinancialAppendLab.appendExistingForLabOnly(activity.get(),frame,listOf(entry(2,10,food)))
      }}.exceptionOrNull()
      assertTrue(failure is BiometricFinancialAppendLab.Unavailable)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(1L,it.totals().count)
      assertNull(it.findById(2))
    }
  }
  @Test fun biometricFinancialAppendRejectsInvalidBatchBeforePromptOrDatabaseCreation() {
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      for (batch in listOf(emptyList(),listOf(entry(1,0,food)),listOf(entry(1,1,food),entry(1,2,salary)))) {
        val failure=runCatching { kotlinx.coroutines.runBlocking {
          BiometricFinancialAppendLab.appendExistingForLabOnly(activity.get(),ByteArray(1),batch)
        }}.exceptionOrNull()
        assertTrue(failure is IllegalArgumentException)
      }
    }
    assertFalse(file.exists())
  }

  private val operationA="00000000-0000-4000-8000-000000000001"
  private val operationB="00000000-0000-4000-8000-000000000002"

  @Test fun identifiedReplayReturnsOriginalReceiptAfterReopenAndLaterWrite() {
    val batch=listOf(entry(1,100,salary),entry(2,30,food))
    val original=create().use {
      val a=it.appendIdentifiedBatch(operationA,batch)
      assertEquals(SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW,a.disposition)
      it.appendBatch(listOf(entry(3,20,transport)))
      a.receipt
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      val replay=it.appendIdentifiedBatch(operationA,batch.reversed())
      assertEquals(SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED,replay.disposition)
      assertEquals(original,replay.receipt)
      assertEquals(70L,replay.receipt.totalsAtCommit.balanceCents)
      assertEquals(50L,it.totals().balanceCents)
    }
  }
  @Test fun identifiedConflictingPayloadNeverChangesExistingLedger() {
    create().use {
      val batch=listOf(entry(1,100,salary))
      it.appendIdentifiedBatch(operationA,batch)
      for (bad in listOf(listOf(entry(1,101,salary)),listOf(entry(1,100,food)),listOf(entry(2,100,salary)))) {
        assertTrue(runCatching { it.appendIdentifiedBatch(operationA,bad) }.isFailure)
      }
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),it.totals())
      assertEquals(SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED,
        it.appendIdentifiedBatch(operationA,batch).disposition)
    }
  }
  @Test fun identifiedFailedBatchLeavesNoReceiptAndNoPartialRows() {
    create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      assertTrue(runCatching { it.appendIdentifiedBatch(operationA,listOf(entry(2,20,food),entry(1,99,salary))) }.isFailure)
      assertNull(it.findById(2))
      assertEquals(SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW,
        it.appendIdentifiedBatch(operationA,listOf(entry(2,20,food))).disposition)
      assertTrue(runCatching { it.appendIdentifiedBatch(operationB,listOf(entry(2,20,food))) }.isFailure)
      assertEquals(80L,it.totals().balanceCents)
    }
  }
  @Test fun identifiedIndependentConnectionsRaceReturnsOneCommitAndOneReplay() {
    create().use { first ->
      SyntheticFinancialLedger.open(ctx,key).use { second ->
        val batch=listOf(entry(1,100,salary),entry(2,30,food))
        val outcomes=java.util.concurrent.ConcurrentLinkedQueue<SyntheticFinancialLedger.OperationDisposition>()
        val results=parallelWrites(
          { first.appendIdentifiedBatch(operationA,batch).also { outcomes.add(it.disposition) }.receipt },
          { second.appendIdentifiedBatch(operationA,batch).also { outcomes.add(it.disposition) }.receipt })
        assertEquals(results[0].getOrThrow(),results[1].getOrThrow())
        assertEquals(1,outcomes.count { it==SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW })
        assertEquals(1,outcomes.count { it==SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED })
        assertEquals(SyntheticFinancialLedger.Totals(2,100,30),second.totals())
      }
    }
  }
  @Test fun identifiedInvalidIdAndClosedHandleAreRejected() {
    val ledger=create()
    val batch=listOf(entry(1,1,food))
    try {
      for (bad in listOf("",operationA.uppercase().replace("0","A"),"x".repeat(37))) {
        assertTrue(runCatching { ledger.appendIdentifiedBatch(bad,batch) }.isFailure)
      }
      assertEquals(0L,ledger.totals().count)
    } finally { ledger.close() }
    assertTrue(runCatching { ledger.appendIdentifiedBatch(operationA,batch) }.isFailure)
  }
  @Test fun identifiedOldSchemaIsRefusedWithoutImplicitMigration() {
    owned=true
    SyntheticSqlCipherDatabase.createFreshSynthetic(ctx,key).use { db ->
      db.execSQL("CREATE TABLE synthetic_financial_meta(version INTEGER NOT NULL CHECK(version=1))")
      db.execSQL("INSERT INTO synthetic_financial_meta(version) VALUES (1)")
      db.execSQL("""CREATE TABLE synthetic_financial_entry(
        id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 1000000),
        cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
        category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')))""")
      db.execSQL("INSERT INTO synthetic_financial_entry(id,cents,category) VALUES (1,123,'SALARY')")
    }
    assertTrue(runCatching { SyntheticFinancialLedger.open(ctx,key).close() }.isFailure)
    SyntheticSqlCipherDatabase.openExistingSynthetic(ctx,key).use { db ->
      db.rawQuery("SELECT version FROM synthetic_financial_meta",null).use { c ->
        assertTrue(c.moveToFirst())
        assertEquals(1,c.getInt(0))
      }
      db.rawQuery("SELECT id,cents,category FROM synthetic_financial_entry",null).use { c ->
        assertTrue(c.moveToFirst())
        assertEquals(1L,c.getLong(0))
        assertEquals(123L,c.getLong(1))
        assertEquals("SALARY",c.getString(2))
        assertFalse(c.moveToNext())
      }
      db.rawQuery("SELECT count(*) FROM sqlite_master WHERE name='synthetic_financial_operation'",null).use { c ->
        assertTrue(c.moveToFirst())
        assertEquals(0L,c.getLong(0))
      }
    }
  }

  private val financialWitness get() = File(ctx.noBackupFilesDir,SyntheticFinancialCrashProbe.WITNESS_FILE)
  private val financialPending get() = File(ctx.noBackupFilesDir,SyntheticFinancialCrashProbe.WITNESS_PENDING_FILE)
  private val financialAck get() = File(ctx.noBackupFilesDir,SyntheticFinancialCrashProbe.ACK_FILE)
  private fun awaitFinancialProcessDeath(method:String, point:SyntheticFinancialCrashProbe.Point) {
    assertTrue(listOf(financialWitness,financialPending,financialAck).none { it.exists() })
    val result=ctx.contentResolver.call(android.net.Uri.parse("content://${SyntheticSqlCipherCrashProvider.AUTHORITY}"),method,null,null)
    assertNotNull("Isolated provider did not accept crash fixture",result)
    val manager=ctx.getSystemService(android.content.Context.ACTIVITY_SERVICE) as android.app.ActivityManager
    val prefix=point.name+":"
    val deadline=android.os.SystemClock.elapsedRealtime()+15_000L
    var pid:Int?=null
    while (android.os.SystemClock.elapsedRealtime()<deadline && pid==null) {
      if (financialWitness.isFile) {
        val observed=financialWitness.readText(Charsets.US_ASCII)
        if (observed.startsWith(prefix)) pid=observed.removePrefix(prefix).toIntOrNull()
      }
      if (pid==null) Thread.sleep(100L)
    }
    val remote=checkNotNull(pid) { "Exact crash boundary not witnessed" }
    assertTrue(remote>0 && remote!=android.os.Process.myPid())
    val live=checkNotNull(manager.runningAppProcesses)
    assertTrue("Expected live isolated PID at witnessed boundary",live.any {
      it.pid==remote && it.uid==android.os.Process.myUid() &&
        it.processName==ctx.packageName+":sqlcipher_crash_test"
    })
    assertTrue("Could not acknowledge isolated crash boundary",financialAck.createNewFile())
    val deathDeadline=android.os.SystemClock.elapsedRealtime()+15_000L
    var dead=false
    while (android.os.SystemClock.elapsedRealtime()<deathDeadline && !dead) {
      val running=checkNotNull(manager.runningAppProcesses)
      dead=running.none { it.pid==remote || it.processName.endsWith(":sqlcipher_crash_test") }
      if (!dead) Thread.sleep(100L)
    }
    assertTrue("Crash subprocess still running",dead)
  }
  private fun seedCrashFixture() {
    for (i in key.indices) key[i]=(i*7+1).toByte()
    create().use { it.appendBatch(listOf(entry(1,100,salary))) }
  }
  @Test fun killedFinancialProcessBeforeCommitRollsBackRowsAndReceipt() {
    seedCrashFixture()
    awaitFinancialProcessDeath(SyntheticSqlCipherCrashProvider.FINANCIAL_BEFORE,
      SyntheticFinancialCrashProbe.Point.BEFORE_COMMIT)
    val batch=SyntheticFinancialCrashProbe.batch()
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),it.totals())
      assertEquals(SyntheticFinancialLedger.RecoveryState.ALL_ABSENT,it.observeAttempt(batch).state)
      val before=it.checkpointFixtureOnly()
      val adapter=NativeSqlCipherTransactionAdapterM203(it)
      val assessment=(adapter.execute(NativeSqlCipherTransactionAdapterM203.Request.AssessRecovery(
        SyntheticFinancialCrashProbe.OPERATION_ID,batch)) as NativeSqlCipherTransactionAdapterM203.Result.AssessRecovery).assessment
      assertEquals(SyntheticFinancialLedger.RecoveryDisposition.MISSING_ALL_ABSENT,assessment.disposition)
      assertNull(assessment.receipt)
      assertEquals(before,it.checkpointFixtureOnly())
      val receipt=it.appendIdentifiedBatch(SyntheticFinancialCrashProbe.OPERATION_ID,batch)
      assertEquals(SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW,receipt.disposition)
      assertEquals(SyntheticFinancialLedger.Totals(3,100,50),receipt.receipt.totalsAtCommit)
    }
  }
  @Test fun killedFinancialProcessAfterCommitRecoversOriginalReceiptWithoutDuplicate() {
    seedCrashFixture()
    awaitFinancialProcessDeath(SyntheticSqlCipherCrashProvider.FINANCIAL_AFTER,
      SyntheticFinancialCrashProbe.Point.AFTER_COMMIT)
    val batch=SyntheticFinancialCrashProbe.batch()
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.Totals(3,100,50),it.totals())
      assertEquals(SyntheticFinancialLedger.RecoveryState.ALL_MATCH,it.observeAttempt(batch).state)
      val before=it.checkpointFixtureOnly()
      val adapter=NativeSqlCipherTransactionAdapterM203(it)
      val assessment=(adapter.execute(NativeSqlCipherTransactionAdapterM203.Request.AssessRecovery(
        SyntheticFinancialCrashProbe.OPERATION_ID,batch)) as NativeSqlCipherTransactionAdapterM203.Result.AssessRecovery).assessment
      assertEquals(SyntheticFinancialLedger.RecoveryDisposition.RECEIPT_FOUND,assessment.disposition)
      assertEquals(SyntheticFinancialLedger.AppendReceipt(2,SyntheticFinancialLedger.Totals(3,100,50)),assessment.receipt)
      assertEquals(before,it.checkpointFixtureOnly())
      val receipt=it.appendIdentifiedBatch(SyntheticFinancialCrashProbe.OPERATION_ID,batch)
      assertEquals(SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED,receipt.disposition)
      assertEquals(SyntheticFinancialLedger.AppendReceipt(2,SyntheticFinancialLedger.Totals(3,100,50)),receipt.receipt)
      assertEquals(SyntheticFinancialLedger.Totals(3,100,50),it.totals())
    }
  }

  @Test fun recoveryAssessmentDistinguishesMissingReceiptFromMatchingRows() {
    create().use { ledger ->
      val one=entry(1,100,salary)
      val two=entry(2,30,food)
      ledger.appendBatch(listOf(one))
      val adapter=NativeSqlCipherTransactionAdapterM203(ledger)
      val checkpoint=ledger.checkpointFixtureOnly()
      fun assess(batch:List<SyntheticFinancialLedger.Entry>) =
        (adapter.execute(NativeSqlCipherTransactionAdapterM203.Request.AssessRecovery(operationA,batch))
          as NativeSqlCipherTransactionAdapterM203.Result.AssessRecovery).assessment
      val cases=listOf(
        listOf(two) to SyntheticFinancialLedger.RecoveryDisposition.MISSING_ALL_ABSENT,
        listOf(one) to SyntheticFinancialLedger.RecoveryDisposition.MISSING_ALL_MATCH,
        listOf(one,two) to SyntheticFinancialLedger.RecoveryDisposition.MISSING_PARTIAL_MATCH,
        listOf(one.copy(cents=101)) to SyntheticFinancialLedger.RecoveryDisposition.MISSING_CONFLICT
      )
      for ((batch,expected) in cases) {
        val result=assess(batch)
        assertEquals(expected,result.disposition)
        assertNull(result.receipt)
        assertEquals(checkpoint,ledger.checkpointFixtureOnly())
      }
    }
  }

  @Test fun identifiedBiometricRejectsInvalidIdBeforePromptOrOpening() {
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      val failure=runCatching { kotlinx.coroutines.runBlocking {
        BiometricFinancialAppendLab.appendIdentifiedExistingForLabOnly(activity.get(),ByteArray(1),"invalid",listOf(entry(1,1,food)))
      }}.exceptionOrNull()
      assertTrue(failure is IllegalArgumentException)
    }
    assertFalse(file.exists())
  }
  @Test fun identifiedBiometricRejectsStoppedActivityEvenForExistingReceipt() {
    val batch=listOf(entry(1,100,salary))
    create().use { it.appendIdentifiedBatch(operationA,batch) }
    val frame=byteArrayOf(0x4e,0x42,0x4b,0x57,0x01)+ByteArray(60)
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
      val failure=runCatching { kotlinx.coroutines.runBlocking {
        BiometricFinancialAppendLab.appendIdentifiedExistingForLabOnly(activity.get(),frame,operationA,batch)
      }}.exceptionOrNull()
      assertTrue(failure is BiometricFinancialAppendLab.Unavailable)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED,it.appendIdentifiedBatch(operationA,batch).disposition)
      assertEquals(SyntheticFinancialLedger.Totals(1,100,0),it.totals())
    }
  }
  @Test fun identifiedBiometricRejectsMalformedEnvelopeWithoutReservingOperationId() {
    create().use { it.appendBatch(listOf(entry(1,100,salary))) }
    val batch=listOf(entry(2,30,food))
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      val failure=runCatching { kotlinx.coroutines.runBlocking {
        BiometricFinancialAppendLab.appendIdentifiedExistingForLabOnly(activity.get(),ByteArray(1),operationA,batch)
      }}.exceptionOrNull()
      assertTrue(failure is BiometricSqlCipherKeyEnvelopeLab.Unavailable)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertNull(it.findById(2))
      assertEquals(SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW,it.appendIdentifiedBatch(operationA,batch).disposition)
    }
  }

  @Test fun integrityAuditAcceptsMixedIdentifiedAndUnassignedRows() {
    create().use {
      assertEquals(SyntheticFinancialLedger.IntegritySummary(SyntheticFinancialLedger.Totals(0,0,0),0,0,0),it.auditIntegrity())
      it.appendBatch(listOf(entry(9,100,salary)))
      it.appendIdentifiedBatch(operationA,listOf(entry(2,30,food)))
      it.appendBatch(listOf(entry(8,40,salary)))
      it.appendIdentifiedBatch(operationB,listOf(entry(4,20,transport)))
      it.appendBatch(listOf(entry(6,10,food)))
      assertEquals(SyntheticFinancialLedger.IntegritySummary(SyntheticFinancialLedger.Totals(5,140,60),2,2,3),it.auditIntegrity())
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(80L,it.auditIntegrity().totals.balanceCents)
    }
  }
  private fun seedIntegrityReceipt() {
    create().use { it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary),entry(2,30,food))) }
  }
  private fun alterIntegrityFixture(sql:String) {
    SyntheticSqlCipherDatabase.openExistingSynthetic(ctx,key).use { it.execSQL(sql) }
  }
  private fun assertIntegrityOpenDenied() {
    assertTrue(runCatching { SyntheticFinancialLedger.open(ctx,key).close() }.exceptionOrNull()
      is SyntheticFinancialLedger.IntegrityViolation)
  }
  @Test fun integrityAuditRejectsMissingIdentifiedRow() {
    seedIntegrityReceipt()
    alterIntegrityFixture("DELETE FROM synthetic_financial_entry WHERE id=2")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditRejectsChangedIdentifiedRow() {
    seedIntegrityReceipt()
    alterIntegrityFixture("UPDATE synthetic_financial_entry SET cents=31 WHERE id=2")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditRejectsInvalidCanonicalPayload() {
    seedIntegrityReceipt()
    alterIntegrityFixture("UPDATE synthetic_financial_operation SET payload=zeroblob(length(payload))")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditRejectsDuplicateClaimOfSameRows() {
    seedIntegrityReceipt()
    alterIntegrityFixture("INSERT INTO synthetic_financial_operation SELECT '$operationB',payload,inserted_count,total_count,income_cents,expense_cents FROM synthetic_financial_operation")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditRejectsInconsistentReceiptEvenWithPlausibleTotals() {
    seedIntegrityReceipt()
    alterIntegrityFixture("UPDATE synthetic_financial_operation SET income_cents=99")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditDeniesClosedConnection() {
    val ledger=create()
    ledger.close()
    assertTrue(runCatching { ledger.auditIntegrity() }.isFailure)
  }

  @Test fun strictIntegrityAcceptsFullyIdentifiedLedgerAndStableCheckpoint() {
    val original=create().use {
      val a=NativeSqlCipherTransactionAdapterM203(it)
      val empty=(a.execute(NativeSqlCipherTransactionAdapterM203.Request.VerifyFullIntegrity)
        as NativeSqlCipherTransactionAdapterM203.Result.VerifyFullIntegrity).snapshot
      assertEquals(0L,empty.summary.totals.count)
      it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary),entry(2,30,food)))
      it.appendIdentifiedBatch(operationB,listOf(entry(3,20,transport)))
      val full=(a.execute(NativeSqlCipherTransactionAdapterM203.Request.VerifyFullIntegrity)
        as NativeSqlCipherTransactionAdapterM203.Result.VerifyFullIntegrity).snapshot
      assertEquals(SyntheticFinancialLedger.IntegritySummary(SyntheticFinancialLedger.Totals(3,100,50),2,3,0),full.summary)
      assertEquals(it.checkpointFixtureOnly(),full.checkpoint)
      full
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(original,it.auditFullyIdentifiedFixtureOnly()) }
  }
  @Test fun strictIntegrityRejectsLegacyGapWithoutChangingCompatibility() {
    create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      it.appendIdentifiedBatch(operationA,listOf(entry(2,30,food)))
      val before=it.checkpointFixtureOnly()
      assertTrue(runCatching { it.auditFullyIdentifiedFixtureOnly() }.exceptionOrNull()
        is SyntheticFinancialLedger.IntegrityViolation)
      assertEquals(1,it.auditIntegrity().unassignedRows)
      assertEquals(before,it.checkpointFixtureOnly())
    }
  }
  @Test fun strictIntegrityRejectsUnassignedTailAndMissingReceipt() {
    create().use {
      it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary)))
      it.appendBatch(listOf(entry(2,30,food)))
      assertTrue(runCatching { it.auditFullyIdentifiedFixtureOnly() }.exceptionOrNull()
        is SyntheticFinancialLedger.IntegrityViolation)
    }
    alterIntegrityFixture("DELETE FROM synthetic_financial_operation WHERE operation_id='$operationA'")
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(2,it.auditIntegrity().unassignedRows)
      assertTrue(runCatching { it.auditFullyIdentifiedFixtureOnly() }.exceptionOrNull()
        is SyntheticFinancialLedger.IntegrityViolation)
    }
  }
  @Test fun integrityAuditRejectsFractionalReceiptStorageTypes() {
    seedIntegrityReceipt()
    // SQLite INTEGER affinity alone does not prohibit a fractional REAL.
    alterIntegrityFixture("UPDATE synthetic_financial_operation SET expense_cents=30.5")
    assertIntegrityOpenDenied()
  }
  @Test fun integrityAuditRejectsFractionalCountStorageTypes() {
    seedIntegrityReceipt()
    // The valid range constraint still accepts 2.5; exact storage type must reject it.
    alterIntegrityFixture("UPDATE synthetic_financial_operation SET total_count=2.5")
    assertIntegrityOpenDenied()
  }
  @Test fun strictIntegrityRejectsClosedLedger() {
    val ledger=create()
    ledger.close()
    assertTrue(runCatching { ledger.auditFullyIdentifiedFixtureOnly() }.isFailure)
  }

  @Test fun financialCheckpointStableAcrossKeyedReopen() {
    val checkpoint=create().use {
      it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary),entry(2,30,food)))
      it.checkpointFixtureOnly()
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(checkpoint,it.checkpointFixtureOnly())
      assertEquals(SyntheticFinancialCheckpointLab.Decision.MATCH_FIXTURE_ONLY,
        it.checkpointFixtureOnly().compareWithRetainedFixture(checkpoint))
    }
  }
  @Test fun financialCheckpointDetectsRestoredOlderAuthenticatedDatabase() {
    create().use { it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary))) }
    assertTrue("Closed fixture must have no active sidecars",listOf("-wal","-shm","-journal").none { File(file.path+it).exists() })
    val old=file.readBytes()
    try {
      val retained=SyntheticFinancialLedger.open(ctx,key).use {
        it.appendIdentifiedBatch(operationB,listOf(entry(2,30,food)))
        it.checkpointFixtureOnly()
      }
      assertTrue(listOf("-wal","-shm","-journal").none { File(file.path+it).exists() })
      // Deliberate rollback injection only on this owned disposable fixture.
      java.io.FileOutputStream(file).use { it.write(old);it.fd.sync() }
      SyntheticFinancialLedger.open(ctx,key).use {
        assertEquals(100L,it.auditIntegrity().totals.balanceCents)
        assertEquals(SyntheticFinancialCheckpointLab.Decision.DENY_OLDER,
          it.checkpointFixtureOnly().compareWithRetainedFixture(retained))
      }
    } finally { old.fill(0) }
  }
  @Test fun financialCheckpointDetectsSameCountDifferentLogicalContent() {
    val retained=create().use {
      it.appendBatch(listOf(entry(1,100,salary)))
      it.checkpointFixtureOnly()
    }
    alterIntegrityFixture("UPDATE synthetic_financial_entry SET cents=101 WHERE id=1")
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialCheckpointLab.Decision.DENY_DIVERGENT,
        it.checkpointFixtureOnly().compareWithRetainedFixture(retained))
    }
  }
  @Test fun financialCheckpointIncludesOperationIdentityAndReceipt() {
    val retained=create().use {
      it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary)))
      it.checkpointFixtureOnly()
    }
    alterIntegrityFixture("UPDATE synthetic_financial_operation SET operation_id='$operationB'")
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(100L,it.totals().balanceCents)
      assertEquals(SyntheticFinancialCheckpointLab.Decision.DENY_DIVERGENT,
        it.checkpointFixtureOnly().compareWithRetainedFixture(retained))
    }
  }
  @Test fun financialCheckpointHoldsMissingOrUncheckpointedNewerState() {
    create().use {
      val retained=it.checkpointFixtureOnly()
      assertEquals(SyntheticFinancialCheckpointLab.Decision.HOLD_NO_INDEPENDENT_CHECKPOINT,
        retained.compareWithRetainedFixture(null))
      it.appendBatch(listOf(entry(1,1,food)))
      assertEquals(SyntheticFinancialCheckpointLab.Decision.HOLD_UNCHECKPOINTED_NEWER,
        it.checkpointFixtureOnly().compareWithRetainedFixture(retained))
    }
  }

  private val authorityAccount="19400000-0000-4000-8000-000000000001"
  // Explicit test-only software provider models the independent fixture signer.
  // Do not register globally or change AndroidKeyStore provider order.
  private val authorityProvider by lazy { org.bouncycastle.jce.provider.BouncyCastleProvider() }
  private fun authorityKey()=java.security.KeyPairGenerator.getInstance("Ed25519",authorityProvider).generateKeyPair()
  private fun authorityClaim(ledger:SyntheticFinancialLedger,generation:Long):
    com.negresco.finance.security.SyntheticFinancialAuthorityClaimLab {
    val checkpoint=ledger.checkpointFixtureOnly()
    return com.negresco.finance.security.SyntheticFinancialAuthorityClaimLab(authorityAccount,generation,
      checkpoint.rowCount.toInt(),checkpoint.operationCount,checkpoint.sha256)
  }
  private fun authorityResponse(claim:com.negresco.finance.security.SyntheticFinancialAuthorityClaimLab,
    nonce:ByteArray,key:java.security.KeyPair):SyntheticFinancialAuthorityDiagnosticLab.Response {
    val sig=java.security.Signature.getInstance("Ed25519",authorityProvider).run {
      initSign(key.private)
      update(com.negresco.finance.security.SyntheticFinancialAuthorityChallengeLab.payloadFixtureOnly(claim,nonce))
      sign()
    }
    return SyntheticFinancialAuthorityDiagnosticLab.Response(nonce.copyOf(),claim,sig)
  }
  @Test fun authorityDiagnosticMatchesActualSqlcipherSnapshot() {
    val signer=authorityKey()
    val retained=create().use {
      it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary)))
      authorityClaim(it,1)
    }
    SyntheticFinancialLedger.open(ctx,key).use {
      assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.MATCH_SIGNED_FIXTURE_ONLY,
        SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,1,signer.public,labVerifierProvider=authorityProvider) { account,nonce ->
          assertEquals(authorityAccount,account)
          authorityResponse(retained,nonce,signer)
        })
      assertEquals(retained,authorityClaim(it,1))
    }
  }
  @Test fun authorityDiagnosticRejectsRestoredOlderEncryptedSnapshot() {
    val signer=authorityKey()
    create().use { it.appendIdentifiedBatch(operationA,listOf(entry(1,100,salary))) }
    assertTrue(listOf("-wal","-shm","-journal").none { File(file.path+it).exists() })
    val old=file.readBytes()
    try {
      val retained=SyntheticFinancialLedger.open(ctx,key).use {
        it.appendIdentifiedBatch(operationB,listOf(entry(2,30,food)))
        authorityClaim(it,2)
      }
      assertTrue(listOf("-wal","-shm","-journal").none { File(file.path+it).exists() })
      java.io.FileOutputStream(file).use { it.write(old);it.fd.sync() }
      SyntheticFinancialLedger.open(ctx,key).use {
        assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.DENY_RESPONSE,
          SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,2,signer.public,labVerifierProvider=authorityProvider) { _,nonce ->
            authorityResponse(retained,nonce,signer)
          })
      }
    } finally { old.fill(0) }
  }
  @Test fun authorityDiagnosticRejectsWrongSignerAndMissingPin() {
    val signer=authorityKey()
    val stranger=authorityKey()
    create().use {
      val retained=authorityClaim(it,0)
      for (pin in listOf(signer.public,null)) {
        assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.DENY_RESPONSE,
          SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,0,pin,labVerifierProvider=authorityProvider) { _,nonce ->
            authorityResponse(retained,nonce,stranger)
          })
      }
    }
  }
  @Test fun authorityDiagnosticHoldsAbsentResponseAndRejectsReplay() {
    val signer=authorityKey()
    create().use {
      val retained=authorityClaim(it,0)
      assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.HOLD_MISSING_RESPONSE,
        SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,0,signer.public,labVerifierProvider=authorityProvider) { _,_->null })
      val replay=authorityResponse(retained,ByteArray(32),signer)
      assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.DENY_RESPONSE,
        SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,0,signer.public,labVerifierProvider=authorityProvider) { _,_->replay })
    }
  }
  @Test fun authorityDiagnosticRejectsConcurrentCheckpointChange() {
    val signer=authorityKey()
    create().use {
      val retained=authorityClaim(it,0)
      assertEquals(SyntheticFinancialAuthorityDiagnosticLab.Result.DENY_RESPONSE,
        SyntheticFinancialAuthorityDiagnosticLab.inspectSnapshotFixtureOnly(it,authorityAccount,0,signer.public,labVerifierProvider=authorityProvider) { _,nonce ->
          SyntheticFinancialLedger.open(ctx,key).use { other -> other.appendBatch(listOf(entry(1,100,salary))) }
          authorityResponse(retained,nonce,signer)
        })
      assertEquals(1L,it.totals().count)
    }
  }
  @Test fun authorityBiometricDiagnosticRejectsMalformedFrameWithoutResponder() {
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      val called=java.util.concurrent.atomic.AtomicBoolean(false)
      val error=runCatching { kotlinx.coroutines.runBlocking {
        SyntheticFinancialAuthorityDiagnosticLab.inspectExistingBiometricFixtureOnly(activity.get(),ByteArray(1),
          authorityAccount,0,null) { _,_->called.set(true);null }
      }}.exceptionOrNull()
      assertTrue(error is BiometricSqlCipherKeyEnvelopeLab.Unavailable)
      assertFalse(called.get())
      assertFalse(file.exists())
    }
  }
  @Test fun authorityBiometricDiagnosticRejectsStoppedActivityWithoutResponder() {
    create().close()
    val frame=byteArrayOf(0x4e,0x42,0x4b,0x57,0x01)+ByteArray(60)
    androidx.test.core.app.ActivityScenario.launch(SyntheticBiometricTestActivity::class.java).use { scenario ->
      val activity=java.util.concurrent.atomic.AtomicReference<SyntheticBiometricTestActivity>()
      scenario.onActivity { activity.set(it) }
      scenario.moveToState(androidx.lifecycle.Lifecycle.State.CREATED)
      val called=java.util.concurrent.atomic.AtomicBoolean(false)
      val error=runCatching { kotlinx.coroutines.runBlocking {
        SyntheticFinancialAuthorityDiagnosticLab.inspectExistingBiometricFixtureOnly(activity.get(),frame,
          authorityAccount,0,null) { _,_->called.set(true);null }
      }}.exceptionOrNull()
      assertTrue(error is SyntheticFinancialAuthorityDiagnosticLab.Unavailable)
      assertFalse(called.get())
    }
    SyntheticFinancialLedger.open(ctx,key).use { assertEquals(0L,it.totals().count) }
  }
}
