package com.negresco.finance.security

import android.text.Editable
import android.text.TextWatcher
import android.widget.EditText

/** Display-only formatting. Never removes arbitrary input characters, rounds,
 * or changes stored values. No saved state or listeners outside the field. */
internal fun EditText.installSyntheticDateDisplay() {
  addTextChangedListener(object:TextWatcher {
    private var insertingAtEnd=false
    private var formatting=false
    override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int) = Unit
    override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int) {
      val length=s?.length ?: -1
      insertingAtEnd=(count>before && start+count==length) ||
        (start==0 && count==length && count==8)
    }
    override fun afterTextChanged(s:Editable?) {
      if(formatting || !insertingAtEnd || s==null) return
      val raw=s.toString()
      val formatted=SyntheticEntryDraft.normalizeDateInput(raw)
      if(raw==formatted) return
      formatting=true
      try {
        s.replace(0,s.length,formatted)
        setSelection(s.length)
      } finally { formatting=false }
    }
  })
}

internal fun EditText.installSyntheticAmountDisplay() {
  setOnFocusChangeListener { _,focused ->
    if(!focused) {
      val raw=text.toString()
      val formatted=SyntheticEntryDraft.displayAmountInput(raw)
      if(raw!=formatted) setText(formatted)
    }
  }
}
