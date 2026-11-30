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
  private val target=field("ID do registro (consulte a pesquisa)",36)
  private val revision=field("Revisão atual (0 a 3999)",4,true)
  private val amount=field("Novo valor fictício (19,99)",10)
  private val category=Spinner(context).apply {
    adapter=ArrayAdapter(context,android.R.layout.simple_spinner_dropdown_item,
      listOf("Receita","Alimentação","Transporte"))
    isSaveEnabled=false
  }
  private val description=field("Nova descrição fictícia",120)
  private val date=field("Nova data (dd/mm/aaaa)",10)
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
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    addView(TextView(context).apply {
      text="Gerenciar lançamento fictício — consulte o ID e a revisão na pesquisa. A exclusão preserva o registro original na trilha."
    })
    addView(target); addView(revision); addView(amount); addView(category)
    addView(description); addView(date); addView(edit); addView(confirmDelete); addView(delete)
  }
  fun prepare(remove:Boolean):SyntheticCustomEntryChanges.Change {
    pending?.let { check((it.replacement==null)==remove); return it }
    val id=target.text.toString()
    require(id.length==36 && UUID.fromString(id).toString()==id)
    val rev=revision.text.toString().toInt()
    require(rev in 0..3999)
    val replacement=if(remove) {
      require(confirmDelete.isChecked)
      null
    } else SyntheticEntryDraft.parse(amount.text.toString(),
      SyntheticEntryDraft.Category.entries[category.selectedItemPosition],
      description.text.toString(),date.text.toString())
    return SyntheticCustomEntryChanges.Change(UUID.randomUUID().toString(),id,rev,replacement)
      .also { pending=it }
  }
  fun confirmed(change:SyntheticCustomEntryChanges.Change) {
    check(pending===change); pending=null
    target.text.clear(); revision.text.clear(); amount.text.clear()
    description.text.clear(); date.text.clear(); confirmDelete.isChecked=false
  }
  fun refresh(enabled:Boolean) {
    val editable=enabled && pending==null
    listOf(target,revision,amount,category,description,date,confirmDelete).forEach { it.isEnabled=editable }
    edit.isEnabled=enabled && (pending==null || pending?.replacement!=null)
    delete.isEnabled=enabled && (pending==null || pending?.replacement==null)
    edit.text=if(pending?.replacement!=null) "Conferir ou repetir edição" else "Editar com biometria"
    delete.text=if(pending!=null && pending?.replacement==null) "Conferir ou repetir exclusão" else "Excluir com biometria"
  }
}
