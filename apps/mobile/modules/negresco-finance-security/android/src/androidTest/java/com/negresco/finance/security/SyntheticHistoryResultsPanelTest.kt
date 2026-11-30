package com.negresco.finance.security

import android.view.View
import android.widget.Button
import android.widget.EditText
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
  // A real change is required before allocating an operation identity.
  private fun editAmount(form:SyntheticCustomEntryChangeForm) {
    val amount=form.view.getChildAt(2) as EditText
    assertEquals("Novo valor fictício (19,99)",amount.hint.toString())
    amount.setText("20,00")
  }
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
      editAmount(form)
      val pending=form.prepare(false)
      assertEquals(row.operationId,pending.targetId)
      assertEquals(row.revision,pending.expectedRevision)
      assertEquals(row.entry.copy(cents=2000),pending.replacement)
      form.clearSelection()
      assertFalse(form.select(row.copy(revision=3)))
      assertSame(pending,form.prepare(false))
      form.confirmed(pending)
      assertTrue(runCatching { form.prepare(false) }.isFailure)
      assertTrue(form.select(row.copy(revision=3)))
    }
  }

  @Test fun cancelledUndispatchedDraftCanBeChangedButDispatchedDraftRetainsIdentity() {
    val attempt=SyntheticCustomEntryAttempt()
    val first=attempt.prepare(row.entry)
    assertTrue(attempt.cancelBeforeDispatch())
    val second=attempt.prepare(row.entry.copy(cents=2000))
    assertNotEquals(first.id,second.id)
    attempt.markDispatched(second)
    assertFalse(attempt.cancelBeforeDispatch())
    assertSame(second,attempt.prepare(second.entry))
    attempt.confirmed(second)
    assertNull(attempt.pending)
  }

  @Test fun formCancellationAndRecoveryRequireExactReceipt() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      val form=SyntheticCustomEntryChangeForm(instrumentation.targetContext) {}
      assertTrue(form.select(row))
      editAmount(form)
      val first=form.prepare(false)
      assertTrue(form.cancelBeforeDispatch())
      assertTrue(form.select(row))
      editAmount(form)
      val second=form.prepare(false)
      assertNotEquals(first.operationId,second.operationId)
      form.markDispatched(second)
      assertFalse(form.cancelBeforeDispatch())
      val receipt=SyntheticCustomOperationRecovery.Record(
        SyntheticCustomOperationRecovery.correction(second),SyntheticCustomOperationRecovery.Phase.COMMITTED)
      form.reconcile(receipt.copy(phase=SyntheticCustomOperationRecovery.Phase.PENDING))
      assertSame(second,form.prepare(false))
      form.reconcile(receipt.copy(request=receipt.request.copy(revision=3)))
      assertSame(second,form.prepare(false))
      form.reconcile(receipt)
      assertTrue(form.select(row.copy(revision=3)))
    }
  }

  @Test fun exactAbsenceInspectionReleasesRejectedMutationWithoutChangingOtherAttempt() {
    InstrumentationRegistry.getInstrumentation().runOnMainSync {
      val form=SyntheticCustomEntryChangeForm(InstrumentationRegistry.getInstrumentation().targetContext) {}
      assertTrue(form.select(row))
      editAmount(form)
      val pending=form.prepare(false)
      form.markDispatched(pending)
      val request=requireNotNull(form.uncertainRequest())
      form.resolve(SyntheticCustomOperationRecovery.Inspection(request.copy(revision=3),SyntheticCustomOperationRecovery.Resolution.ABSENT))
      assertSame(pending,form.prepare(false))
      form.resolve(SyntheticCustomOperationRecovery.Inspection(request,SyntheticCustomOperationRecovery.Resolution.PENDING))
      assertSame(pending,form.prepare(false))
      form.resolve(SyntheticCustomOperationRecovery.Inspection(request,SyntheticCustomOperationRecovery.Resolution.ABSENT))
      assertNull(form.uncertainRequest())
      assertTrue(form.select(row.copy(revision=3)))
    }
  }
}
