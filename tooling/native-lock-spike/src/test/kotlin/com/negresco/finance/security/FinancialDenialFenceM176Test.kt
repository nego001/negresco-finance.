package com.negresco.finance.security

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private typealias Attempt = NativeSyntheticOperationAttemptFence
private typealias Callback = NativeSyntheticCallbackDenialFence
private typealias Intent = NativeSyntheticOperationAttemptFence.Intent
private typealias AD = NativeSyntheticOperationAttemptFence.Decision
private typealias CD = NativeSyntheticCallbackDenialFence.Decision

private fun <T> race(action: () -> T): List<T> {
  val pool = Executors.newFixedThreadPool(8)
  val ready = CountDownLatch(8)
  val start = CountDownLatch(1)
  try {
    val futures = (1..8).map {
      pool.submit<T> {
        ready.countDown()
        check(start.await(10, TimeUnit.SECONDS))
        action()
      }
    }
    check(ready.await(10, TimeUnit.SECONDS))
    start.countDown()
    return futures.map { it.get(10, TimeUnit.SECONDS) }
  } finally {
    start.countDown()
    pool.shutdownNow()
    check(pool.awaitTermination(10, TimeUnit.SECONDS))
  }
}

fun main() {
  val read = Intent.READ_DISPOSABLE_FIXTURE
  val write = Intent.WRITE_DISPOSABLE_FIXTURE
  var passed = 0
  fun scenario(name: String, body: () -> Unit) {
    body()
    passed++
    println("PASS (LAB): M176 " + name)
  }
  scenario("lifecycle-invalidates-old-epoch") {
    val f = NativeLockLifecycleFence()
    check(f.beginDiagnosticEpoch() == null)
    f.onForeground()
    val epoch = checkNotNull(f.beginDiagnosticEpoch())
    check(f.isStillDiagnosticEpoch(epoch))
    f.onBackground()
    check(!f.isStillDiagnosticEpoch(epoch) && f.beginDiagnosticEpoch() == null)
    f.onForeground()
    val next = checkNotNull(f.beginDiagnosticEpoch())
    check(next != epoch && !f.isStillDiagnosticEpoch(epoch))
    f.onDestroyed()
    f.onForeground()
    check(f.beginDiagnosticEpoch() == null && !f.isStillDiagnosticEpoch(next))
  }
  scenario("attempt-before-foreground-and-after-destroy") {
    val f = Attempt()
    check(f.attempt(read,true,true) == AD.HOLD_SESSION_REVOKED)
    f.foreground()
    f.destroy()
    f.foreground()
    check(f.attempt(write,true,true) == AD.HOLD_SESSION_REVOKED)
  }
  scenario("all-true-claims-and-cross-intent-replay") {
    val f = Attempt()
    f.foreground()
    check(f.attempt(read,true,true) == AD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
    f.foreground()
    check(f.attempt(write,true,true) == AD.HOLD_REPLAYED_ATTEMPT)
    f.background()
    check(f.attempt(read,true,true) == AD.HOLD_SESSION_REVOKED)
    f.foreground()
    check(f.attempt(write,true,true) == AD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
  }
  scenario("failed-claims-consume-attempt") {
    for (intent in Intent.entries) {
      val f = Attempt()
      f.foreground()
      check(f.attempt(intent,false,true) == AD.HOLD_STRONG_CRYPTO_NOT_PROVEN)
      check(f.attempt(intent,true,true) == AD.HOLD_REPLAYED_ATTEMPT)
      f.background()
      f.foreground()
      check(f.attempt(intent,true,false) == AD.HOLD_ENCRYPTED_STORAGE_NOT_PROVISIONED)
      check(f.attempt(intent,true,true) == AD.HOLD_REPLAYED_ATTEMPT)
    }
  }
  scenario("matching-callback-never-authorizes") {
    val f = Callback()
    f.enterForeground()
    val b = f.begin(read,true,true)
    check(b.preflight == AD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
    val r = checkNotNull(b.receipt)
    check(f.observeUntrustedCallback(r,read,true) == CD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED)
    check(f.observeUntrustedCallback(r,read,true) == CD.HOLD_NO_PENDING_CALLBACK)
  }
  scenario("forged-receipt-consumes-pending") {
    val f = Callback()
    f.enterForeground()
    val r = checkNotNull(f.begin(read,true,true).receipt)
    check(f.observeUntrustedCallback(NativeSyntheticCallbackDenialFence.Receipt(read),read,true) == CD.HOLD_RECEIPT_MISMATCH)
    check(f.observeUntrustedCallback(r,read,true) == CD.HOLD_NO_PENDING_CALLBACK)
  }
  scenario("wrong-intent-and-false-claim-consume-pending") {
    val f = Callback()
    f.enterForeground()
    val r = checkNotNull(f.begin(read,true,true).receipt)
    check(f.observeUntrustedCallback(r,write,true) == CD.HOLD_INTENT_MISMATCH)
    check(f.observeUntrustedCallback(r,read,true) == CD.HOLD_NO_PENDING_CALLBACK)
    f.leaveForeground()
    f.enterForeground()
    val next = checkNotNull(f.begin(write,true,true).receipt)
    check(f.observeUntrustedCallback(next,write,false) == CD.HOLD_UNTRUSTED_CALLBACK)
    check(f.observeUntrustedCallback(next,write,true) == CD.HOLD_NO_PENDING_CALLBACK)
  }
  scenario("old-callback-invalidated-by-background") {
    val f = Callback()
    f.enterForeground()
    val old = checkNotNull(f.begin(read,true,true).receipt)
    f.leaveForeground()
    check(f.observeUntrustedCallback(old,read,true) == CD.HOLD_SESSION_REVOKED)
    f.enterForeground()
    val next = checkNotNull(f.begin(read,true,true).receipt)
    check(next !== old)
    check(f.observeUntrustedCallback(old,read,true) == CD.HOLD_RECEIPT_MISMATCH)
    check(f.observeUntrustedCallback(next,read,true) == CD.HOLD_NO_PENDING_CALLBACK)
    f.destroy()
    f.enterForeground()
    check(f.begin(write,true,true).receipt == null)
    check(f.observeUntrustedCallback(next,read,true) == CD.HOLD_SESSION_REVOKED)
  }
  scenario("eight-concurrent-attempts-only-one-first-hold") {
    repeat(8) {
      val f = Attempt()
      f.foreground()
      val results = race { f.attempt(read,true,true) }
      check(results.count { it == AD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED } == 1)
      check(results.count { it == AD.HOLD_REPLAYED_ATTEMPT } == 7)
    }
  }
  scenario("eight-concurrent-callbacks-only-one-consumption") {
    repeat(8) {
      val f = Callback()
      f.enterForeground()
      val r = checkNotNull(f.begin(write,true,true).receipt)
      val results = race { f.observeUntrustedCallback(r,write,true) }
      check(results.count { it == CD.HOLD_NATIVE_AUTHORITY_NOT_IMPLEMENTED } == 1)
      check(results.count { it == CD.HOLD_NO_PENDING_CALLBACK } == 7)
    }
  }
  check(passed == 10)
  println("PASS (LAB): M176 actual native denial fences 10/10 scenarios, no authority granted")
}
