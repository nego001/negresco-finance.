package com.negresco.finance.security

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Expo SDK 54 LOCAL DIAGNOSTIC ONLY.
 *
 * The native code has NO financial storage, no key access and no authority.
 * No authorization may be derived from the JS-visible dictionary. Connecting
 * SQLCipher requires a separate native-only policy and full physical QA.
 */
class NegrescoFinanceSecurityV1Module : Module() {
  // Native lifecycle signals are revocation-only. There is no grant API.
  private val diagnosticLifecycle = NativeLockLifecycleFence()
  private val financialExecutor = NativeFinancialExecutor(diagnosticLifecycle)

  override fun definition() = ModuleDefinition {
    Name("NegrescoFinanceSecurityV1")

    OnActivityEntersForeground { diagnosticLifecycle.onForeground() }
    OnUserLeavesActivity { diagnosticLifecycle.onBackground() }
    OnActivityEntersBackground { diagnosticLifecycle.onBackground() }
    OnActivityDestroys { diagnosticLifecycle.onDestroyed() }
    OnDestroy { diagnosticLifecycle.onDestroyed() }

    // This is read-only, accepts no caller-supplied identity, money, key or
    // permission flag. All booleans are hardcoded false on the Kotlin side.
    AsyncFunction("getIntegrationInfo") {
      mapOf(
        "protocolVersion" to 1,
        "moduleKind" to "DIAGNOSTIC_ONLY",
        "financialStorageAllowed" to false,
        "keyReleaseAllowed" to false,
        "migrationAllowed" to false,
        "sqlcipherIntegrated" to false,
        "hardwareKeyAuthorizationIntegrated" to false,
        "financialBridgeRevision" to NativeFinancialBridgeCapabilities.revision,
        "financialBridgeMode" to NativeFinancialBridgeCapabilities.mode,
        "financialOperationStatus" to financialExecutor.blockedSnapshot(),
        "financialIntegrationRevision" to NativeFinancialBridgeCapabilities.integrationRevision,
        "financialIntegrationMode" to NativeFinancialBridgeCapabilities.integrationMode,
        "financialIntegrationGates" to NativeFinancialBridgeCapabilities.integrationGateSnapshot()
      )
    }

    // Metadata only: never opens, creates, validates or recovers lock records.
    // Deliberately does not expose enabled/revision/session or secret values.
    AsyncFunction("inspectNativeLockStorePresence") {
      // Background/leave/destroy can occur even while the file metadata is
      // inspected. A stale result is never returned as a current observation.
      val epoch = diagnosticLifecycle.beginDiagnosticEpoch()
      val untrustedStatus = if (epoch == null) "UNAVAILABLE"
        else NativeLockFilePresenceDiagnostic.inspect(appContext.reactContext)
      val status = if (epoch != null && diagnosticLifecycle.isStillDiagnosticEpoch(epoch))
        untrustedStatus else "UNAVAILABLE"
      mapOf(
        "status" to status,
        "financialStorageAllowed" to false,
        "keyReleaseAllowed" to false,
        "migrationAllowed" to false
      )
    }

    // Explicit, manual, read-only inspection of an EXISTING native lock
    // DataStore record. SDK 54 supports suspend function definitions.
    // Categorization is non-authoritative even if the record looks valid.
    // Explicit zero-argument coroutine. SDK 54 supports the infix
    // Coroutine builder, NOT SuspendBody. Suspending DataStore read stays
    // inside Expo's module-scoped coroutine, never blocks the JS thread.
    AsyncFunction("inspectExistingNativeLockRecord") Coroutine { ->
      val status = NativeLockExistingRecordDiagnostic.classifyExisting(
        appContext.reactContext, diagnosticLifecycle
      )
      mapOf(
        "status" to status,
        "financialStorageAllowed" to false,
        "keyReleaseAllowed" to false,
        "migrationAllowed" to false
      )
    }
  }
}
