package com.negresco.finance.security

import java.time.YearMonth
import java.util.UUID
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticProjectionQaTest {
  private val salary=SyntheticEntryDraft.Category.SALARY
  private val food=SyntheticEntryDraft.Category.FOOD
  private val target=YearMonth.of(2026,11)
  private fun row(amount:String,date:String,category:SyntheticEntryDraft.Category)=
    SyntheticCustomEntryLedger.Row(UUID.randomUUID().toString(),
      SyntheticEntryDraft.parse(amount,category,"Ficticio",date))
  private fun month(m:YearMonth,income:String,expense:String)=listOf(
    row(income,"01/"+m.monthValue.toString().padStart(2,'0')+"/"+m.year,salary),
    row(expense,"02/"+m.monthValue.toString().padStart(2,'0')+"/"+m.year,food))
  private fun report(rows:List<SyntheticCustomEntryLedger.Row>,selected:YearMonth=target)=
    SyntheticFinancialInsights.build(SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==salary }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=salary }.sumOf { it.entry.cents }),selected)
  private fun history()=month(target.minusMonths(3),"100","300")+
    month(target.minusMonths(2),"200","50")+month(target.minusMonths(1),"300","125,01")
  @Test fun independentMediansExactCentsAndHistoricalRange() {
    val p=requireNotNull(report(history()).projection)
    assertEquals(listOf(target.minusMonths(3),target.minusMonths(2),target.minusMonths(1)),p.baseline)
    assertEquals(target,p.target)
    assertEquals(20000L,p.estimated.income)
    assertEquals(12501L,p.estimated.expense)
    assertEquals(7499L,p.estimated.balance)
    assertEquals(-20000L,p.lowestHistoricalNet)
    assertEquals(17499L,p.highestHistoricalNet)
  }
  @Test fun excludesSelectedFutureAndOlderMonths() {
    val base=history()
    val added=month(target,"999","999")+month(target.plusMonths(1),"999","1")+
      month(target.minusMonths(4),"1","999")
    val r=report(base+added)
    assertEquals(report(base).projection,r.projection)
    assertEquals(2,r.current.count)
    assertEquals(0L,r.current.totals.balance)
    assertEquals(r.projection,report((base+added).reversed()).projection)
  }
  @Test fun missingOrOneSidedMonthsSuppressScenario() {
    val base=history()
    assertNull(report(emptyList()).projection)
    assertNull(report(base.drop(2)).projection)
    assertNull(report(base.drop(1)).projection)
    assertNull(report(base.drop(2)+month(target.minusMonths(4),"100","100")).projection)
    assertTrue(SyntheticFinancialInsights.summary(report(base.drop(1))).contains("Histórico insuficiente"))
  }
  @Test fun yearBoundaryAndNegativeResult() {
    val january=YearMonth.of(2027,1)
    val rows=(1L..3L).flatMap { month(january.minusMonths(it),"10","20,01") }
    val p=requireNotNull(report(rows,january).projection)
    assertEquals(YearMonth.of(2026,10),p.baseline.first())
    assertEquals(-1001L,p.estimated.balance)
    assertEquals(-1001L,p.lowestHistoricalNet)
    assertEquals(-1001L,p.highestHistoricalNet)
  }
}
