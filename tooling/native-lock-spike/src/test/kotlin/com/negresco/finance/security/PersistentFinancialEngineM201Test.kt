package com.negresco.finance.security

import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import com.negresco.finance.security.SyntheticFinancialEngineM200.*
import com.negresco.finance.security.PersistentFinancialEngineM201.Crash

fun main(args: Array<String>) {
  fun entry(id: String, cents: Long = 7) = Entry(id, Kind.INCOME, cents)
  if (args.isNotEmpty()) {
    val engine = PersistentFinancialEngineM201(Path.of(args[0]))
    val status = engine.append(entry(args[1]), Crash.valueOf(args[2])).status
    check(status == Status.APPLIED || status == Status.REPLAY)
    return
  }
  val root = Files.createTempDirectory("finance-m201-")
  var passed = 0
  fun scenario(name: String, block: (Path) -> Unit) {
    block(Files.createDirectory(root.resolve("case-$passed"))); passed++; println("PASS: $name")
  }
  fun child(dir: Path, id: String, crash: Crash = Crash.NONE): Process = ProcessBuilder(
    Path.of(System.getProperty("java.home"), "bin", "java").toString(), "-cp", System.getProperty("java.class.path"),
    "com.negresco.finance.security.PersistentFinancialEngineM201TestKt", dir.toString(), id, crash.name
  ).inheritIO().start()
  fun expectExit(p: Process, expected: Int) {
    try { check(p.waitFor(30, TimeUnit.SECONDS)); check(p.exitValue() == expected) }
    finally { if (p.isAlive) p.destroyForcibly() }
  }
  try {
    scenario("empty") { check(PersistentFinancialEngineM201(it).overview() == Overview(0, 0)) }
    scenario("fresh process commit") { dir ->
      expectExit(child(dir, "a"), 0); check(PersistentFinancialEngineM201(dir).overview() == Overview(7, 1))
    }
    scenario("process halt before atomic replace") { dir ->
      expectExit(child(dir, "a"), 0); expectExit(child(dir, "b", Crash.BEFORE_REPLACE), 71)
      val e = PersistentFinancialEngineM201(dir); check(e.overview() == Overview(7, 1)); check(e.recover("b").status == Status.MISSING)
      check(e.append(entry("b")).status == Status.APPLIED); check(e.overview() == Overview(14, 2))
    }
    scenario("process halt after atomic replace") { dir ->
      expectExit(child(dir, "a", Crash.AFTER_REPLACE), 72)
      val e = PersistentFinancialEngineM201(dir); check(e.recover("a").receipt == Receipt(entry("a"), 1, 7))
      expectExit(child(dir, "a"), 0); check(e.overview() == Overview(7, 1))
    }
    scenario("conflicting replay") { dir ->
      expectExit(child(dir, "a"), 0); val e = PersistentFinancialEngineM201(dir)
      check(e.append(entry("a", 9)).status == Status.CONFLICT); check(e.overview() == Overview(7, 1))
    }
    scenario("concurrent distinct processes") { dir ->
      val children = (1..8).map { child(dir, "t-$it") }; children.forEach { expectExit(it, 0) }
      val e = PersistentFinancialEngineM201(dir); check(e.overview() == Overview(56, 8)); check(e.history().map { it.sequence } == (1L..8L).toList())
    }
    scenario("concurrent duplicate processes") { dir ->
      val children = (1..8).map { child(dir, "same") }; children.forEach { expectExit(it, 0) }
      check(PersistentFinancialEngineM201(dir).overview() == Overview(7, 1))
    }
    scenario("corrupt journal fails closed") { dir ->
      val e = PersistentFinancialEngineM201(dir); e.append(entry("a")); val file = dir.resolve("ledger")
      Files.writeString(file, "corrupt"); check(runCatching { e.overview() }.isFailure)
      check(runCatching { e.append(entry("b")) }.isFailure); check(Files.readString(file) == "corrupt")
    }
    scenario("overflow does not persist") { dir ->
      val e = PersistentFinancialEngineM201(dir); e.append(entry("a", Long.MAX_VALUE))
      check(e.append(entry("b")).status == Status.OVERFLOW); check(PersistentFinancialEngineM201(dir).overview() == Overview(Long.MAX_VALUE, 1))
    }
    scenario("ordered history and negative balance") { dir ->
      val e = PersistentFinancialEngineM201(dir); e.append(entry("a")); e.append(Entry("b", Kind.EXPENSE, 10))
      val fresh = PersistentFinancialEngineM201(dir); check(fresh.overview() == Overview(-3, 2)); check(fresh.history().map { it.entry.id } == listOf("a", "b"))
    }
    println("M201: $passed/10 scenarios passed")
  } finally { Files.walk(root).use { paths -> paths.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) } } }
}
