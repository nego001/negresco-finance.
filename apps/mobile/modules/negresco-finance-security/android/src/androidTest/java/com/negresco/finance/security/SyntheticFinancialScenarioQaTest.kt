package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialScenarioQaTest {
  private val base=SyntheticFinancialDashboard.Totals(100000,70000)
  @Test fun incomeShockAndPurchaseAreAppliedExactlyOnce() {
    val r=SyntheticFinancialScenario.simulate(base,20,10,15000,3)
    assertEquals(80000L,r.monthlyIncome)
    assertEquals(77000L,r.monthlyExpense)
    assertEquals(3000L,r.monthlyNet)
    assertEquals(-12000L,r.firstMonthNet)
    assertEquals(-6000L,r.cumulativeNet)
    assertEquals(90000L,r.baselineCumulativeNet)
    assertEquals(-96000L,r.difference)
  }
  @Test fun noChangesPreserveReferenceAndSavingsImproveNet() {
    val r=SyntheticFinancialScenario.simulate(base,0,0,0,12)
    assertEquals(r.baselineCumulativeNet,r.cumulativeNet)
    assertEquals(0L,r.difference)
    val s=SyntheticFinancialScenario.simulate(base,0,-20,0,2)
    assertEquals(56000L,s.monthlyExpense)
    assertEquals(88000L,s.cumulativeNet)
    assertEquals(28000L,s.difference)
  }
  @Test fun totalIncomeLossAndZeroExpensesAreSupported() {
    val r=SyntheticFinancialScenario.simulate(base,100,100,0,2)
    assertEquals(0L,r.monthlyIncome)
    assertEquals(140000L,r.monthlyExpense)
    assertEquals(-280000L,r.cumulativeNet)
    assertTrue(SyntheticFinancialScenario.summary(r).contains("resultado negativo"))
    val s=SyntheticFinancialScenario.simulate(base,100,-100,0,1)
    assertEquals(0L,s.cumulativeNet)
  }
  @Test fun halfUpRoundingAndMaximumValuesStayExact() {
    val tiny=SyntheticFinancialScenario.simulate(SyntheticFinancialDashboard.Totals(1,1),50,50,0,1)
    assertEquals(1L,tiny.monthlyIncome)
    assertEquals(2L,tiny.monthlyExpense)
    val max=SyntheticFinancialScenario.simulate(
      SyntheticFinancialDashboard.Totals(100000000000L,100000000000L),100,100,100000000L,120)
    assertEquals(-24000100000000L,max.cumulativeNet)
  }
  @Test fun invalidInputsRejectedWithoutCoercion() {
    for(v in listOf(-1,101)) assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialScenario.simulate(base,v,0,0,1)
    }
    for(v in listOf(-101,101)) assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialScenario.simulate(base,0,v,0,1)
    }
    for(v in listOf(-1L,100000001L)) assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialScenario.simulate(base,0,0,v,1)
    }
    for(v in listOf(0,121)) assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialScenario.simulate(base,0,0,0,v)
    }
    assertThrows(IllegalArgumentException::class.java) {
      SyntheticFinancialScenario.simulate(SyntheticFinancialDashboard.Totals(-1,0),0,0,0,1)
    }
  }
}
