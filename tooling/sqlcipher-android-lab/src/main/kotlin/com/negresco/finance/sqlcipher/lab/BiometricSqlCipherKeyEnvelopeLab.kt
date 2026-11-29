package com.negresco.finance.sqlcipher.lab

import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import com.negresco.finance.security.SqlCipherLabGuard
import java.util.concurrent.CancellationException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * In-memory SQLCipher passphrase envelope for disposable synthetic tests only.
 * No plaintext fallback, implicit key provisioning, persistent file or Expo API.
 * Each encrypt/decrypt needs the exact Cipher authenticated by CryptoObject.
 */
internal object BiometricSqlCipherKeyEnvelopeLab {
  private const val IV_BYTES = BiometricEnvelopeFrameLab.IV_BYTES
  private const val TAG_BYTES = BiometricEnvelopeFrameLab.TAG_BYTES
  internal class Unavailable : IllegalStateException("Synthetic biometric envelope unavailable")

  /** Reject bad length/version before asking for a biometric scan. */
  fun validateEnvelopeForLabOnly(envelope: ByteArray) {
    try {
      BiometricEnvelopeFrameLab.snapshot(envelope).close()
    } catch (_: Exception) {
      throw Unavailable()
    }
  }

  suspend fun wrapForLabOnly(activity: FragmentActivity, passphrase: ByteArray): ByteArray =
    withContext(Dispatchers.Main.immediate) {
      SqlCipherLabGuard.validateSyntheticPassphrase(passphrase)
      val temporary = passphrase.copyOf()
      try {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, BiometricCipherAuthorizationLab.existingKey())
        val iv = cipher.iv ?: throw Unavailable()
        if (iv.size != IV_BYTES) throw Unavailable()
        val approved = BiometricCipherAuthorizationLab.authorize(activity, cipher)
        if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
          throw Unavailable()
        approved.updateAAD(BiometricEnvelopeFrameLab.aad())
        val result = approved.doFinal(temporary)
        if (result.size != temporary.size + TAG_BYTES) throw Unavailable()
        BiometricEnvelopeFrameLab.encode(iv, result)
      } catch (c: CancellationException) {
        throw c
      } catch (_: Exception) {
        throw Unavailable()
      } finally {
        temporary.fill(0)
      }
    }

  suspend fun unwrapForLabOnly(activity: FragmentActivity, envelope: ByteArray): ByteArray {
    val snapshot = try {
      BiometricEnvelopeFrameLab.snapshot(envelope)
    } catch (_: Exception) {
      throw Unavailable()
    }
    try {
      return withContext(Dispatchers.Main.immediate) {
        var recovered: ByteArray? = null
        try {
          val cipher = Cipher.getInstance("AES/GCM/NoPadding")
          cipher.init(Cipher.DECRYPT_MODE, BiometricCipherAuthorizationLab.existingKey(),
            GCMParameterSpec(TAG_BYTES * 8, snapshot.iv()))
          val approved = BiometricCipherAuthorizationLab.authorize(activity, cipher)
          if (!activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))
            throw Unavailable()
          approved.updateAAD(BiometricEnvelopeFrameLab.aad())
          recovered = approved.doFinal(snapshot.body())
          SqlCipherLabGuard.validateSyntheticPassphrase(recovered)
          recovered
        } catch (c: CancellationException) {
          recovered?.fill(0)
          throw c
        } catch (_: Exception) {
          recovered?.fill(0)
          throw Unavailable()
        }
      }
    } finally {
      snapshot.close()
    }
  }
}
