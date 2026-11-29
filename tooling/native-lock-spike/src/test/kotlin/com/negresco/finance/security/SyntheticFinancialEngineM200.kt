package com.negresco.finance.security

// JVM test-only, in-memory rehearsal. Not an app dependency or durable journal.
internal class SyntheticFinancialEngineM200 {
  enum class Kind { INCOME, EXPENSE }
  enum class Fault { NONE, BEFORE_COMMIT, AFTER_COMMIT }
  enum class Status { APPLIED, REPLAY, CONFLICT, INVALID, OVERFLOW, INTERRUPTED, MISSING }
  data class Entry(val id: String, val kind: Kind, val cents: Long)
  data class Receipt(val entry: Entry, val sequence: Long, val balance: Long)
  data class Result(val status: Status, val receipt: Receipt? = null)
  data class Overview(val balance: Long, val count: Int)
  private data class State(val balance: Long = 0, val rows: Map<String, Receipt> = emptyMap())
  private var state = State()
  private fun valid(entry: Entry) = entry.id.length in 1..64 &&
    entry.id.all { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' || it == '-' } && entry.cents > 0

  @Synchronized fun append(entry: Entry, fault: Fault = Fault.NONE): Result {
    if (!valid(entry)) return Result(Status.INVALID)
    val previous = state.rows[entry.id]
    if (previous != null) return if (previous.entry == entry) Result(Status.REPLAY, previous)
      else Result(Status.CONFLICT)
    val balance = try {
      when (entry.kind) {
        Kind.INCOME -> Math.addExact(state.balance, entry.cents)
        Kind.EXPENSE -> Math.subtractExact(state.balance, entry.cents)
      }
    } catch (_: ArithmeticException) { return Result(Status.OVERFLOW) }
    val receipt = Receipt(entry, state.rows.size.toLong() + 1, balance)
    if (fault == Fault.BEFORE_COMMIT) return Result(Status.INTERRUPTED)
    state = State(balance, state.rows + (entry.id to receipt))
    if (fault == Fault.AFTER_COMMIT) return Result(Status.INTERRUPTED)
    return Result(Status.APPLIED, receipt)
  }

  @Synchronized fun recover(id: String): Result = state.rows[id]?.let { Result(Status.REPLAY, it) }
    ?: Result(Status.MISSING)
  @Synchronized fun overview(): Overview = Overview(state.balance, state.rows.size)
  @Synchronized fun history(): List<Receipt> = state.rows.values.toList()
}
