package com.negresco.finance.security

import android.text.InputFilter
import android.view.ContextThemeWrapper
import android.widget.EditText
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFormInputDisplayQaTest {
  private fun field(block:(EditText)->Unit) {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    var outcome:Result<Unit>?=null
    instrumentation.runOnMainSync {
      outcome=runCatching {
        val context=ContextThemeWrapper(instrumentation.targetContext,android.R.style.Theme_Material_Light)
        block(EditText(context).apply {
          filters=arrayOf(InputFilter.LengthFilter(10))
          isSaveEnabled=false
        })
      }
    }
    requireNotNull(outcome).getOrThrow()
  }

  @Test fun completeCompactDateFormatsWithoutChangingDigits()=field { input ->
    input.installSyntheticDateDisplay()
    "30112026".forEach { input.append(it.toString()) }
    assertEquals("30/11/2026",input.text.toString())
    assertEquals(10,input.selectionEnd)
    input.text.delete(9,10)
    assertEquals("30/11/202",input.text.toString())
    input.append("6")
    assertEquals("30/11/2026",input.text.toString())
    input.setText("01112026")
    assertEquals("01/11/2026",input.text.toString())
    input.setText("30/11/2026")
    assertEquals("30/11/2026",input.text.toString())
    input.text.clear()
    assertEquals("",input.text.toString())
  }

  @Test fun malformedDateIsNotSilentlyCorrected()=field { input ->
    input.installSyntheticDateDisplay()
    input.setText("30-11-2026")
    assertEquals("30-11-2026",input.text.toString())
    input.setText("31112026")
    assertEquals("31/11/2026",input.text.toString())
    assertThrows(SyntheticEntryDraft.FormError::class.java) {
      SyntheticEntryDraft.parseForm("500",SyntheticEntryDraft.Category.SALARY,"QA",input.text.toString())
    }
  }

  @Test fun amountFocusLossUsesExactCentsAndPreservesInvalidInput()=field { input ->
    input.installSyntheticAmountDisplay()
    for((raw,expected) in listOf("500" to "500,00","125.5" to "125,50",
      "0,01" to "0,01","1000000" to "1000000,00","1.000" to "1.000",
      "500,001" to "500,001","-1" to "-1","" to "")) {
      input.setText(raw)
      input.onFocusChangeListener.onFocusChange(input,false)
      assertEquals(expected,input.text.toString())
    }
  }
}
