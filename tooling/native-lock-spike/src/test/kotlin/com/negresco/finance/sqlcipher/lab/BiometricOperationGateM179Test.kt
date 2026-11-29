package com.negresco.finance.sqlcipher.lab

import javax.crypto.Cipher
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")

// All Cipher objects are deliberately uninitialized. Identity only, no key,
// encryption, hardware proof, biometric prompt or database operation.
private fun <T> race(actions: List<() -> T>): List<T> {
  val pool = Executors.newFixedThreadPool(actions.size)
  val ready = CountDownLatch(actions.size)
  val start = CountDownLatch(1)
  try {
    val futures = actions.map { action ->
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
  var passed = 0
  fun scenario(name: String, body: () -> Unit) {
    body()
    passed++
    println("PASS (LAB): M179 " + name)
  }
  scenario("no-callback-consumption-closes-gate") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(g.consume(true) == null && !g.approve(c,true))
  }
  scenario("matching-instance-consumed-once") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(g.approve(c,true))
    check(g.consume(true) === c)
    check(g.consume(true) == null && !g.approve(c,true))
  }
  scenario("different-instance-rejected") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(!g.approve(cipher(),true))
    check(!g.approve(c,true) && g.consume(true) == null)
  }
  scenario("missing-instance-rejected") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(!g.approve(null,true))
    check(!g.approve(c,true) && g.consume(true) == null)
  }
  scenario("callback-backgrounded-rejected") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(!g.approve(c,false))
    check(!g.approve(c,true) && g.consume(true) == null)
  }
  scenario("background-before-consumption-rejected") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(g.approve(c,true))
    check(g.consume(false) == null && g.consume(true) == null)
  }
  scenario("revocation-before-callback-final") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    g.revoke()
    check(!g.approve(c,true) && g.consume(true) == null)
  }
  scenario("revocation-after-approval-final") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(g.approve(c,true))
    g.revoke()
    g.revoke()
    check(g.consume(true) == null && !g.approve(c,true))
  }
  scenario("duplicate-callback-does-not-mint-second-consumption") {
    val c = cipher()
    val g = BiometricOperationGate(c)
    check(g.approve(c,true) && !g.approve(c,true))
    check(g.consume(true) === c && g.consume(true) == null)
  }
  scenario("concurrent-approval-only-one-accepted") {
    repeat(16) {
      val c = cipher()
      val g = BiometricOperationGate(c)
      val results = race(List(8) { { g.approve(c,true) } })
      check(results.count { it } == 1)
      check(g.consume(true) === c && g.consume(true) == null)
    }
  }
  scenario("concurrent-consumption-only-one-instance") {
    repeat(16) {
      val c = cipher()
      val g = BiometricOperationGate(c)
      check(g.approve(c,true))
      val results = race(List(8) { { g.consume(true) } })
      check(results.count { it === c } == 1)
      check(results.count { it == null } == 7)
      check(g.consume(true) == null)
    }
  }
  scenario("revocation-racing-approval-blocks-later-consumption") {
    repeat(16) {
      val c = cipher()
      val g = BiometricOperationGate(c)
      race(listOf({ g.approve(c,true); Unit }, { g.revoke() }))
      check(g.consume(true) == null && !g.approve(c,true))
    }
  }
  check(passed == 12)
  println("PASS (LAB): M179 actual biometric operation gate 12/12 synthetic identity scenarios")
}
