package com.negresco.finance.security

import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.*
import java.nio.file.StandardOpenOption.*
import java.security.MessageDigest
import com.negresco.finance.security.SyntheticFinancialEngineM200.*

// Test-only snapshot journal. Not encrypted or power-loss certified.
internal class PersistentFinancialEngineM201(private val directory: Path) {
  enum class Crash { NONE, BEFORE_REPLACE, AFTER_REPLACE }
  private val live = directory.resolve("ledger")
  private val pending = directory.resolve("ledger.pending")
  private val lock = directory.resolve("ledger.lock")
  companion object { private val monitor = Any() }
  private fun <T> locked(action: () -> T): T = synchronized(monitor) {
    FileChannel.open(lock, CREATE, WRITE).use { channel -> channel.lock().use { action() } }
  }
  private fun digest(body: String): String = MessageDigest.getInstance("SHA-256")
    .digest(body.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it.toInt() and 255) }
  private fun encode(engine: SyntheticFinancialEngineM200): String {
    val body = engine.history().joinToString("\n", prefix = "M201\n", postfix = "\n") {
      "${it.entry.id},${it.entry.kind},${it.entry.cents}"
    }
    return digest(body) + "\n" + body
  }
  private fun load(): SyntheticFinancialEngineM200 {
    val engine = SyntheticFinancialEngineM200()
    if (Files.notExists(live)) return engine
    check(Files.size(live) in 1..4_000_000) { "Invalid journal size" }
    val raw = Files.readString(live)
    val separator = raw.indexOf('\n')
    check(separator == 64) { "Invalid journal frame" }
    val body = raw.substring(separator + 1)
    check(raw.substring(0, separator) == digest(body)) { "Journal checksum mismatch" }
    check(body.startsWith("M201\n") && body.endsWith("\n")) { "Invalid version" }
    for (line in body.removePrefix("M201\n").trimEnd('\n').split('\n').filter { it.isNotEmpty() }) {
      val parts = line.split(','); check(parts.size == 3)
      val result = engine.append(Entry(parts[0], Kind.valueOf(parts[1]), parts[2].toLong()))
      check(result.status == Status.APPLIED) { "Invalid journal entry" }
    }
    check(encode(engine) == raw) { "Noncanonical journal" }
    return engine
  }
  fun append(entry: Entry, crash: Crash = Crash.NONE): Result = locked {
    val engine = load()
    val result = engine.append(entry)
    if (result.status != Status.APPLIED) return@locked result
    val bytes = encode(engine).toByteArray(Charsets.UTF_8)
    check(bytes.size <= 4_000_000) { "Journal limit" }
    FileChannel.open(pending, CREATE, TRUNCATE_EXISTING, WRITE).use { channel ->
      val buffer = java.nio.ByteBuffer.wrap(bytes)
      while (buffer.hasRemaining()) channel.write(buffer)
      channel.force(true)
    }
    if (crash == Crash.BEFORE_REPLACE) Runtime.getRuntime().halt(71)
    Files.move(pending, live, ATOMIC_MOVE, REPLACE_EXISTING)
    if (crash == Crash.AFTER_REPLACE) Runtime.getRuntime().halt(72)
    result
  }
  fun overview(): Overview = locked { load().overview() }
  fun recover(id: String): Result = locked { load().recover(id) }
  fun history(): List<Receipt> = locked { load().history() }
}
