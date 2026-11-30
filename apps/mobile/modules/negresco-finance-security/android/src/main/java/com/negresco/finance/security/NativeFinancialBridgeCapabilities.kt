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
  // App-native deployment boundary, not a report of laboratory success.
  // No untrusted host observations can change these gates.
  const val integrationRevision=1
  const val integrationMode="HOLD_PRODUCTION_INTEGRATION"
  enum class IntegrationGate(val wireId:String) {
    KEY_CUSTODY("key-custody"), STRONG_AUTHENTICATION("strong-authentication"),
    ENCRYPTED_STORAGE("encrypted-storage"), INTEGRITY_AUTHORITY("integrity-authority"),
    TRANSACTION_RECOVERY("transaction-recovery"), PHYSICAL_QA("physical-qa")
  }
  fun integrationGateSnapshot():Map<String,String> =
    IntegrationGate.entries.associate { it.wireId to "HOLD_NOT_PROVEN_IN_APP" }
  fun statusFor(operation:Operation):String = when(operation) {
    Operation.OVERVIEW, Operation.HISTORY, Operation.APPEND,
    Operation.RECOVER_RECEIPT, Operation.EXPORT, Operation.RESTORE,
    Operation.MIGRATE -> "HOLD_NATIVE_INTEGRATION_REQUIRED"
  }
  fun snapshot():Map<String,String> = Operation.entries.associate { it.wireId to statusFor(it) }
}
