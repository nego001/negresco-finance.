package com.negresco.finance.security

import android.content.Context
import android.text.InputFilter
import android.text.InputType
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView

internal class SyntheticCustomEntrySearchForm(private val context: Context,onSearch: () -> Unit) {
  private fun field(hintText:String,max:Int,numeric:Boolean=false)=EditText(context).apply {
    hint=hintText
    filters=arrayOf(InputFilter.LengthFilter(max))
    if(numeric) inputType=InputType.TYPE_CLASS_NUMBER
    setSingleLine(true)
    isSaveEnabled=false
  }
  private val query=field("Buscar descrição fictícia",120)
  private val category=Spinner(context).apply {
    adapter=ArrayAdapter(context,android.R.layout.simple_spinner_dropdown_item,
      listOf("Todas as categorias","Receita","Alimentação","Transporte"))
    isSaveEnabled=false
  }
  private val from=field("De (dd/mm/aaaa, opcional)",10).apply { installSyntheticDateDisplay() }
  private val to=field("Até (dd/mm/aaaa, opcional)",10).apply { installSyntheticDateDisplay() }
  private val page=field("Página (1 a 50)",2,true).apply { setText("1") }
  private val button=Button(context).apply {
    text="Pesquisar com biometria"
    setOnClickListener { onSearch() }
  }
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    addView(TextView(context).apply { text="Histórico personalizado — pesquisa fictícia" })
    addView(query); addView(category); addView(from); addView(to); addView(page); addView(button)
  }
  fun prepare(): SyntheticCustomEntrySearch.Filter {
    val result=SyntheticCustomEntrySearch.Filter(query.text.toString(),
      SyntheticEntryDraft.Category.entries.getOrNull(category.selectedItemPosition-1),
      SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(from.text.toString())),
      SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(to.text.toString())),
      page.text.toString().toInt())
    require(result.page in 1..50)
    require(result.from==null || result.to==null || !result.from.isAfter(result.to))
    require(result.text.none { Character.isISOControl(it) })
    return result
  }
  fun refresh(enabled:Boolean) {
    listOf(query,category,from,to,page,button).forEach { it.isEnabled=enabled }
  }
  fun clear() {
    query.text.clear(); category.setSelection(0); from.text.clear(); to.text.clear(); page.setText("1")
  }
}
