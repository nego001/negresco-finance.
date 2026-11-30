package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import java.time.YearMonth
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialPeriodReportTest {
  private val base=SyntheticDebugFinancialLedger.Overview(listOf(
    SyntheticDebugFinancialLedger.Entry(1,100000,SyntheticDebugFinancialLedger.Category.SALARY),
    SyntheticDebugFinancialLedger.Entry(2,12500,SyntheticDebugFinancialLedger.Category.FOOD),
    SyntheticDebugFinancialLedger.Entry(3,7500,SyntheticDebugFinancialLedger.Category.TRANSPORT)),100000,20000)
  private fun row(id:Int,cents:Long,category:SyntheticEntryDraft.Category,date:String)=
    SyntheticCustomEntryLedger.Row("00000000-0000-0000-0000-%012d".format(java.util.Locale.ROOT,id),
      SyntheticEntryDraft.Entry(cents,category,"Teste fictício",LocalDate.parse(date)))
  private fun snapshot(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents })
  private fun period(from:String,to:String)=SyntheticFinancialPeriodReport.Period(LocalDate.parse(from),LocalDate.parse(to))

  @Test fun openingMovementClosingExcludeUndatedAndFutureEntries() {
    val rows=listOf(row(1,10000,SyntheticEntryDraft.Category.SALARY,"2026-10-30"),
      row(2,1500,SyntheticEntryDraft.Category.FOOD,"2026-10-31"),
      row(3,2001,SyntheticEntryDraft.Category.TRANSPORT,"2026-11-30"),
      row(4,90000,SyntheticEntryDraft.Category.FOOD,"2026-12-01"))
    val report=SyntheticFinancialPeriodReport.build(base,snapshot(rows),period("2026-10-31","2026-11-30"))
    assertEquals(10000L,report.opening)
    assertEquals(3501L,report.totals.expense)
    assertEquals(6499L,report.closing)
    assertEquals(80000L,report.undated.balance)
    assertEquals(2,report.count)
    assertEquals(listOf(1500L,2001L),report.months.map { it.totals.expense })
    assertEquals(listOf(0L,1500L,2001L),report.categories.map { it.cents })
  }

  @Test fun emptyMonthsAndNegativeBalancesReconcile() {
    val rows=listOf(row(1,1000,SyntheticEntryDraft.Category.FOOD,"2026-01-01"))
    val report=SyntheticFinancialPeriodReport.build(base,snapshot(rows),period("2026-02-01","2026-04-30"))
    assertEquals(-1000L,report.opening)
    assertEquals(-1000L,report.closing)
    assertEquals(0,report.count)
    assertEquals(listOf(YearMonth.of(2026,2),YearMonth.of(2026,3),YearMonth.of(2026,4)),report.months.map { it.month })
    assertTrue(report.months.all { it.count==0 })
    assertTrue(SyntheticFinancialPeriodReport.summary(report).contains("Saldo final datado: - R$ 10,00"))
  }

  @Test fun invalidRangesFailAndLeapYearInclusiveLimitIsSupported() {
    assertTrue(runCatching { period("2026-12-01","2026-01-01") }.isFailure)
    assertTrue(runCatching { period("2024-01-01","2025-01-01") }.isFailure)
    assertTrue(runCatching { period("1899-12-31","1900-01-01") }.isFailure)
    assertEquals(12,SyntheticFinancialPeriodReport.build(base,snapshot(emptyList()),period("2024-01-01","2024-12-31")).months.size)
  }
}
