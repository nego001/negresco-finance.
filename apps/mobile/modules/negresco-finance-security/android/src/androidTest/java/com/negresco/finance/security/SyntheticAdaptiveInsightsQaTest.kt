package com.negresco.finance.security

import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticAdaptiveInsightsQaTest {
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val month=YearMonth.of(2026,11)
  private fun row(date:String,category:SyntheticEntryDraft.Category,description:String="Mercado",amount:String="10")=
    SyntheticCustomEntryLedger.Row(UUID.randomUUID().toString(),SyntheticEntryDraft.parse(amount,category,description,date))
  private fun report(vararg rows:SyntheticCustomEntryLedger.Row):SyntheticAdaptiveInsights.Report {
    val snapshot=SyntheticCustomEntryLedger.Snapshot(rows.toList(),
      rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents })
    return SyntheticFinancialInsights.build(snapshot,month).adaptive
  }
  @Test fun suggestsOnlyWithUnanimousHistoryAcrossMonths() {
    val a=row("01/09/2026",food)
    val b=row("02/10/2026",food,"MERCADO")
    val c=row("03/10/2026",food)
    val d=row("01/11/2026",transport)
    val s=report(a,b,c,d,row("02/11/2026",transport)).suggestions.single()
    assertEquals(food,s.suggested)
    assertEquals(transport,s.recorded)
    assertEquals(3,s.observations)
    assertEquals(2,s.months)
    assertEquals(transport,d.entry.category)
    assertTrue(report(a,b,d).suggestions.isEmpty())
    assertTrue(report(a,b,c,d,row("04/10/2026",transport)).suggestions.isEmpty())
    assertTrue(report(a,b,c,d,row("04/10/2026",salary)).suggestions.isEmpty())
  }
  @Test fun excludesFutureSameMonthAndOldHistoryAndIncomeSuggestions() {
    val a=row("01/10/2026",food)
    val b=row("02/10/2026",food)
    val c=row("01/11/2026",transport)
    assertTrue(report(a,b,c,row("03/10/2026",food),row("01/12/2026",food),
      row("01/07/2026",food),row("02/11/2026",food)).suggestions.isEmpty())
    assertTrue(report(a,b,row("01/09/2026",food),row("01/11/2026",salary)).suggestions.isEmpty())
  }
  @Test fun habitsReconcileExactCentsAndWeekendDates() {
    val h=report(row("01/11/2026",food,amount="10,25"),
      row("02/11/2026",food,amount="20,50"),row("07/11/2026",transport,amount="5"),
      row("01/11/2026",salary,amount="500"),row("01/12/2026",food)).habits
    assertEquals(3575L,h.sumOf { it.cents })
    assertEquals(3,h.sumOf { it.count })
    assertEquals(1025L,h.first().weekendCents)
    assertEquals(500L,h.last().weekendCents)
    assertEquals(food,h.first().category)
    assertTrue(report().habits.isEmpty())
  }
  @Test fun boundedSuggestionsAndStableOrder() {
    val rows=mutableListOf<SyntheticCustomEntryLedger.Row>()
    repeat(12) { i ->
      val name="Compra "+i.toString().padStart(2,'0')
      rows+=row("01/09/2026",food,name)
      rows+=row("01/10/2026",food,name)
      rows+=row("02/10/2026",food,name)
      rows+=row("01/11/2026",transport,name)
    }
    val a=report(*rows.toTypedArray())
    val b=report(*rows.reversed().toTypedArray())
    assertEquals(12,a.suggestionCount)
    assertEquals(10,a.suggestions.size)
    assertEquals(a,b)
    assertEquals("Compra 00",a.suggestions.first().description)
  }
}
