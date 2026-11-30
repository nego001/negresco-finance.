package com.negresco.finance.security

import android.view.View
import android.widget.Button
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticHistoryResultsPanelTest {
  private val row=SyntheticCustomEntryLedger.Row(
    "00000000-0000-0000-0000-000000000001",
    SyntheticEntryDraft.Entry(1999,SyntheticEntryDraft.Category.FOOD,"Almoço fictício",LocalDate.of(2026,11,29)),2)
  private fun snapshot(pending:Boolean)=SyntheticDebugPersistentLedger.SearchSnapshot(
    SyntheticCustomEntrySearch.Result(1,1,1,0,1999,listOf(row)),pending)

  @Test fun selectionUsesExactRowAndOldButtonCannotSelectAfterClear() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      val selected=mutableListOf<SyntheticCustomEntryLedger.Row>()
      val panel=SyntheticHistoryResultsPanel(instrumentation.targetContext) { selected.add(it) }
      panel.render(snapshot(false))
      val button=panel.view.getChildAt(1) as Button
      assertTrue(button.performClick())
      assertEquals(listOf(row),selected)
      panel.clear()
      button.performClick()
      assertEquals(1,selected.size)
      assertEquals("",button.text.toString())
      assertEquals(0,panel.view.childCount)
      assertEquals(View.GONE,panel.view.visibility)
    }
  }

  @Test fun pendingHistoryCannotSelectAndFormRetainsExactRetryIdentity() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      var calls=0
      val panel=SyntheticHistoryResultsPanel(instrumentation.targetContext) { calls++ }
      panel.render(snapshot(true))
      val button=panel.view.getChildAt(1) as Button
      assertFalse(button.isEnabled)
      button.performClick()
      assertEquals(0,calls)
      val form=SyntheticCustomEntryChangeForm(instrumentation.targetContext) {}
      assertTrue(form.select(row))
      val pending=form.prepare(false)
      assertEquals(row.operationId,pending.targetId)
      assertEquals(row.revision,pending.expectedRevision)
      assertEquals(row.entry,pending.replacement)
      form.clearSelection()
      assertFalse(form.select(row.copy(revision=3)))
      assertSame(pending,form.prepare(false))
      form.confirmed(pending)
      assertTrue(runCatching { form.prepare(false) }.isFailure)
      assertTrue(form.select(row.copy(revision=3)))
    }
  }
}
