package com.negresco.finance.security

import android.view.View
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.EditText
import android.widget.Button
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.YearMonth
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinancialDashboardPanelTest {
  @Test fun barsUseCommonScaleAndHandleZeroWithoutOverflow() {
    assertEquals(0,SyntheticFinancialDashboardPanel.scale(0,0))
    assertEquals(0,SyntheticFinancialDashboardPanel.scale(0,500))
    assertEquals(2500,SyntheticFinancialDashboardPanel.scale(125,500))
    assertEquals(10000,SyntheticFinancialDashboardPanel.scale(100_000_000_000L,100_000_000_000L))
    assertEquals(9999,SyntheticFinancialDashboardPanel.scale(99_999_999_999L,100_000_000_000L))
    assertTrue(runCatching { SyntheticFinancialDashboardPanel.scale(1,0) }.isFailure)
    assertTrue(runCatching { SyntheticFinancialDashboardPanel.scale(-1,10) }.isFailure)
  }

  @Test fun nativePanelShowsExactLabelsAndClearsAllViews() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      val panel=SyntheticFinancialDashboardPanel(instrumentation.targetContext)
      val selected=YearMonth.of(2026,11)
      val base=SyntheticDebugFinancialLedger.Overview(listOf(
        SyntheticDebugFinancialLedger.Entry(1,100000,SyntheticDebugFinancialLedger.Category.SALARY),
        SyntheticDebugFinancialLedger.Entry(2,12500,SyntheticDebugFinancialLedger.Category.FOOD),
        SyntheticDebugFinancialLedger.Entry(3,7500,SyntheticDebugFinancialLedger.Category.TRANSPORT)),100000,20000)
      fun row(n:Int,cents:Long,category:SyntheticEntryDraft.Category)=SyntheticCustomEntryLedger.Row(
        "00000000-0000-0000-0000-%012d".format(java.util.Locale.ROOT,n),
        SyntheticEntryDraft.Entry(cents,category,"Teste fictício",selected.atDay(1)))
      val rows=listOf(row(1,10000,SyntheticEntryDraft.Category.SALARY),
        row(2,2500,SyntheticEntryDraft.Category.FOOD),row(3,7500,SyntheticEntryDraft.Category.TRANSPORT))
      val report=SyntheticFinancialDashboard.build(base,SyntheticCustomEntryLedger.Snapshot(rows,10000,10000),selected)
      assertEquals(View.GONE,panel.view.visibility)
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,true))
      assertEquals(View.VISIBLE,panel.view.visibility)
      val children=(0 until panel.view.childCount).map { panel.view.getChildAt(it) }
      val labels=children.filterIsInstance<TextView>().map { it.text.toString() }
      assertTrue(labels.any { it.contains("Operação pendente") })
      assertTrue(labels.any { it.contains("Saldo geral: R$ 800,00") })
      val bars=children.filterIsInstance<ProgressBar>()
      assertEquals(14,bars.size)
      assertEquals(listOf(10000,10000,2500,7500),bars.takeLast(4).map { it.progress })
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,false))
      assertEquals(children.size-1,panel.view.childCount)
      val insights=SyntheticFinancialInsights.build(
        SyntheticCustomEntryLedger.Snapshot(rows,10000,10000),selected)
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,true,insights))
      assertFalse((0 until panel.view.childCount).map { panel.view.getChildAt(it) }.filterIsInstance<TextView>().any { it.text.toString().contains("NEGRESCO FINANCIAL ADVISOR") })
      assertFalse((0 until panel.view.childCount).any { panel.view.getChildAt(it) is EditText })
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,false,insights))
      val goalChildren=(0 until panel.view.childCount).map { panel.view.getChildAt(it) }
      assertTrue(goalChildren.filterIsInstance<TextView>().any { it.text.toString().contains("NEGRESCO FINANCIAL ADVISOR") })
      val fields=goalChildren.filterIsInstance<EditText>()
      assertEquals(3,fields.size)
      fields[0].setText("100")
      fields[1].setText("25")
      fields[2].setText("3")
      val button=goalChildren.filterIsInstance<Button>().single()
      assertTrue(button.performClick())
      val result=goalChildren[goalChildren.indexOf(button)+1] as TextView
      assertTrue(result.text.toString().contains("contribuição mensal necessária: R$ 25,00"))
      panel.clear()
      assertTrue(fields.all { it.text.isEmpty() && !it.isEnabled })
      assertTrue(result.text.isEmpty())
      assertFalse(button.isEnabled)
      button.performClick()
      assertTrue(result.text.isEmpty())
      assertEquals(View.GONE,panel.view.visibility)
      assertEquals(0,panel.view.childCount)
      val projection=SyntheticFinancialInsights.Projection(selected,
        (3L downTo 1L).map { selected.minusMonths(it) },
        SyntheticFinancialDashboard.Totals(100000,70000),20000,40000)
      val withHistory=insights.copy(projection=projection)
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,true,withHistory))
      assertFalse((0 until panel.view.childCount).any { panel.view.getChildAt(it) is EditText })
      panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,false,withHistory))
      val scenarioChildren=(0 until panel.view.childCount).map { panel.view.getChildAt(it) }
      val scenarioFields=scenarioChildren.filterIsInstance<EditText>().takeLast(4)
      assertEquals(7,scenarioChildren.filterIsInstance<EditText>().size)
      listOf("20","10","150","3").forEachIndexed { i,value -> scenarioFields[i].setText(value) }
      val scenarioButton=scenarioChildren.filterIsInstance<Button>().single { it.text=="Simular cenário" }
      assertTrue(scenarioButton.performClick())
      val scenarioResult=scenarioChildren[scenarioChildren.indexOf(scenarioButton)+1] as TextView
      assertTrue(scenarioResult.text.toString().contains("Resultado acumulado: - R$ 60,00"))
      panel.clear()
      assertTrue(scenarioFields.all { it.text.isEmpty() && !it.isEnabled })
      assertTrue(scenarioResult.text.isEmpty())
      assertFalse(scenarioButton.isEnabled)
      scenarioButton.performClick()
      assertTrue(scenarioResult.text.isEmpty())
      assertTrue(scenarioChildren.filterIsInstance<TextView>().all { it.text.isEmpty() })
      assertTrue(scenarioChildren.filterIsInstance<ProgressBar>().all { it.progress==0 })
      assertEquals(0,panel.view.childCount)
      assertThrows(IllegalStateException::class.java) {
        panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,false,
          withHistory.copy(current=withHistory.current.copy(count=999))))
      }
      assertEquals(View.GONE,panel.view.visibility)
      assertEquals(0,panel.view.childCount)
      assertThrows(IllegalStateException::class.java) {
        panel.render(SyntheticDebugPersistentLedger.DashboardSnapshot(report,false,
          withHistory.copy(projection=projection.copy(target=selected.plusMonths(1)))))
      }
      assertEquals(0,panel.view.childCount)
    }
  }
}
