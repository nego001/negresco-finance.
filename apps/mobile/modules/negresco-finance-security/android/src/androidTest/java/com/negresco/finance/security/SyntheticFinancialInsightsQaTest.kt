package com.negresco.finance.security

import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialInsightsQaTest {
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val november=YearMonth.of(2026,11)
  private fun row(amount:String,date:String,description:String,category:SyntheticEntryDraft.Category=food)=
    SyntheticCustomEntryLedger.Row(UUID.randomUUID().toString(),
      SyntheticEntryDraft.parse(amount,category,description,date))
  private fun snapshot(vararg rows:SyntheticCustomEntryLedger.Row)=SyntheticCustomEntryLedger.Snapshot(
    rows.toList(),rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
    rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents })

  @Test fun exactMonthlyComparisonAndNoFutureLeak() {
    val report=SyntheticFinancialInsights.build(snapshot(
      row("500","10/10/2026","Salario",salary),
      row("100","12/10/2026","Mercado"),
      row("600","10/11/2026","Salario",salary),
      row("125,50","12/11/2026","Mercado"),
      row("999","01/12/2026","Futuro")),november)
    assertEquals(40000L,report.previous.totals.balance)
    assertEquals(47450L,report.current.totals.balance)
    assertEquals(2,report.current.count)
    assertEquals(0,report.recurringCount)
    assertEquals(0,report.unusualCount)
  }

  @Test fun recurrenceNeedsThreeConsecutiveMonthsOneEntryEachAndStableAmounts() {
    val a=row("100","01/09/2026","Passe",transport)
    val b=row("105","01/10/2026","PASSE",transport)
    val c=row("110","01/11/2026","Passe",transport)
    assertEquals(11000L,SyntheticFinancialInsights.build(snapshot(a,b,c),november).recurring.single().latestCents)
    assertEquals(0,SyntheticFinancialInsights.build(snapshot(a,c),november).recurringCount)
    assertEquals(0,SyntheticFinancialInsights.build(snapshot(a,b,c,row("100","02/11/2026","Passe",transport)),november).recurringCount)
    assertEquals(0,SyntheticFinancialInsights.build(snapshot(a,b,row("110,01","01/11/2026","Passe",transport)),november).recurringCount)
  }

  @Test fun anomalyUsesOnlyPriorThreeMonthsSameCategoryAndMinimumSample() {
    val a=row("50","01/08/2026","Mercado")
    val b=row("60","01/09/2026","Mercado")
    val c=row("70","01/10/2026","Mercado")
    val d=row("120","01/11/2026","Compra")
    val e=row("119,99","02/11/2026","Outra")
    val report=SyntheticFinancialInsights.build(snapshot(a,b,c,d,e,
      row("1","01/10/2026","Onibus",transport),
      row("999","01/07/2026","Fora"),row("999","01/12/2026","Futuro")),november)
    val flag=report.unusual.single()
    assertEquals(12000L,flag.cents)
    assertEquals(6000L,flag.medianCents)
    assertEquals(3,flag.sampleCount)
    assertEquals(0,SyntheticFinancialInsights.build(snapshot(a,b,d),november).unusualCount)
  }

  @Test fun noDataAndDuplicateOrInconsistentSnapshotFailClosed() {
    val empty=SyntheticFinancialInsights.build(snapshot(),november)
    assertEquals(0,empty.current.count)
    assertTrue(SyntheticFinancialInsights.summary(empty).contains("Comparação limitada"))
    val a=row("100","01/11/2026","Mercado")
    assertThrows(IllegalStateException::class.java) {
      SyntheticFinancialInsights.build(snapshot(a,a),november)
    }
    assertThrows(IllegalStateException::class.java) {
      SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(listOf(a),0,1),november)
    }
  }

  @Test fun outputBoundedAndOrdered() {
    val rows=mutableListOf(row("50","01/08/2026","A"),row("50","01/09/2026","B"),row("50","01/10/2026","C"))
    repeat(12) { rows+=row((100+it).toString(),"01/11/2026","Compra "+it) }
    val report=SyntheticFinancialInsights.build(snapshot(*rows.toTypedArray()),november)
    assertEquals(12,report.unusualCount)
    assertEquals(10,report.unusual.size)
    assertEquals(11100L,report.unusual.first().cents)
    assertEquals(10200L,report.unusual.last().cents)
  }
}
