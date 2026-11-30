package com.negresco.finance.security

import android.content.Context
import android.text.InputFilter
import android.text.InputType
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import java.util.UUID

internal class SyntheticCustomEntryChangeForm(private val context:Context, submit:(Boolean)->Unit) {
  private fun field(label:String,max:Int,numeric:Boolean=false)=EditText(context).apply {
    hint=label; filters=arrayOf(InputFilter.LengthFilter(max))
    if(numeric) inputType=InputType.TYPE_CLASS_NUMBER
    setSingleLine(true); isSaveEnabled=false
  }
  private var selected:SyntheticCustomEntryLedger.Row?=null
  private val target=TextView(context).apply { text="Selecione um lançamento no histórico."; isSaveEnabled=false }
  private val amount=field("Novo valor fictício (19,99)",10).apply { installSyntheticAmountDisplay() }
  private val category=Spinner(context).apply {
    adapter=ArrayAdapter(context,android.R.layout.simple_spinner_dropdown_item,
      listOf("Receita","Alimentação","Transporte"))
    isSaveEnabled=false
  }
  private val description=field("Nova descrição fictícia",120)
  private val date=field("Nova data (dd/mm/aaaa)",10).apply { installSyntheticDateDisplay() }
  private val confirmDelete=CheckBox(context).apply {
    text="Confirmo a exclusão lógica do registro fictício indicado"
    isSaveEnabled=false
  }
  private val edit=Button(context).apply {
    text="Editar com biometria"; setOnClickListener { submit(false) }
  }
  private val delete=Button(context).apply {
    text="Excluir com biometria"; setOnClickListener { submit(true) }
  }
  private var pending:SyntheticCustomEntryChanges.Change?=null
  private var dispatched=false
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    addView(TextView(context).apply {
      text="Gerenciar lançamento fictício — selecione um resultado da pesquisa. A exclusão preserva o registro original."
    })
    addView(target); addView(amount); addView(category)
    addView(description); addView(date); addView(edit); addView(confirmDelete); addView(delete)
  }
  fun prepare(remove:Boolean):SyntheticCustomEntryChanges.Change {
    pending?.let { check((it.replacement==null)==remove); return it }
    val row=requireNotNull(selected)
    val id=row.operationId
    require(id.length==36 && UUID.fromString(id).toString()==id)
    val rev=row.revision
    require(rev in 0..3999)
    val replacement=if(remove) {
      require(confirmDelete.isChecked)
      null
    } else SyntheticEntryDraft.parseForm(amount.text.toString(),
      SyntheticEntryDraft.Category.entries[category.selectedItemPosition],
      description.text.toString(),date.text.toString())
    if(replacement!=null) SyntheticEntryDraft.requireChanged(row.entry,replacement)
    return SyntheticCustomEntryChanges.Change(UUID.randomUUID().toString(),id,rev,replacement)
      .also { pending=it; dispatched=false }
  }
  fun markDispatched(change:SyntheticCustomEntryChanges.Change) {
    check(pending===change); dispatched=true
  }
  fun cancelBeforeDispatch():Boolean {
    if(pending==null || dispatched) return false
    pending=null
    clearSelection()
    return true
  }
  fun uncertainRequest():SyntheticCustomOperationRecovery.Request? =
    pending?.let { SyntheticCustomOperationRecovery.correction(it) }
  fun resolve(inspection:SyntheticCustomOperationRecovery.Inspection) {
    val change=pending ?: return
    if(inspection.request!=SyntheticCustomOperationRecovery.correction(change)) return
    if(inspection.resolution!=SyntheticCustomOperationRecovery.Resolution.PENDING) confirmed(change)
  }
  fun reconcile(receipt:SyntheticCustomOperationRecovery.Record?) {
    val change=pending ?: return
    if(receipt?.phase==SyntheticCustomOperationRecovery.Phase.COMMITTED &&
      receipt.request==SyntheticCustomOperationRecovery.correction(change)) confirmed(change)
  }
  fun confirmed(change:SyntheticCustomEntryChanges.Change) {
    check(pending===change); pending=null; dispatched=false
    clearSelection()
  }
  fun select(row:SyntheticCustomEntryLedger.Row):Boolean {
    if(pending!=null) return false
    require(row.revision in 0..3999)
    val e=SyntheticCustomEntryLedger.validated(row.entry)
    selected=row
    target.text="Selecionado: "+e.description+" · revisão "+row.revision
    amount.setText("${e.cents/100},${(e.cents%100).toString().padStart(2,'0')}")
    category.setSelection(e.category.ordinal)
    description.setText(e.description)
    date.setText("%02d/%02d/%04d".format(java.util.Locale.ROOT,e.date.dayOfMonth,e.date.monthValue,e.date.year))
    confirmDelete.isChecked=false
    return true
  }
  fun clearSelection() {
    selected=null
    target.text=if(pending==null) "Selecione um lançamento no histórico."
      else "Operação anterior não confirmada. Confira ou repita a mesma operação."
    amount.text.clear(); description.text.clear(); date.text.clear()
    category.setSelection(0); confirmDelete.isChecked=false
  }
  fun refresh(enabled:Boolean) {
    val editable=enabled && pending==null && selected!=null
    listOf(amount,category,description,date,confirmDelete).forEach { it.isEnabled=editable }
    edit.isEnabled=enabled && (editable || pending?.replacement!=null)
    delete.isEnabled=enabled && (editable || (pending!=null && pending?.replacement==null))
    edit.text=if(pending?.replacement!=null) "Conferir ou repetir edição" else "Editar com biometria"
    delete.text=if(pending!=null && pending?.replacement==null) "Conferir ou repetir exclusão" else "Excluir com biometria"
  }
}
