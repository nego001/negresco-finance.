package com.negresco.finance.security

import java.time.LocalDate
import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticExpenseForecastQaTest {
  private val food=SyntheticEntryDraft.Category.FOOD
  private val transport=SyntheticEntryDraft.Category.TRANSPORT
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val target=YearMonth.of(2027,2)
  private fun row(date:LocalDate,amount:Long=10000,description:String="Passe",
    category:SyntheticEntryDraft.Category=transport)=SyntheticCustomEntryLedger.Row(
    UUID.randomUUID().toString(),SyntheticEntryDraft.Entry(amount,category,description,date))
  private fun report(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents }),target).expenseForecast
  private fun history(name:String="Passe")=listOf(
    row(target.minusMonths(3).atDay(9),10000,name),
    row(target.minusMonths(2).atDay(10),10500,name),
    row(target.minusMonths(1).atDay(12),11000,name))
  @Test fun stablePatternUsesExactMedianAndHistoricalDates() {
    val r=report(history())
    val p=r.possible.single()
    assertEquals(1,r.possibleCount)
    assertEquals(10500L,p.estimatedCents)
    assertEquals(10500L,r.totalEstimatedCents)
    assertEquals(10000L,p.minimumCents)
    assertEquals(11000L,p.maximumCents)
    assertEquals(target.atDay(10),p.estimatedDate)
    assertEquals(target,r.target)
    assertEquals(r,report(history().reversed()))
  }
  @Test fun missingDuplicateMixedOrUnstableHistorySuppressesEstimate() {
    val h=history()
    assertTrue(report(h.drop(1)).possible.isEmpty())
    assertTrue(report(h+row(target.minusMonths(1).atDay(15))).possible.isEmpty())
    assertTrue(report(h.dropLast(1)+row(target.minusMonths(1).atDay(12),11001)).possible.isEmpty())
    assertTrue(report(h.dropLast(1)+row(target.minusMonths(1).atDay(12),11000,category=food)).possible.isEmpty())
    assertTrue(report(h.dropLast(1)+row(target.minusMonths(1).atDay(12),11000,category=salary)).possible.isEmpty())
  }
  @Test fun currentMatchingDescriptionSuppressesWithoutClaimingPayment() {
    val h=history()
    val r=report(h+row(target.atDay(1),1,"PASSE",food))
    assertEquals(0,r.possibleCount)
    assertEquals(1,r.matchingDescriptionCount)
    assertEquals(0L,r.totalEstimatedCents)
    assertEquals(report(h),report(h+row(target.plusMonths(1).atDay(1))+row(target.minusMonths(4).atDay(1))))
  }
  @Test fun monthEndClampsAndIrregularDatesRemainUndefined() {
    val end=(1L..3L).map { row(target.minusMonths(it).atEndOfMonth()) }
    assertEquals(LocalDate.of(2027,2,28),report(end).possible.single().estimatedDate)
    val irregular=listOf(row(target.minusMonths(3).atDay(1)),
      row(target.minusMonths(2).atDay(15)),row(target.minusMonths(1).atDay(28)))
    assertNull(report(irregular).possible.single().estimatedDate)
    assertEquals(10000L,report(irregular).totalEstimatedCents)
  }
  @Test fun displayLimitDoesNotTruncateTotalAndOrderIsDeterministic() {
    val rows=(0..11).flatMap { history("Passe "+it.toString().padStart(2,'0')) }
    val r=report(rows)
    assertEquals(12,r.possibleCount)
    assertEquals(10,r.possible.size)
    assertEquals(126000L,r.totalEstimatedCents)
    assertEquals("Passe 00",r.possible.first().description)
    assertEquals(r,report(rows.reversed()))
  }
}
