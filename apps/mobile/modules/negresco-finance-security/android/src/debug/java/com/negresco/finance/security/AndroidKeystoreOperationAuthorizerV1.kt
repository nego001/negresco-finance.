package com.negresco.finance.security

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * R01.2 — Incremental promotion of per-operation Android BiometricPrompt.CryptoObject
 * authorization into src/debug (preserving M164/M170/M209 Release AAR isolation).
 *
 * Security invariants:
 * - BIOMETRIC_STRONG only (no device credential fallback, no weak biometrics).
 * - Per-operation key custody: setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)
 *   and setInvalidatedByBiometricEnrollment(true).
 * - A BiometricPrompt callback ALONE is NEVER sufficient: the exact authenticated
 *   CryptoObject.cipher MUST execute updateAAD(operationBoundAad) + doFinal() against
 *   AndroidKeyStore hardware-backed key before NativeOperationAuthorityV1 mints a
 *   single-use VerifiedOperationGrant.
 * - Unwrapped SQLCipher key bytes are passed to the operation scope and zeroed in finally.
 */
internal class AndroidKeystoreOperationAuthorizerV1(
  private val authority: NativeOperationAuthorityV1,
  private val keyAliasPrefix: String = "negresco.r01.vault.key.",
) {
  data class SealedVaultKeyBlob(
    val accountId: String,
    val iv: ByteArray,
    val ciphertext: ByteArray,
  )

  private fun keyAlias(accountId: String): String = "$keyAliasPrefix$accountId"

  private fun loadKeyStore(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun ensureHardwareKey(accountId: String): SecretKey {
    val ks = loadKeyStore()
    val alias = keyAlias(accountId)
    val existing = ks.getKey(alias, null) as? SecretKey
    if (existing != null) return existing
    val builder = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(true)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
    } else {
      @Suppress("DEPRECATION")
      builder.setUserAuthenticationValidityDurationSeconds(-1)
    }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(builder.build())
    return generator.generateKey()
  }

  /**
   * Seals a newly generated 256-bit SQLCipher key under AndroidKeyStore after
   * per-operation BIOMETRIC_STRONG CryptoObject authentication.
   */
  fun enrollAccountKey(
    activity: FragmentActivity,
    accountId: String,
    title: String,
    subtitle: String,
    onResult: (NativeVaultStorageContractV1.Outcome<SealedVaultKeyBlob>) -> Unit,
  ) {
    val bm = BiometricManager.from(activity)
    if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) {
      onResult(
        NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
          "BIOMETRIC_STRONG unavailable on device",
        ),
      )
      return
    }
    val cipher = try {
      val key = ensureHardwareKey(accountId)
      Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
    } catch (_: Exception) {
      onResult(
        NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
          "Failed to initialize AndroidKeyStore encrypt cipher",
        ),
      )
      return
    }
    authenticateCipher(
      activity = activity,
      cipher = cipher,
      title = title,
      subtitle = subtitle,
      onCancelled = {
        onResult(
          NativeVaultStorageContractV1.Outcome.Denied(
            NativeVaultStorageContractV1.ErrorCode.OPERATION_CANCELLED,
            "Biometric enrollment cancelled or denied",
          ),
        )
      },
      onAuthenticated = { authedCipher ->
        val rawVaultKey = ByteArray(32).also { SecureRandom().nextBytes(it) }
        try {
          authedCipher.updateAAD("NEGRESCO_R01_WRAP|$accountId".toByteArray(Charsets.UTF_8))
          val ciphertext = authedCipher.doFinal(rawVaultKey)
          val iv = authedCipher.iv.copyOf()
          onResult(
            NativeVaultStorageContractV1.Outcome.Success(
              SealedVaultKeyBlob(accountId = accountId, iv = iv, ciphertext = ciphertext),
            ),
          )
        } catch (_: Exception) {
          onResult(
            NativeVaultStorageContractV1.Outcome.Denied(
              NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
              "Hardware CryptoObject doFinal failed during key enrollment",
            ),
          )
        } finally {
          rawVaultKey.fill(0)
        }
      },
    )
  }

  /**
   * Authorizes a single vault operation by unwrapping the sealed SQLCipher key
   * with a BIOMETRIC_STRONG CryptoObject and minting a single-use VerifiedOperationGrant
   * ONLY after hardware doFinal() succeeds.
   */
  fun <T> authorizeAndExecute(
    activity: FragmentActivity,
    sealedBlob: SealedVaultKeyBlob,
    action: NativeVaultStorageContractV1.VaultAction,
    title: String,
    subtitle: String,
    nowMs: Long = System.currentTimeMillis(),
    operation: (NativeVaultStorageContractV1.VerifiedOperationGrant, ByteArray) -> NativeVaultStorageContractV1.Outcome<T>,
    onResult: (NativeVaultStorageContractV1.Outcome<T>) -> Unit,
  ) {
    val bm = BiometricManager.from(activity)
    if (bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) != BiometricManager.BIOMETRIC_SUCCESS) {
      onResult(
        NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
          "BIOMETRIC_STRONG unavailable on device",
        ),
      )
      return
    }
    val cipher = try {
      val ks = loadKeyStore()
      val key = ks.getKey(keyAlias(sealedBlob.accountId), null) as? SecretKey
        ?: throw IllegalStateException("MISSING_KEY")
      Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealedBlob.iv))
      }
    } catch (_: Exception) {
      onResult(
        NativeVaultStorageContractV1.Outcome.Denied(
          NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
          "Failed to initialize AndroidKeyStore decrypt cipher",
        ),
      )
      return
    }
    authenticateCipher(
      activity = activity,
      cipher = cipher,
      title = title,
      subtitle = subtitle,
      onCancelled = {
        onResult(
          NativeVaultStorageContractV1.Outcome.Denied(
            NativeVaultStorageContractV1.ErrorCode.OPERATION_CANCELLED,
            "Per-operation biometric prompt cancelled",
          ),
        )
      },
      onAuthenticated = { authedCipher ->
        var unwrappedKey: ByteArray? = null
        try {
          authedCipher.updateAAD("NEGRESCO_R01_WRAP|${sealedBlob.accountId}".toByteArray(Charsets.UTF_8))
          unwrappedKey = authedCipher.doFinal(sealedBlob.ciphertext)
          if (unwrappedKey.size != 32) {
            onResult(
              NativeVaultStorageContractV1.Outcome.Denied(
                NativeVaultStorageContractV1.ErrorCode.KEY_CUSTODY_UNAVAILABLE,
                "Unwrapped key length invalid",
              ),
            )
            return@authenticateCipher
          }
          // Hardware CryptoObject doFinal() succeeded -> mint single-use native grant.
          when (val grantOutcome = authority.issueVerifiedGrant(
            accountId = sealedBlob.accountId,
            action = action,
            assurance = NativeVaultStorageContractV1.AssuranceLevel.HARDWARE_BIOMETRIC_CRYPTO_OBJECT,
            nowMs = nowMs,
          )) {
            is NativeVaultStorageContractV1.Outcome.Denied -> onResult(grantOutcome)
            is NativeVaultStorageContractV1.Outcome.Success -> {
              onResult(operation(grantOutcome.value, unwrappedKey))
            }
          }
        } catch (_: Exception) {
          onResult(
            NativeVaultStorageContractV1.Outcome.Denied(
              NativeVaultStorageContractV1.ErrorCode.INVALID_AUTHORIZATION,
              "Hardware CryptoObject verification failed",
            ),
          )
        } finally {
          unwrappedKey?.fill(0)
        }
      },
    )
  }

  private fun authenticateCipher(
    activity: FragmentActivity,
    cipher: Cipher,
    title: String,
    subtitle: String,
    onCancelled: () -> Unit,
    onAuthenticated: (Cipher) -> Unit,
  ) {
    var settled = false
    val promptInfo = BiometricPrompt.PromptInfo.Builder()
      .setTitle(title)
      .setSubtitle(subtitle)
      .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
      .setNegativeButtonText("Cancelar")
      .build()
    val callback = object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
        if (settled) return
        settled = true
        onCancelled()
      }

      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        if (settled) return
        settled = true
        val returnedCipher = result.cryptoObject?.cipher
        if (returnedCipher !== cipher) {
          onCancelled()
          return
        }
        onAuthenticated(returnedCipher)
      }
    }
    val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
    prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
  }
}
