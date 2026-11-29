package com.negresco.finance.security

/**
 * Internal execution boundary for the seven typed operations. No financial
 * handlers are installed in M199. No caller observations or authority enter
 * from Expo, and no storage, key or financial payload can be returned.
 */
internal class NativeFinancialExecutor(private val lifecycle: NativeLockLifecycleFence) {
  internal data class Denial(
    val operation: NativeFinancialBridgeCapabilities.Operation,
    val reason: NativeFinancialOperationPreflight.Decision
  )

  fun execute(operation: NativeFinancialBridgeCapabilities.Operation): Denial {
    val epoch = lifecycle.beginDiagnosticEpoch()
    val decision = NativeFinancialOperationPreflight.evaluate(
      NativeFinancialOperationPreflight.Observations(
        lifecycleCurrent = epoch != null && lifecycle.isStillDiagnosticEpoch(epoch),
        strongCryptoObserved = false,
        encryptedStorePresent = false
      )
    )
    return Denial(operation, decision)
  }

  // Fixed diagnostic projection only; individual reasons are never sent to JS.
  fun blockedSnapshot(): Map<String, String> =
    NativeFinancialBridgeCapabilities.Operation.entries.associate { operation ->
      val denial = execute(operation)
      denial.operation.wireId to NativeFinancialBridgeCapabilities.statusFor(denial.operation)
    }
}
