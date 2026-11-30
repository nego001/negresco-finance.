package com.negresco.finance.security

import java.time.YearMonth
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialIntegratedAuditTest {
  private val month=YearMonth.of(2027,1)
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private fun row(id:Int,m:YearMonth,cents:Long,category:SyntheticEntryDraft.Category,description:String)=
    SyntheticCustomEntryLedger.Row("00000000-0000-0000-0000-%012d".format(java.util.Locale.ROOT,id),
      SyntheticEntryDraft.Entry(cents,category,description,m.atDay(1)))
  private fun snapshot(rows:List<SyntheticCustomEntryLedger.Row>)=SyntheticCustomEntryLedger.Snapshot(rows,
    rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
    rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents })
  private fun report(rows:List<SyntheticCustomEntryLedger.Row>)=SyntheticFinancialInsights.build(snapshot(rows),month)
  @Test fun maximumLedgerReconcilesAndIsOrderIndependent() {
    val rows=(0 until 1000).map { i ->
      val m=month.minusMonths((i%4).toLong())
      row(i+1,m,100_000_000L,if((i/4)%2==0) food else transport,"Compra "+i)
    }
    val r=report(rows)
    assertEquals(250,r.current.count)
    assertEquals(25_000_000_000L,r.current.totals.expense)
    assertEquals(r.current.totals.expense,r.budgets.sumOf { it.spentCents })
    assertEquals(r.current.totals.expense,r.adaptive.habits.sumOf { it.cents })
    assertEquals(r.current.count,r.adaptive.habits.sumOf { it.count })
    assertEquals(0,r.unusualCount)
    assertNull(r.projection)
    assertEquals(r,report(rows.reversed()))
    assertThrows(IllegalArgumentException::class.java) {
      report(rows+row(1001,month,1,food,"Extra"))
    }
  }
  @Test fun historicalEstimatesAndObservedAmountsAreNeverAddedTogether() {
    val rows=(1..3).flatMap { n ->
      val m=month.minusMonths(n.toLong())
      listOf(row(n*10,m,50000,salary,"Salario"),
        row(n*10+1,m,10000,food,"Mercado"),
        row(n*10+2,m,5000,transport,"Passe"))
    }+row(99,month,10000,food,"Mercado")
    val before=snapshot(rows)
    val r=SyntheticFinancialInsights.build(before,month)
    val p=requireNotNull(r.projection)
    assertEquals(35000L,p.estimated.balance)
    assertEquals(-10000L,r.current.totals.balance)
    assertEquals(10000L,r.budgets.sumOf { it.spentCents })
    assertEquals(5000L,r.expenseForecast.totalEstimatedCents)
    assertEquals(1,r.expenseForecast.matchingDescriptionCount)
    val scenario=SyntheticFinancialScenario.simulate(p.estimated,0,0,0,2)
    assertEquals(70000L,scenario.cumulativeNet)
    val goal=SyntheticSavingsGoal.plan(100000,30000,2,p)
    assertEquals(35000L,goal.monthlyRequiredCents)
    val advice=SyntheticFinancialAdvisor.build(r)
    assertEquals(SyntheticFinancialAdvisor.Kind.RECORDED_DEFICIT,advice.first().kind)
    assertEquals(10000L,advice.first().evidenceCents)
    assertEquals(before,snapshot(rows))
    assertEquals(r,SyntheticFinancialInsights.build(before,month))
  }
  @Test fun corruptedInputsFailBeforeAnalytics() {
    val a=row(1,month,100,food,"Compra")
    assertThrows(IllegalStateException::class.java) { report(listOf(a,a)) }
    assertThrows(IllegalStateException::class.java) {
      SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(listOf(a),0,99),month)
    }
    assertThrows(IllegalArgumentException::class.java) {
      report(listOf(a.copy(entry=a.entry.copy(cents=0))))
    }
    assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialInsights.build(snapshot(listOf(a)),YearMonth.of(2101,1))
    }
  }
  @Test fun historicalBoundsAtSupportedCalendarEdges() {
    val first=YearMonth.of(1900,1)
    val last=YearMonth.of(2100,12)
    val rows=listOf(row(1,first,100,food,"Inicio"),row(2,last,200,transport,"Fim"))
    val a=SyntheticFinancialInsights.build(snapshot(rows),first)
    val b=SyntheticFinancialInsights.build(snapshot(rows),last)
    assertEquals(100L,a.current.totals.expense)
    assertEquals(200L,b.current.totals.expense)
    assertNull(a.projection)
    assertNull(b.projection)
    assertEquals(0,a.expenseForecast.possibleCount)
    assertEquals(0,b.expenseForecast.possibleCount)
  }
}
