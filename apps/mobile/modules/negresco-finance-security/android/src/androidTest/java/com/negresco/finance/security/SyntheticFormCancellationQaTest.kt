package com.negresco.finance.security

import android.view.ContextThemeWrapper
import android.widget.EditText
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFormCancellationQaTest {
  private val original=SyntheticEntryDraft.parse("500",SyntheticEntryDraft.Category.SALARY,
    "Salario teste QA","30/11/2026")
  private val row=SyntheticCustomEntryLedger.Row("00000000-0000-4000-8000-000000000001",original)

  private fun ui(block:(SyntheticCustomEntryChangeForm)->Unit) {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    var result:Result<Unit>?=null
    instrumentation.runOnMainSync {
      result=runCatching {
        val context=ContextThemeWrapper(instrumentation.targetContext,android.R.style.Theme_Material_Light)
        block(SyntheticCustomEntryChangeForm(context) { error("unexpected dispatch") })
      }
    }
    requireNotNull(result).getOrThrow()
  }

  private fun selectEdit(form:SyntheticCustomEntryChangeForm) {
    assertTrue(form.select(row))
    val fields=(0 until form.view.childCount).map { form.view.getChildAt(it) }.filterIsInstance<EditText>()
    assertEquals(3,fields.size)
    fields[0].setText("900")
  }

  @Test fun identicalEditNeverAllocatesUncertainOperation()=ui { form ->
    assertTrue(form.select(row))
    assertThrows(SyntheticEntryDraft.FormError::class.java) { form.prepare(false) }
    assertNull(form.uncertainRequest())
    assertFalse(form.cancelBeforeDispatch())
    selectEdit(form)
    assertEquals(90000L,form.prepare(false).replacement!!.cents)
  }

  @Test fun cancellationBeforeDispatchReleasesOnlyUnsentRequest()=ui { form ->
    selectEdit(form)
    val first=form.prepare(false)
    assertNotNull(form.uncertainRequest())
    assertTrue(form.cancelBeforeDispatch())
    assertNull(form.uncertainRequest())
    assertFalse(form.cancelBeforeDispatch())
    selectEdit(form)
    val second=form.prepare(false)
    assertNotEquals(first.operationId,second.operationId)
    assertEquals(row.operationId,second.targetId)
    assertEquals(row.revision,second.expectedRevision)
  }

  @Test fun cancellationAfterDispatchKeepsExactRetryIdentity()=ui { form ->
    selectEdit(form)
    val request=form.prepare(false)
    form.markDispatched(request)
    assertFalse(form.cancelBeforeDispatch())
    assertNotNull(form.uncertainRequest())
    assertFalse(form.select(row))
    assertSame(request,form.prepare(false))
    form.confirmed(request)
    assertNull(form.uncertainRequest())
    assertTrue(form.select(row))
  }

  @Test fun creationCancellationNeverDiscardsDispatchedIdentity() {
    val attempt=SyntheticCustomEntryAttempt()
    val first=attempt.prepare(original)
    assertTrue(attempt.cancelBeforeDispatch())
    assertNull(attempt.pending)
    val second=attempt.prepare(original)
    assertNotEquals(first.id,second.id)
    attempt.markDispatched(second)
    assertFalse(attempt.cancelBeforeDispatch())
    assertSame(second,attempt.prepare(original))
    attempt.confirmed(second)
    assertNull(attempt.pending)
  }
}
