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

/** Debug-only form, no Android Bundle state or plaintext persistence. */
internal class SyntheticCustomEntryForm(context: Context,onSubmit: () -> Unit) {
  private val attempt=SyntheticCustomEntryAttempt()
  private val categories=SyntheticEntryDraft.Category.entries
  private val amount=EditText(context).apply {
    hint="Valor fictício (ex.: 19,99)"
    inputType=InputType.TYPE_CLASS_TEXT
    filters=arrayOf(InputFilter.LengthFilter(10))
    setSingleLine(true); isSaveEnabled=false
  }.apply { installSyntheticAmountDisplay() }
  private val category=Spinner(context).apply {
    adapter=ArrayAdapter(context,android.R.layout.simple_spinner_dropdown_item,
      listOf("Receita fictícia","Alimentação fictícia","Transporte fictício"))
    isSaveEnabled=false
  }
  private val description=EditText(context).apply {
    hint="Descrição fictícia (sem dados pessoais)"
    filters=arrayOf(InputFilter.LengthFilter(120))
    setSingleLine(true); isSaveEnabled=false
  }
  private val date=EditText(context).apply {
    hint="Data (dd/mm/aaaa ou 8 dígitos)"
    filters=arrayOf(InputFilter.LengthFilter(10))
    setSingleLine(true); isSaveEnabled=false
  }.apply { installSyntheticDateDisplay() }
  private val submit=Button(context).apply {
    text="Registrar lançamento fictício"
    setOnClickListener { onSubmit() }
  }
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    addView(TextView(context).apply {
      text="Cadastro personalizado DEBUG — não informe dados reais. Se o app encerrar sem confirmação, confira o histórico antes de registrar novamente."
    })
    addView(amount); addView(category); addView(description); addView(date); addView(submit)
  }
  fun prepare(): SyntheticCustomEntryAttempt.Pending {
    attempt.pending?.let { return it }
    return attempt.prepare(SyntheticEntryDraft.parseForm(amount.text.toString(),
      categories[category.selectedItemPosition],description.text.toString(),date.text.toString()))
  }
  fun markDispatched(pending:SyntheticCustomEntryAttempt.Pending) = attempt.markDispatched(pending)
  fun cancelBeforeDispatch():Boolean = attempt.cancelBeforeDispatch()
  fun uncertainRequest():SyntheticCustomOperationRecovery.Request? =
    attempt.pending?.let { SyntheticCustomOperationRecovery.creation(it) }
  fun resolve(inspection:SyntheticCustomOperationRecovery.Inspection) {
    val pending=attempt.pending ?: return
    if(inspection.request!=SyntheticCustomOperationRecovery.creation(pending)) return
    if(inspection.resolution!=SyntheticCustomOperationRecovery.Resolution.PENDING) confirmed(pending)
  }
  fun reconcile(receipt:SyntheticCustomOperationRecovery.Record?) {
    val pending=attempt.pending ?: return
    if(receipt?.phase==SyntheticCustomOperationRecovery.Phase.COMMITTED &&
      receipt.request==SyntheticCustomOperationRecovery.creation(pending)) confirmed(pending)
  }
  fun confirmed(pending: SyntheticCustomEntryAttempt.Pending) {
    attempt.confirmed(pending)
    amount.text.clear(); description.text.clear(); date.text.clear()
  }
  fun refresh(enabled: Boolean) {
    val editable=enabled && attempt.pending==null
    amount.isEnabled=editable; category.isEnabled=editable
    description.isEnabled=editable; date.isEnabled=editable
    submit.isEnabled=enabled
    submit.text=if(attempt.pending==null) "Registrar lançamento fictício" else "Conferir ou repetir o mesmo lançamento"
  }
}
