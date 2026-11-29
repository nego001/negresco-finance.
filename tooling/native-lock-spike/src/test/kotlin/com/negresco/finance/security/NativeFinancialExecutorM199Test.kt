package com.negresco.finance.security

fun main() {
  val lifecycle = NativeLockLifecycleFence()
  val executor = NativeFinancialExecutor(lifecycle)
  val operations = NativeFinancialBridgeCapabilities.Operation.entries
  fun verify(expected: NativeFinancialOperationPreflight.Decision) {
    for (op in operations) {
      val denial = executor.execute(op)
      check(denial.operation == op)
      check(denial.reason == expected)
    }
    check(executor.blockedSnapshot() == NativeFinancialBridgeCapabilities.snapshot())
  }
  verify(NativeFinancialOperationPreflight.Decision.HOLD_SESSION_REVOKED)
  lifecycle.onForeground()
  verify(NativeFinancialOperationPreflight.Decision.HOLD_STRONG_CRYPTO_NOT_PROVEN)
  lifecycle.onBackground()
  verify(NativeFinancialOperationPreflight.Decision.HOLD_SESSION_REVOKED)
  lifecycle.onForeground()
  verify(NativeFinancialOperationPreflight.Decision.HOLD_STRONG_CRYPTO_NOT_PROVEN)
  lifecycle.onDestroyed()
  verify(NativeFinancialOperationPreflight.Decision.HOLD_SESSION_REVOKED)
  lifecycle.onForeground()
  verify(NativeFinancialOperationPreflight.Decision.HOLD_SESSION_REVOKED)
  val pool = java.util.concurrent.Executors.newFixedThreadPool(4)
  try {
    val tasks = (0 until 128).map { index ->
      pool.submit(java.util.concurrent.Callable {
        val op = operations[index % operations.size]
        check(executor.execute(op).reason ==
          NativeFinancialOperationPreflight.Decision.HOLD_SESSION_REVOKED)
        check(executor.blockedSnapshot() == NativeFinancialBridgeCapabilities.snapshot())
        true
      })
    }
    tasks.forEach { check(it.get(10, java.util.concurrent.TimeUnit.SECONDS)) }
  } finally { pool.shutdownNow() }
  println("PASS (LAB): M199 typed native deny-only executor across lifecycle and concurrent calls")
}
