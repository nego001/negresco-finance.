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
  val gates=bridge.integrationGateSnapshot()
  check(bridge.integrationRevision==1 && bridge.integrationMode=="HOLD_PRODUCTION_INTEGRATION")
  check(gates.keys==setOf("key-custody","strong-authentication","encrypted-storage","integrity-authority","transaction-recovery","physical-qa"))
  check(gates.values.all { it=="HOLD_NOT_PROVEN_IN_APP" })
  val forgedGates=gates.toMutableMap()
  forgedGates["key-custody"]="FORGED"
  check(bridge.integrationGateSnapshot()==gates)
  println("PASS (LAB): M208 six app-native integration prerequisites remain blocked")
  println("PASS (LAB): M198 seven native financial operation capability holds, no dispatch")
}
