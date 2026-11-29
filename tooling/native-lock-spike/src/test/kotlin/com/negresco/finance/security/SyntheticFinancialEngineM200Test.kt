package com.negresco.finance.security

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import com.negresco.finance.security.SyntheticFinancialEngineM200.*

fun main() {
  var passed = 0
  fun scenario(name: String, run: () -> Unit) { run(); passed++; println("PASS: $name") }
  fun income(id: String, cents: Long) = Entry(id, Kind.INCOME, cents)
  fun expense(id: String, cents: Long) = Entry(id, Kind.EXPENSE, cents)
  scenario("empty ledger") { check(SyntheticFinancialEngineM200().overview() == Overview(0, 0)) }
  scenario("exact cents and sequence") {
    val e = SyntheticFinancialEngineM200()
    check(e.append(income("a", 101)).receipt == Receipt(income("a", 101), 1, 101))
    check(e.append(expense("b", 33)).receipt == Receipt(expense("b", 33), 2, 68))
    check(e.history().map { it.sequence } == listOf(1L, 2L))
    check(e.overview() == Overview(68, 2))
  }
  scenario("negative balance supported") {
    val e = SyntheticFinancialEngineM200(); check(e.append(expense("a", 9)).receipt?.balance == -9L)
  }
  scenario("identical replay and conflict") {
    val e = SyntheticFinancialEngineM200(); val first = e.append(income("a", 10))
    check(e.append(income("a", 10)) == Result(Status.REPLAY, first.receipt))
    check(e.append(income("a", 11)).status == Status.CONFLICT)
    check(e.append(expense("a", 10)).status == Status.CONFLICT)
    check(e.overview() == Overview(10, 1))
  }
  scenario("invalid inputs never mutate") {
    val e = SyntheticFinancialEngineM200()
    for (entry in listOf(income("", 1), income("a b", 1), income("a".repeat(65), 1), income("a", 0), expense("a", -1)))
      check(e.append(entry).status == Status.INVALID)
    check(e.overview() == Overview(0, 0))
  }
  scenario("positive overflow") {
    val e = SyntheticFinancialEngineM200(); e.append(income("a", Long.MAX_VALUE))
    check(e.append(income("b", 1)).status == Status.OVERFLOW)
    check(e.overview() == Overview(Long.MAX_VALUE, 1)); check(e.recover("b").status == Status.MISSING)
  }
  scenario("negative overflow") {
    val e = SyntheticFinancialEngineM200(); e.append(expense("a", Long.MAX_VALUE)); e.append(expense("b", 1))
    check(e.append(expense("c", 1)).status == Status.OVERFLOW); check(e.overview() == Overview(Long.MIN_VALUE, 2))
  }
  scenario("interruption before commit") {
    val e = SyntheticFinancialEngineM200(); val entry = income("a", 99)
    check(e.append(entry, Fault.BEFORE_COMMIT) == Result(Status.INTERRUPTED))
    check(e.recover("a").status == Status.MISSING); check(e.overview() == Overview(0, 0))
    check(e.append(entry).status == Status.APPLIED)
  }
  scenario("interruption after commit") {
    val e = SyntheticFinancialEngineM200(); val entry = income("a", 99)
    check(e.append(entry, Fault.AFTER_COMMIT) == Result(Status.INTERRUPTED))
    check(e.recover("a") == Result(Status.REPLAY, Receipt(entry, 1, 99)))
    check(e.append(entry).status == Status.REPLAY); check(e.overview() == Overview(99, 1))
  }
  scenario("history detached from state") {
    val e = SyntheticFinancialEngineM200(); e.append(income("a", 1)); val snapshot = e.history()
    e.append(income("b", 2)); check(snapshot.size == 1); check(e.history().size == 2)
  }
  scenario("128 concurrent duplicate attempts") {
    val e = SyntheticFinancialEngineM200(); val pool = Executors.newFixedThreadPool(8)
    try {
      val results = (1..128).map { pool.submit<Status> { e.append(income("same", 7)).status } }
        .map { it.get(10, TimeUnit.SECONDS) }
      check(results.count { it == Status.APPLIED } == 1); check(results.count { it == Status.REPLAY } == 127)
      check(e.overview() == Overview(7, 1))
    } finally { pool.shutdownNow() }
  }
  scenario("256 concurrent distinct transactions") {
    val e = SyntheticFinancialEngineM200(); val pool = Executors.newFixedThreadPool(8)
    try {
      val results = (1..256).map { i -> pool.submit<Status> { e.append(if (i % 2 == 0) income("t-$i", 11) else expense("t-$i", 7)).status } }
      check(results.all { it.get(10, TimeUnit.SECONDS) == Status.APPLIED })
      check(e.overview() == Overview(512, 256)); check(e.history().map { it.sequence } == (1L..256L).toList())
    } finally { pool.shutdownNow() }
  }
  println("M200: $passed/12 scenarios passed")
}
