package com.negresco.finance.security

import com.negresco.finance.security.NativeFinancialBridgeCapabilities.Operation
import com.negresco.finance.security.NativeFinancialAuthorizationM206.Decision as D
import com.negresco.finance.security.NativeFinancialAuthorizationM206.Claims
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

fun main() {
  val full=Claims(true,true,true,true)
  val op=Operation.APPEND
  var passed=0
  fun scenario(name:String, body:()->Unit) { body();passed++;println("PASS: $name") }
  fun active(clock:()->Long={0L})=NativeFinancialAuthorizationM206(clock).also { it.foreground() }
  scenario("all seven operations hold even with complete claims") {
    for(operation in Operation.entries) {
      val a=active()
      check(a.complete(a.begin(operation),operation,full)==D.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
    }
  }
  scenario("four evidence gates") {
    for((claims,expected) in listOf(
      full.copy(crypto=false) to D.HOLD_STRONG_CRYPTO_NOT_PROVEN,
      full.copy(storage=false) to D.HOLD_STORAGE_NOT_PROVEN,
      full.copy(integrity=false) to D.HOLD_INTEGRITY_NOT_PROVEN,
      full.copy(checkpoint=false) to D.HOLD_CHECKPOINT_NOT_PROVEN)) {
      val a=active();check(a.complete(a.begin(op),op,claims)==expected)
    }
  }
  scenario("background and reentry revoke old attempt") {
    val a=active();val old=a.begin(op);a.background()
    check(a.complete(old,op,full)==D.HOLD_SESSION_REVOKED)
    a.foreground();val current=checkNotNull(a.begin(op))
    check(a.complete(old,op,full)==D.HOLD_ATTEMPT_MISMATCH)
    check(a.complete(current,op,full)==D.HOLD_NO_PENDING_ATTEMPT)
  }
  scenario("destruction permanently revokes") {
    val a=active();val attempt=a.begin(op);a.destroy();a.foreground()
    check(a.begin(op)==null);check(a.complete(attempt,op,full)==D.HOLD_SESSION_REVOKED)
  }
  scenario("no foreground or pending attempt") {
    val a=NativeFinancialAuthorizationM206 { 0L }
    check(a.begin(op)==null);check(a.complete(null,op,full)==D.HOLD_SESSION_REVOKED)
    a.foreground();check(a.complete(null,op,full)==D.HOLD_NO_PENDING_ATTEMPT)
  }
  scenario("operation mismatch consumes attempt") {
    val a=active();val t=a.begin(op)
    check(a.complete(t,Operation.EXPORT,full)==D.HOLD_OPERATION_MISMATCH)
    check(a.complete(t,op,full)==D.HOLD_NO_PENDING_ATTEMPT)
    check(a.begin(op)==null)
  }
  scenario("forged same-operation marker is rejected") {
    val a=active();val t=a.begin(op)
    val fake=NativeFinancialAuthorizationM206.Attempt(op)
    check(a.complete(fake,op,full)==D.HOLD_ATTEMPT_MISMATCH)
    check(a.complete(t,op,full)==D.HOLD_NO_PENDING_ATTEMPT)
  }
  scenario("duplicate foreground cannot mint another attempt") {
    val a=active();val t=a.begin(op);a.foreground()
    check(a.begin(op)==null);check(a.complete(t,op,full)==D.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
    a.foreground();check(a.begin(op)==null)
  }
  scenario("monotonic expiry boundary and backward clock") {
    for((elapsed,expected) in listOf(29_999_999_999L to D.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED,
      30_000_000_000L to D.HOLD_EXPIRED,-1L to D.HOLD_EXPIRED)) {
      var now=100L;val a=active { now };val t=a.begin(op);now+=elapsed
      check(a.complete(t,op,full)==expected)
      check(a.complete(t,op,full)==D.HOLD_NO_PENDING_ATTEMPT)
    }
  }
  scenario("128 concurrent begins yield one marker") {
    val a=active();val pool=Executors.newFixedThreadPool(8)
    try {
      val results=(1..128).map { pool.submit<NativeFinancialAuthorizationM206.Attempt?> { a.begin(op) } }
        .map { it.get(10,TimeUnit.SECONDS) }
      check(results.count { it!=null }==1)
    } finally { pool.shutdownNow() }
  }
  scenario("128 concurrent completions consume exactly once") {
    val a=active();val t=a.begin(op);val pool=Executors.newFixedThreadPool(8)
    try {
      val results=(1..128).map { pool.submit<D> { a.complete(t,op,full) } }.map { it.get(10,TimeUnit.SECONDS) }
      check(results.count { it==D.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED }==1)
      check(results.count { it==D.HOLD_NO_PENDING_ATTEMPT }==127)
    } finally { pool.shutdownNow() }
  }
  check(passed==11)
  println("M206: $passed/11 authorization rehearsal scenarios passed; no grants")
}
