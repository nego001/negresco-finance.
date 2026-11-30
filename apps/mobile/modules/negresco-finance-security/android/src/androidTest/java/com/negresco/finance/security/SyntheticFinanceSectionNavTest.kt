package com.negresco.finance.security

import android.view.View
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFinanceSectionNavTest {
  @Test fun onlySelectedSectionIsVisibleAndNavigationNeverReplaysSelection() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      val events=mutableListOf<SyntheticFinanceSectionNav.Section>()
      val nav=SyntheticFinanceSectionNav(instrumentation.targetContext) { events.add(it) }
      val sections=SyntheticFinanceSectionNav.Section.entries
      assertEquals(SyntheticFinanceSectionNav.Section.STORAGE,nav.selected)
      assertTrue(events.isEmpty())
      for(section in sections) {
        val before=events.size
        val changed=nav.selected!=section
        assertEquals(changed,nav.select(section))
        assertEquals(section,nav.selected)
        assertEquals(listOf(section),sections.filter { nav.body(it).visibility==View.VISIBLE })
        assertEquals(before+if(changed) 1 else 0,events.size)
        assertFalse(nav.select(section))
      }
    }
  }

  @Test fun navigationLockRejectsSwitchesWithoutCallbacksOrVisibilityChanges() {
    val instrumentation=InstrumentationRegistry.getInstrumentation()
    instrumentation.runOnMainSync {
      var calls=0
      val nav=SyntheticFinanceSectionNav(instrumentation.targetContext) { calls++ }
      nav.refresh(false)
      assertFalse(nav.select(SyntheticFinanceSectionNav.Section.HISTORY))
      assertEquals(0,calls)
      assertEquals(View.VISIBLE,nav.body(SyntheticFinanceSectionNav.Section.STORAGE).visibility)
      assertEquals(View.GONE,nav.body(SyntheticFinanceSectionNav.Section.HISTORY).visibility)
      nav.refresh(true)
      assertTrue(nav.select(SyntheticFinanceSectionNav.Section.HISTORY))
      assertEquals(1,calls)
      assertEquals(View.VISIBLE,nav.body(SyntheticFinanceSectionNav.Section.HISTORY).visibility)
    }
  }
}
