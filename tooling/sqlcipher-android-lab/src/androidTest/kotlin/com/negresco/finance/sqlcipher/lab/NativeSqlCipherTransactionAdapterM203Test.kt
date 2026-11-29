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
import com.negresco.finance.sqlcipher.lab.NativeSqlCipherTransactionAdapterM203.Request as Req
import com.negresco.finance.sqlcipher.lab.NativeSqlCipherTransactionAdapterM203.Result as Res

@RunWith(AndroidJUnit4::class)
class NativeSqlCipherTransactionAdapterM203Test {
  private val ctx get() = InstrumentationRegistry.getInstrumentation().targetContext
  private val file get() = File(ctx.noBackupFilesDir,"negresco_sqlcipher_synthetic_v1.db")
  private val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
  private val id = "20300000-0000-4000-8000-000000000001"
  private val other = "20300000-0000-4000-8000-000000000002"
  private val salary = SyntheticFinancialLedger.Entry(1,10001,SyntheticFinancialLedger.Category.SALARY)
  private val food = SyntheticFinancialLedger.Entry(2,3001,SyntheticFinancialLedger.Category.FOOD)
  private var owned = false
  private fun files() = listOf(file,File(file.path+"-wal"),File(file.path+"-shm"),File(file.path+"-journal"))
  @Before fun cleanStart() { assertTrue(files().none { it.exists() }) }
  @After fun cleanup() {
    try { if(owned) files().forEach { if(it.exists()) assertTrue(it.delete()) } }
    finally { key.fill(0) }
  }
  private fun create(): SyntheticFinancialLedger { owned=true;return SyntheticFinancialLedger.create(ctx,key) }

  @Test fun typedAppendOverviewHistory() {
    create().use { ledger ->
      val a=NativeSqlCipherTransactionAdapterM203(ledger)
      val receipt=(a.execute(Req.Append(id,listOf(salary,food))) as Res.Append).receipt
      assertEquals(SyntheticFinancialLedger.OperationDisposition.COMMITTED_NOW,receipt.disposition)
      assertEquals(7000L,receipt.receipt.totalsAtCommit.balanceCents)
      assertEquals(receipt.receipt.totalsAtCommit,(a.execute(Req.Overview) as Res.Overview).totals)
      val page=(a.execute(Req.History(limit=1)) as Res.History).page
      assertEquals(listOf(salary),page.entries);assertEquals(1L,page.nextAfterId)
    }
  }
  @Test fun recoveryAfterReopenPreservesOriginalReceipt() {
    val first=create().use {
      (NativeSqlCipherTransactionAdapterM203(it).execute(Req.Append(id,listOf(salary))) as Res.Append).receipt.receipt
    }
    SyntheticFinancialLedger.open(ctx,key).use { ledger ->
      val a=NativeSqlCipherTransactionAdapterM203(ledger)
      a.execute(Req.Append(other,listOf(food)))
      val before=ledger.checkpointFixtureOnly()
      assertEquals(first,(a.execute(Req.Recover(id,listOf(salary))) as Res.Recover).receipt)
      assertEquals(before,ledger.checkpointFixtureOnly())
      assertEquals(2L,ledger.totals().count)
    }
  }
  @Test fun missingRecoveryDoesNotInsertEvenIfRowsMatch() {
    create().use { ledger ->
      val a=NativeSqlCipherTransactionAdapterM203(ledger)
      a.execute(Req.Append(id,listOf(salary)))
      val before=ledger.checkpointFixtureOnly()
      assertNull((a.execute(Req.Recover(other,listOf(salary))) as Res.Recover).receipt)
      assertNull((a.execute(Req.Recover(other,listOf(food))) as Res.Recover).receipt)
      assertEquals(before,ledger.checkpointFixtureOnly())
    }
  }
  @Test fun conflictingRecoveryAndReplayDoNotMutate() {
    create().use { ledger ->
      val a=NativeSqlCipherTransactionAdapterM203(ledger)
      val first=(a.execute(Req.Append(id,listOf(salary))) as Res.Append).receipt
      val before=ledger.checkpointFixtureOnly()
      assertTrue(runCatching { a.execute(Req.Recover(id,listOf(salary.copy(cents=9)))) }.isFailure)
      val replay=(a.execute(Req.Append(id,listOf(salary))) as Res.Append).receipt
      assertEquals(SyntheticFinancialLedger.OperationDisposition.PREVIOUSLY_COMMITTED,replay.disposition)
      assertEquals(first.receipt,replay.receipt)
      assertEquals(before,ledger.checkpointFixtureOnly())
    }
  }
  @Test fun failedBatchRollsBackAndHasNoReceipt() {
    create().use { ledger ->
      val a=NativeSqlCipherTransactionAdapterM203(ledger)
      a.execute(Req.Append(id,listOf(salary)))
      val before=ledger.checkpointFixtureOnly()
      assertTrue(runCatching { a.execute(Req.Append(other,listOf(food,salary))) }.isFailure)
      assertNull((a.execute(Req.Recover(other,listOf(food,salary))) as Res.Recover).receipt)
      assertEquals(before,ledger.checkpointFixtureOnly())
      assertNull(ledger.findById(food.id))
    }
  }
  @Test fun invalidAndClosedRequestsFailWithoutGrant() {
    val ledger=create()
    val a=NativeSqlCipherTransactionAdapterM203(ledger)
    try {
      assertTrue(runCatching { a.execute(Req.Recover("invalid",listOf(salary))) }.isFailure)
      assertTrue(runCatching { a.execute(Req.Recover(id,emptyList())) }.isFailure)
      assertTrue(runCatching { a.execute(Req.Append(id,listOf(salary.copy(cents=0)))) }.isFailure)
      assertEquals(0L,ledger.totals().count)
    } finally { ledger.close() }
    assertTrue(runCatching { a.execute(Req.Overview) }.isFailure)
    assertTrue(runCatching { a.execute(Req.Recover(id,listOf(salary))) }.isFailure)
  }
}
