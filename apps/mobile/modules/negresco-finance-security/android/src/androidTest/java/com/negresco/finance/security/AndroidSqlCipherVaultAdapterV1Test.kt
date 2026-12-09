package com.negresco.finance.security

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import java.security.SecureRandom
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * R01.2 — Instrumented Kotlin tests for NativeOperationAuthorityV1 and
 * AndroidSqlCipherVaultAdapterV1 (compiled by CI :compileDebugAndroidTestKotlin).
 * Uses synthetic data only; physical device biometric QA remains separate.
 */
@RunWith(AndroidJUnit4::class)
class AndroidSqlCipherVaultAdapterV1Test {
  private val accountA = "acct-android-synth-01"
  private val nowMs = 1765240000000L

  @Test
  fun authorityRejectsReplayForgedTagStaleEpochAndSyntheticInProduction() {
    val prodAuthority = NativeOperationAuthorityV1(productionMode = true)
    val deniedSynth = prodAuthority.issueVerifiedGrant(
      accountId = accountA,
      action = NativeVaultStorageContractV1.VaultAction.WIPE,
      assurance = NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
      nowMs = nowMs,
    )
    assertTrue(deniedSynth is NativeVaultStorageContractV1.Outcome.Denied)
    assertEquals(
      NativeVaultStorageContractV1.ErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED,
      (deniedSynth as NativeVaultStorageContractV1.Outcome.Denied).code,
    )

    val testAuthority = NativeOperationAuthorityV1(productionMode = false)
    val issued = testAuthority.issueVerifiedGrant(
      accountId = accountA,
      action = NativeVaultStorageContractV1.VaultAction.OVERVIEW,
      assurance = NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
      nowMs = nowMs,
    ) as NativeVaultStorageContractV1.Outcome.Success

    // Forged tag rejected
    val forged = issued.value.copy(authorityTag = ByteArray(32) { 0x5a })
    assertEquals(
      NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION,
      testAuthority.verifyAndConsume(forged, accountA, NativeVaultStorageContractV1.VaultAction.OVERVIEW, nowMs),
    )

    // Valid grant consumed once, then replay denied
    assertEquals(
      null,
      testAuthority.verifyAndConsume(issued.value, accountA, NativeVaultStorageContractV1.VaultAction.OVERVIEW, nowMs),
    )
    assertEquals(
      NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_REPLAYED,
      testAuthority.verifyAndConsume(issued.value, accountA, NativeVaultStorageContractV1.VaultAction.OVERVIEW, nowMs + 10),
    )

    // Fresh authority (simulating restart) rejects old epoch
    val restartedAuthority = NativeOperationAuthorityV1(productionMode = false)
    assertEquals(
      NativeVaultStorageContractV1.ErrorCode.AUTHORIZATION_STALE_EPOCH,
      restartedAuthority.verifyAndConsume(issued.value, accountA, NativeVaultStorageContractV1.VaultAction.OVERVIEW, nowMs + 20),
    )
    prodAuthority.destroy()
    testAuthority.destroy()
    restartedAuthority.destroy()
  }

  @Test
  fun sqlCipherAdapterEnforcesAuthorizedWipeAndStagingBackupRestore() {
    System.loadLibrary("sqlcipher")
    val context = ApplicationProvider.getApplicationContext<android.content.Context>()
    val root = File(context.cacheDir, "r01-2-sqlcipher-${System.nanoTime()}").apply { mkdirs() }
    val dbFile = File(root, "vault.sqlcipher.db")
    val backupFile = File(root, "backup.sqlcipher.db")
    val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
    val authority = NativeOperationAuthorityV1(productionMode = false)
    try {
      val adapter = AndroidSqlCipherVaultAdapterV1(
        accountId = accountA,
        dbFile = dbFile,
        authority = authority,
        unwrapHardwareKey = { key.copyOf() },
      )
      val appendGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.APPEND,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs,
      ) as NativeVaultStorageContractV1.Outcome.Success).value

      val entry = NativeVaultStorageContractV1.LedgerEntry(
        entryId = "and-synth-0001",
        accountId = accountA,
        amountCents = 250000L,
        currency = "BRL",
        category = "income-synth",
        description = "Android R01.2 Synthetic",
        occurredAtMs = nowMs,
      )
      val appendRes = adapter.appendAtomic(appendGrant, listOf(entry), nowMs) { false }
      assertTrue(appendRes is NativeVaultStorageContractV1.Outcome.Success)

      val integrity = adapter.verifyCipherIntegrity()
      assertTrue(integrity is NativeVaultStorageContractV1.Outcome.Success && integrity.value)

      val exportGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.EXPORT,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs + 100,
      ) as NativeVaultStorageContractV1.Outcome.Success).value
      assertTrue(adapter.exportEncryptedBackup(exportGrant, backupFile, nowMs + 100) is NativeVaultStorageContractV1.Outcome.Success)

      // Corrupted backup must fail validation WITHOUT destroying existing DB
      val corrupted = File(root, "corrupted.db").apply { writeBytes(ByteArray(4096) { 0x42 }) }
      val badRestoreGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.RESTORE,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs + 200,
      ) as NativeVaultStorageContractV1.Outcome.Success).value
      val badRestore = adapter.restoreEncryptedBackup(badRestoreGrant, corrupted, nowMs + 200)
      assertTrue(badRestore is NativeVaultStorageContractV1.Outcome.Denied)

      // Existing DB still intact after rejected restore
      val ovGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.OVERVIEW,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs + 300,
      ) as NativeVaultStorageContractV1.Outcome.Success).value
      val ov = adapter.overview(ovGrant, nowMs + 300) as NativeVaultStorageContractV1.Outcome.Success
      assertEquals(1, ov.value.entryCount)
      assertEquals(250000L, ov.value.totalsByCurrency["BRL"])

      // Wipe requires dedicated WIPE grant (OVERVIEW grant must be rejected)
      val wrongWipeGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.OVERVIEW,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs + 400,
      ) as NativeVaultStorageContractV1.Outcome.Success).value
      val deniedWipe = adapter.wipe(wrongWipeGrant, nowMs + 400)
      assertTrue(deniedWipe is NativeVaultStorageContractV1.Outcome.Denied)

      val validWipeGrant = (authority.issueVerifiedGrant(
        accountA,
        NativeVaultStorageContractV1.VaultAction.WIPE,
        NativeVaultStorageContractV1.AssuranceLevel.SYNTHETIC_TEST_ONLY,
        nowMs + 500,
      ) as NativeVaultStorageContractV1.Outcome.Success).value
      val wiped = adapter.wipe(validWipeGrant, nowMs + 500)
      assertTrue(wiped is NativeVaultStorageContractV1.Outcome.Success && wiped.value)
    } finally {
      key.fill(0)
      authority.destroy()
      root.deleteRecursively()
    }
  }
}
