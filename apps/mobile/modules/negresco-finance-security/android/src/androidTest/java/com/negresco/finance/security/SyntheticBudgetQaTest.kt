package com.negresco.finance.security

import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticBudgetQaTest {
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val target=YearMonth.of(2027,1)
  private fun row(month:YearMonth,cents:Long,category:SyntheticEntryDraft.Category=food)=
    SyntheticCustomEntryLedger.Row(UUID.randomUUID().toString(),
      SyntheticEntryDraft.Entry(cents,category,"Ficticio",month.atDay(1)))
  private fun report(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents }),target)
  private fun budget(rows:List<SyntheticCustomEntryLedger.Row>,category:SyntheticEntryDraft.Category=food)=
    report(rows).budgets.single { it.category==category }
  private fun history()=listOf(row(target.minusMonths(3),7000),row(target.minusMonths(2),10000),
    row(target.minusMonths(1),15000))
  @Test fun medianUsesMonthlyCategoryTotalsNotIndividualTransactions() {
    val rows=listOf(row(target.minusMonths(3),3000),row(target.minusMonths(3),4000),
      row(target.minusMonths(2),6000),row(target.minusMonths(2),4000),
      row(target.minusMonths(1),15000),row(target,2500),row(target,3000))
    val b=budget(rows)
    assertEquals(10000L,b.suggestedCents)
    assertEquals(5500L,b.spentCents)
    assertEquals(4500L,b.remainingCents)
    assertEquals(5500L,b.usageBasisPoints)
    assertEquals(3,b.observedMonths)
  }
  @Test fun statusUsesExactThresholdsAndOverrun() {
    val statuses=listOf(1L to SyntheticFinancialInsights.BudgetStatus.WITHIN,
      7999L to SyntheticFinancialInsights.BudgetStatus.WITHIN,
      8000L to SyntheticFinancialInsights.BudgetStatus.NEAR,
      9999L to SyntheticFinancialInsights.BudgetStatus.NEAR,
      10000L to SyntheticFinancialInsights.BudgetStatus.AT_LIMIT,
      10001L to SyntheticFinancialInsights.BudgetStatus.EXCEEDED)
    for((amount,status) in statuses) assertEquals(status,budget(history()+row(target,amount)).status)
    val b=budget(history()+row(target,15000))
    assertEquals(-5000L,b.remainingCents)
    assertEquals(15000L,b.usageBasisPoints)
  }
  @Test fun missingCategoryMonthIsUnknownAndIncomeNeverCounts() {
    val rows=history().drop(1)+row(target.minusMonths(3),50000,salary)+
      row(target.minusMonths(3),50000,transport)+row(target,8000)
    val b=budget(rows)
    assertEquals(2,b.observedMonths)
    assertEquals(8000L,b.spentCents)
    assertNull(b.suggestedCents)
    assertNull(b.usageBasisPoints)
    assertNull(b.remainingCents)
    assertEquals(SyntheticFinancialInsights.BudgetStatus.INSUFFICIENT_HISTORY,b.status)
    assertEquals(listOf(food,transport),report(rows).budgets.map { it.category })
    assertTrue(SyntheticFinancialInsights.summary(report(rows)).contains("Histórico insuficiente: 2/3"))
  }
  @Test fun recordedSpendingExcludesFutureOldIncomeAndForecasts() {
    val h=history()
    val rows=h+row(target.plusMonths(1),90000)+row(target.minusMonths(4),90000)+
      row(target,80000,salary)+row(target,10000,transport)
    assertEquals(budget(h),budget(rows))
    assertEquals(0L,budget(rows).spentCents)
    assertEquals(10000L,budget(rows,transport).spentCents)
    assertEquals(report(rows).current.totals.expense,report(rows).budgets.sumOf { it.spentCents })
    assertEquals(report(rows).budgets,report(rows.reversed()).budgets)
  }
  @Test fun oneCentReferenceAndLargeUsageStayExact() {
    val h=(1L..3L).map { row(target.minusMonths(it),1) }
    val b=budget(h+row(target,100000000))
    assertEquals(1L,b.suggestedCents)
    assertEquals(1000000000000L,b.usageBasisPoints)
    assertEquals(-99999999L,b.remainingCents)
    assertEquals(SyntheticFinancialInsights.BudgetStatus.EXCEEDED,b.status)
    assertEquals(0L,budget(h).usageBasisPoints)
  }
}
