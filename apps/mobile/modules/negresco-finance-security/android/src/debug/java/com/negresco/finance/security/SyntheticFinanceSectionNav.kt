package com.negresco.finance.security

import android.content.Context
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Native Debug navigation only: switching sections never unlocks or reads the ledger. */
internal class SyntheticFinanceSectionNav(private val context:Context,
  private val onChange:(Section)->Unit) {
  enum class Section(val title:String) {
    DASHBOARD("Dashboard"), ENTRIES("Lançamentos"), HISTORY("Histórico"),
    REPORTS("Relatórios"), RECOVERY("Recuperação"), STORAGE("Banco")
  }
  private val buttons=linkedMapOf<Section,Button>()
  private val sections=linkedMapOf<Section,LinearLayout>()
  private val title=TextView(context).apply {
    textSize=20f
    isSaveEnabled=false
  }
  var selected:Section=Section.STORAGE
    private set
  private var enabled=true
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    isSaveEnabled=false
    setSaveFromParentEnabled(false)
    addView(TextView(context).apply {
      text="NEGRESCO FINANCE · CENTRAL DEBUG"
      textSize=18f
      isSaveEnabled=false
    })
    Section.entries.chunked(2).forEach { pair ->
      addView(LinearLayout(context).apply {
        orientation=LinearLayout.HORIZONTAL
        pair.forEach { section ->
          val button=Button(context).apply {
            text=section.title
            isAllCaps=false
            isSaveEnabled=false
            setOnClickListener { select(section) }
            layoutParams=LinearLayout.LayoutParams(0,LinearLayout.LayoutParams.WRAP_CONTENT,1f)
          }
          buttons[section]=button
          addView(button)
        }
      })
    }
    addView(title)
    Section.entries.forEach { section ->
      val body=LinearLayout(context).apply {
        orientation=LinearLayout.VERTICAL
        isSaveEnabled=false
        setSaveFromParentEnabled(false)
      }
      sections[section]=body
      addView(body)
    }
  }
  init { update() }
  fun body(section:Section):LinearLayout=sections.getValue(section)
  fun select(section:Section):Boolean {
    if(!enabled || section==selected) return false
    onChange(section)
    selected=section
    update()
    return true
  }
  fun refresh(allowNavigation:Boolean) {
    enabled=allowNavigation
    update()
  }
  private fun update() {
    title.text=selected.title
    for(section in Section.entries) {
      val active=section==selected
      sections.getValue(section).visibility=if(active) View.VISIBLE else View.GONE
      buttons.getValue(section).apply {
        isSelected=active
        isEnabled=enabled && !active
        contentDescription=section.title+if(active) ", seção atual" else ""
      }
    }
  }
}
