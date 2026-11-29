package com.negresco.finance.sqlcipher.lab

import com.negresco.finance.security.SqlCipherLabGuard

/** Format-only, isolated laboratory. No key, prompt, database or authority. */
internal object BiometricEnvelopeFrameLab {
  private val MAGIC = byteArrayOf(0x4e, 0x42, 0x4b, 0x57, 0x01)
  private const val DOMAIN = "negresco.finance.sqlcipher.biometric-envelope.lab.v1"
  const val IV_BYTES = 12
  const val TAG_BYTES = 16
  private const val BODY_BYTES = SqlCipherLabGuard.SYNTHETIC_PASSPHRASE_BYTES + TAG_BYTES
  private val LENGTH = MAGIC.size + IV_BYTES + BODY_BYTES

  fun aad(): ByteArray = DOMAIN.toByteArray(Charsets.US_ASCII)

  fun encode(iv: ByteArray, body: ByteArray): ByteArray {
    require(iv.size == IV_BYTES && body.size == BODY_BYTES)
    return MAGIC + iv + body
  }

  /** Own a single immutable-by-interface copy across a suspended prompt. */
  internal class Snapshot internal constructor(private val owned: ByteArray) : AutoCloseable {
    private var closed = false
    @Synchronized fun iv(): ByteArray {
      check(!closed)
      return owned.copyOfRange(MAGIC.size, MAGIC.size + IV_BYTES)
    }
    @Synchronized fun body(): ByteArray {
      check(!closed)
      return owned.copyOfRange(MAGIC.size + IV_BYTES, LENGTH)
    }
    @Synchronized override fun close() {
      owned.fill(0)
      closed = true
    }
  }

  fun snapshot(input: ByteArray): Snapshot {
    require(input.size == LENGTH)
    val owned = input.copyOf()
    if (!MAGIC.indices.all { owned[it] == MAGIC[it] }) {
      owned.fill(0)
      throw IllegalArgumentException("Invalid synthetic envelope")
    }
    return Snapshot(owned)
  }
}
