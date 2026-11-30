package com.negresco.finance.security

import android.content.Context
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Display-only, native synthetic history. No stored authorization or database handle. */
internal class SyntheticHistoryResultsPanel(private val context:Context,
  private val onSelected:(SyntheticCustomEntryLedger.Row)->Unit) {
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    visibility=View.GONE
    isSaveEnabled=false
    setSaveFromParentEnabled(false)
  }
  private var generation=0L
  fun clear() {
    generation++
    for(i in 0 until view.childCount) {
      val child=view.getChildAt(i)
      child.setOnClickListener(null)
      child.isEnabled=false
      if(child is TextView) child.text=""
    }
    view.removeAllViews()
    view.visibility=View.GONE
  }
  fun render(snapshot:SyntheticDebugPersistentLedger.SearchSnapshot) {
    clear()
    val ticket=generation
    val result=snapshot.result
    require(result.rows.size<=20)
    view.addView(TextView(context).apply {
      text="Encontrados: "+result.total+" · Página "+result.page+"/"+result.pages+
        "\nReceitas filtradas: "+SyntheticDebugFinancialLedger.formatCents(result.income)+
        "\nDespesas filtradas: "+SyntheticDebugFinancialLedger.formatCents(result.expense)+
        if(snapshot.pending) "\nOperação pendente: recupere antes de alterar." else ""
      isSaveEnabled=false
    })
    if(result.rows.isEmpty()) view.addView(TextView(context).apply {
      text="Nenhum lançamento encontrado."
      isSaveEnabled=false
    })
    for(row in result.rows) {
      val e=row.entry
      val category=when(e.category) {
        SyntheticEntryDraft.Category.SALARY -> "Receita"
        SyntheticEntryDraft.Category.FOOD -> "Alimentação"
        SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
      }
      view.addView(Button(context).apply {
        text=e.description+"\n"+e.date+" · "+category+" · "+
          SyntheticDebugFinancialLedger.formatCents(e.cents)
        isAllCaps=false
        isSaveEnabled=false
        isEnabled=!snapshot.pending
        setOnClickListener {
          if(ticket==generation && !snapshot.pending && view.visibility==View.VISIBLE)
            onSelected(row)
        }
      })
    }
    view.visibility=View.VISIBLE
  }
}
