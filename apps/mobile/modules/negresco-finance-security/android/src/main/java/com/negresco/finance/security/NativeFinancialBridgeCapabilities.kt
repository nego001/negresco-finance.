package com.negresco.finance.security

/** Fixed diagnostic contract, not an operation dispatcher or authorizer.
 * No caller inputs, file access, financial values or secret material. */
internal object NativeFinancialBridgeCapabilities {
  enum class Operation(val wireId:String) {
    OVERVIEW("overview"), HISTORY("history"), APPEND("append"),
    RECOVER_RECEIPT("recover-receipt"), EXPORT("export"),
    RESTORE("restore"), MIGRATE("migrate")
  }
  const val revision=1
  const val mode="BLOCKED_DIAGNOSTIC_ONLY"
  fun statusFor(operation:Operation):String = when(operation) {
    Operation.OVERVIEW, Operation.HISTORY, Operation.APPEND,
    Operation.RECOVER_RECEIPT, Operation.EXPORT, Operation.RESTORE,
    Operation.MIGRATE -> "HOLD_NATIVE_INTEGRATION_REQUIRED"
  }
  fun snapshot():Map<String,String> = Operation.entries.associate { it.wireId to statusFor(it) }
}
