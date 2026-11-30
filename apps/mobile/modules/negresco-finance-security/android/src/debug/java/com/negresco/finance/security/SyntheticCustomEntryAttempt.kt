package com.negresco.finance.security

import java.util.UUID

/** Activity-scoped immutable retry identity. No automatic process-death replay. */
internal class SyntheticCustomEntryAttempt(private val newId: () -> String = { UUID.randomUUID().toString() }) {
  data class Pending(val id: String, val entry: SyntheticEntryDraft.Entry)
  var pending: Pending? = null
    private set
  private var dispatched=false
  fun prepare(entry: SyntheticEntryDraft.Entry): Pending {
    pending?.let { check(it.entry == entry); return it }
    val id = newId()
    require(id.length == 36 && UUID.fromString(id).toString() == id)
    return Pending(id,entry).also { pending = it; dispatched=false }
  }
  fun markDispatched(request:Pending) {
    check(pending===request)
    dispatched=true
  }
  fun cancelBeforeDispatch():Boolean {
    if(pending==null || dispatched) return false
    pending=null
    return true
  }
  fun confirmed(request: Pending) {
    check(pending === request)
    pending = null
    dispatched=false
  }
}
