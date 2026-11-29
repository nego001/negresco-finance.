package com.negresco.finance.security

/** Synthetic JVM proof of the actual app-native source, not an authorizer. */
fun main() {
  val expected = mapOf(
    Triple(false, false, false) to "HOLD_SESSION_REVOKED",
    Triple(false, false, true) to "HOLD_SESSION_REVOKED",
    Triple(false, true, false) to "HOLD_SESSION_REVOKED",
    Triple(false, true, true) to "HOLD_SESSION_REVOKED",
    Triple(true, false, false) to "HOLD_STRONG_CRYPTO_NOT_PROVEN",
    Triple(true, false, true) to "HOLD_STRONG_CRYPTO_NOT_PROVEN",
    Triple(true, true, false) to "HOLD_ENCRYPTED_STORAGE_NOT_PROVISIONED",
    Triple(true, true, true) to "HOLD_NATIVE_OWNER_AUTHORITY_NOT_IMPLEMENTED"
  )
  check(expected.size == 8)
  check(NativeFinancialOperationPreflight.Decision.entries.map { it.name }.toSet() ==
    expected.values.toSet()) { "Unexpected native financial decision" }
  for ((input, hold) in expected) {
    val observed = NativeFinancialOperationPreflight.evaluate(
      NativeFinancialOperationPreflight.Observations(input.first, input.second, input.third)
    )
    check(observed.name == hold) { "Native financial preflight hold mismatch" }
  }
  println("PASS (LAB): M175 actual native financial preflight source 8/8 deny-only JVM cases")
}
