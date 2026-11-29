package com.negresco.finance.security

fun main() {
  val expected=setOf("overview","history","append","recover-receipt","export","restore","migrate")
  val bridge=NativeFinancialBridgeCapabilities
  check(bridge.revision==1 && bridge.mode=="BLOCKED_DIAGNOSTIC_ONLY")
  val snapshot=bridge.snapshot()
  check(snapshot.keys==expected)
  check(snapshot.values.all { it=="HOLD_NATIVE_INTEGRATION_REQUIRED" })
  for(op in NativeFinancialBridgeCapabilities.Operation.entries) {
    check(bridge.statusFor(op)=="HOLD_NATIVE_INTEGRATION_REQUIRED")
  }
  // Mutating a copied observation cannot change the native contract.
  val copy=snapshot.toMutableMap()
  copy["append"]="FORGED"
  check(bridge.snapshot()["append"]=="HOLD_NATIVE_INTEGRATION_REQUIRED")
  println("PASS (LAB): M198 seven native financial operation capability holds, no dispatch")
}
