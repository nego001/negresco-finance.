package com.negresco.finance.security

import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialAdvisorQaTest {
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val target=YearMonth.of(2027,1)
  private fun row(month:YearMonth,cents:Long,category:SyntheticEntryDraft.Category,description:String)=
    SyntheticCustomEntryLedger.Row(UUID.randomUUID().toString(),
      SyntheticEntryDraft.Entry(cents,category,description,month.atDay(10)))
  private fun report(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents }),target)
  private fun history(income:Long=50000)=(1L..3L).flatMap {
    val m=target.minusMonths(it)
    listOf(row(m,income,salary,"Salario"),row(m,10000,food,"Mercado"),row(m,5000,transport,"Passe"))
  }
  @Test fun deficitAndBudgetEvidenceAreExactAndOrdered() {
    val rows=history()+row(target,10000,salary,"Salario")+row(target,25000,food,"Mercado")+
      row(target,4000,transport,"Passe")
    val a=SyntheticFinancialAdvisor.build(report(rows))
    assertEquals(SyntheticFinancialAdvisor.Kind.RECORDED_DEFICIT,a.first().kind)
    assertEquals(19000L,a.first().evidenceCents)
    val b=a.single { it.kind==SyntheticFinancialAdvisor.Kind.BUDGET_EXCEEDED }
    assertEquals(food,b.category)
    assertEquals(15000L,b.evidenceCents)
    assertEquals(1000L,a.single { it.kind==SyntheticFinancialAdvisor.Kind.BUDGET_NEAR }.evidenceCents)
    assertEquals(1,a.single { it.kind==SyntheticFinancialAdvisor.Kind.UNUSUAL_EXPENSES }.count)
    assertEquals(a,SyntheticFinancialAdvisor.build(report(rows.reversed())))
  }
  @Test fun historicalDeficitAndRecurringEstimatesStaySeparate() {
    val a=SyntheticFinancialAdvisor.build(report(history(10000)))
    val deficit=a.single { it.kind==SyntheticFinancialAdvisor.Kind.HISTORICAL_DEFICIT }
    assertEquals(5000L,deficit.evidenceCents)
    assertEquals(SyntheticFinancialAdvisor.Priority.HIGH,deficit.priority)
    val recurring=a.single { it.kind==SyntheticFinancialAdvisor.Kind.POSSIBLE_RECURRING }
    assertEquals(15000L,recurring.evidenceCents)
    assertEquals(2,recurring.count)
    assertFalse(a.any { it.kind==SyntheticFinancialAdvisor.Kind.RECORDED_DEFICIT })
    assertTrue(SyntheticFinancialAdvisor.summary(a).contains("não some automaticamente"))
  }
  @Test fun incompleteHistoryDoesNotClaimFinancialHealth() {
    val a=SyntheticFinancialAdvisor.build(report(emptyList()))
    assertEquals(SyntheticFinancialAdvisor.Kind.INSUFFICIENT_HISTORY,a.single().kind)
    assertNull(a.single().evidenceCents)
    assertTrue(SyntheticFinancialAdvisor.summary(emptyList()).contains("não garante equilíbrio"))
  }
  @Test fun categoryDiscrepancyRequiresManualReview() {
    val rows=history()+row(target,10000,transport,"MERCADO")
    val a=SyntheticFinancialAdvisor.build(report(rows))
    assertEquals(1,a.single { it.kind==SyntheticFinancialAdvisor.Kind.CATEGORY_REVIEW }.count)
    assertTrue(SyntheticFinancialAdvisor.summary(a).contains("Revise manualmente"))
    assertEquals(transport,rows.last().entry.category)
  }
  @Test fun stableHistoryAndNoAlertsDoNotManufactureSavings() {
    val rows=history()+row(target,50000,salary,"Salario")+row(target,1000,food,"Mercado")+
      row(target,1000,transport,"Passe")
    assertTrue(SyntheticFinancialAdvisor.build(report(rows)).isEmpty())
    val summary=SyntheticFinancialAdvisor.summary(emptyList())
    assertTrue(summary.contains("Sem promessa de economia"))
  }
}
