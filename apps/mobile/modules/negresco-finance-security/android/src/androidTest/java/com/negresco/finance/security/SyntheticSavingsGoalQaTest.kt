package com.negresco.finance.security

import java.time.YearMonth
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticSavingsGoalQaTest {
  private fun reference(low:Long)=SyntheticFinancialInsights.Projection(
    YearMonth.of(2027,1),(3L downTo 1L).map { YearMonth.of(2027,1).minusMonths(it) },
    SyntheticFinancialDashboard.Totals(100000,50000),low,maxOf(low,50000))
  @Test fun exactProgressAndRoundedUpContribution() {
    val p=SyntheticSavingsGoal.plan(10001,2000,3,reference(3000))
    assertEquals(8001L,p.remainingCents)
    assertEquals(2667L,p.monthlyRequiredCents)
    assertEquals(1999L,p.progressBasisPoints)
    assertEquals(3L,p.monthsAtReference)
    assertEquals(SyntheticSavingsGoal.Status.WITHIN_REFERENCE,p.status)
    assertEquals(334L,SyntheticSavingsGoal.plan(1000,0,3,null).monthlyRequiredCents)
  }
  @Test fun insufficientAndNonPositiveHistoryDoNotInventTime() {
    val p=SyntheticSavingsGoal.plan(10000,0,10,null)
    assertEquals(SyntheticSavingsGoal.Status.UNKNOWN,p.status)
    assertNull(p.monthsAtReference)
    for(low in listOf(0L,-100L)) {
      val q=SyntheticSavingsGoal.plan(10000,0,10,reference(low))
      assertEquals(SyntheticSavingsGoal.Status.NON_POSITIVE_REFERENCE,q.status)
      assertNull(q.monthsAtReference)
    }
  }
  @Test fun aboveReferenceAndExactBoundary() {
    val p=SyntheticSavingsGoal.plan(10000,0,3,reference(2000))
    assertEquals(3334L,p.monthlyRequiredCents)
    assertEquals(5L,p.monthsAtReference)
    assertEquals(SyntheticSavingsGoal.Status.ABOVE_REFERENCE,p.status)
    assertEquals(SyntheticSavingsGoal.Status.WITHIN_REFERENCE,
      SyntheticSavingsGoal.plan(10000,0,5,reference(2000)).status)
  }
  @Test fun completedGoalNeedsNoFurtherContributions() {
    val p=SyntheticSavingsGoal.plan(10000,10000,12,null)
    assertEquals(SyntheticSavingsGoal.Status.COMPLETE,p.status)
    assertEquals(0L,p.remainingCents)
    assertEquals(0L,p.monthlyRequiredCents)
    assertEquals(0L,p.monthsAtReference)
    assertEquals(10000L,p.progressBasisPoints)
  }
  @Test fun strictParsingAndInputBounds() {
    assertEquals(0L,SyntheticSavingsGoal.parseCents("0"))
    assertEquals(12345L,SyntheticSavingsGoal.parseCents("123,45"))
    assertEquals(12550L,SyntheticSavingsGoal.parseCents("125.5"))
    assertEquals(100000000L,SyntheticSavingsGoal.parseCents("1000000,00"))
    for(raw in listOf("","-1","1.000","0,001","01","1e3","1000000,01"," 1","1,"))
      assertThrows(IllegalArgumentException::class.java) { SyntheticSavingsGoal.parseCents(raw) }
    for(months in listOf(0,121)) assertThrows(IllegalArgumentException::class.java) {
      SyntheticSavingsGoal.plan(100,0,months,null)
    }
    assertThrows(IllegalArgumentException::class.java) { SyntheticSavingsGoal.plan(0,0,1,null) }
    assertThrows(IllegalArgumentException::class.java) { SyntheticSavingsGoal.plan(100,101,1,null) }
    assertThrows(IllegalArgumentException::class.java) { SyntheticSavingsGoal.plan(100,-1,1,null) }
  }
}
