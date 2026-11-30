package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.YearMonth
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialDashboardTest {
  private val base = SyntheticDebugFinancialLedger.Overview(listOf(
    SyntheticDebugFinancialLedger.Entry(1,100000,SyntheticDebugFinancialLedger.Category.SALARY),
    SyntheticDebugFinancialLedger.Entry(2,12500,SyntheticDebugFinancialLedger.Category.FOOD),
    SyntheticDebugFinancialLedger.Entry(3,7500,SyntheticDebugFinancialLedger.Category.TRANSPORT)),100000,20000)
  private fun row(id:Int,cents:Long,category:SyntheticEntryDraft.Category,date:String)=
    SyntheticCustomEntryLedger.Row("00000000-0000-0000-0000-%012d".format(java.util.Locale.ROOT,id),
      SyntheticEntryDraft.Entry(cents,category,"Teste fictício",java.time.LocalDate.parse(date)))
  private fun snapshot(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents })

  @Test fun monthAndOverallTotalsSeparateUndatedPresetRows() {
    val rows=listOf(row(1,10000,SyntheticEntryDraft.Category.SALARY,"2026-11-01"),
      row(2,2501,SyntheticEntryDraft.Category.FOOD,"2026-11-30"),
      row(3,1500,SyntheticEntryDraft.Category.TRANSPORT,"2026-10-31"),
      row(4,999,SyntheticEntryDraft.Category.FOOD,"2026-12-01"))
    val result=SyntheticFinancialDashboard.build(base,snapshot(rows),YearMonth.of(2026,11))
    assertEquals(110000L,result.overall.income)
    assertEquals(25000L,result.overall.expense)
    assertEquals(80000L,result.undated.balance)
    assertEquals(7499L,result.selected.totals.balance)
    assertEquals(2,result.selected.count)
    assertEquals(listOf(10000L,2501L,0L),result.categories.map { it.cents })
    assertEquals(6,result.months.size)
    assertEquals(YearMonth.of(2026,6),result.months.first().month)
    assertEquals(-1500L,result.months[4].totals.balance)
    assertEquals(result.selected,result.months.last())
  }

  @Test fun emptyMonthCrossesYearBoundaryAndNegativeBalanceIsExact() {
    val rows=listOf(row(1,90000,SyntheticEntryDraft.Category.FOOD,"2025-12-31"))
    val result=SyntheticFinancialDashboard.build(base,snapshot(rows),YearMonth.of(2026,1))
    assertEquals(-10000L,result.overall.balance)
    assertEquals(0L,result.selected.totals.balance)
    assertEquals(YearMonth.of(2025,8),result.months.first().month)
    assertEquals(-90000L,result.months[4].totals.balance)
    assertTrue(SyntheticFinancialDashboard.summary(result).contains("Saldo: - R$ 100,00"))
  }

  @Test fun rejectsInconsistentSnapshotInsteadOfDisplayingWrongTotals() {
    assertTrue(runCatching {
      SyntheticFinancialDashboard.build(base,SyntheticCustomEntryLedger.Snapshot(emptyList(),1,0),YearMonth.of(2026,11))
    }.isFailure)
  }
}
