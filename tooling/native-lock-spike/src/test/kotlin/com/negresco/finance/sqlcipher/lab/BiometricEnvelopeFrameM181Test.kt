package com.negresco.finance.sqlcipher.lab

import javax.crypto.Cipher
import javax.crypto.AEADBadTagException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.security.SecureRandom

private fun newKey(): SecretKey = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
private fun seal(key: SecretKey, plain: ByteArray): ByteArray {
  val c = Cipher.getInstance("AES/GCM/NoPadding")
  c.init(Cipher.ENCRYPT_MODE,key)
  c.updateAAD(BiometricEnvelopeFrameLab.aad())
  return BiometricEnvelopeFrameLab.encode(c.iv,c.doFinal(plain))
}
private fun open(key: SecretKey, snapshot: BiometricEnvelopeFrameLab.Snapshot, aad: ByteArray = BiometricEnvelopeFrameLab.aad()): ByteArray {
  val c = Cipher.getInstance("AES/GCM/NoPadding")
  c.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,snapshot.iv()))
  c.updateAAD(aad)
  return c.doFinal(snapshot.body())
}
private fun denied(block: () -> Unit) {
  check(runCatching(block).exceptionOrNull() is AEADBadTagException)
}
fun main() {
  val key = newKey()
  val plain = ByteArray(32).also { SecureRandom().nextBytes(it) }
  val envelope = seal(key,plain)
  var passed = 0
  fun scenario(name: String, body: () -> Unit) {
    body()
    passed++
    println("PASS (LAB): M181 "+name)
  }
  try {
    scenario("roundtrip-real-gcm") {
      check(envelope.size == 65)
      BiometricEnvelopeFrameLab.snapshot(envelope).use { s ->
        val recovered = open(key,s)
        try { check(recovered.contentEquals(plain)) } finally { recovered.fill(0) }
      }
    }
    scenario("input-mutation-after-snapshot") {
      val input = envelope.copyOf()
      BiometricEnvelopeFrameLab.snapshot(input).use { s ->
        input.fill(0)
        val recovered = open(key,s)
        try { check(recovered.contentEquals(plain)) } finally { recovered.fill(0) }
      }
    }
    scenario("returned-slices-are-not-owned-state") {
      BiometricEnvelopeFrameLab.snapshot(envelope).use { s ->
        s.iv().fill(0); s.body().fill(0); BiometricEnvelopeFrameLab.aad().fill(0)
        val recovered = open(key,s)
        try { check(recovered.contentEquals(plain)) } finally { recovered.fill(0) }
      }
    }
    scenario("closed-snapshot-denies-reads") {
      val s = BiometricEnvelopeFrameLab.snapshot(envelope)
      s.close(); s.close()
      check(runCatching { s.iv() }.isFailure && runCatching { s.body() }.isFailure)
    }
    scenario("invalid-length-and-version") {
      for (bad in listOf(envelope.copyOf(64),envelope.copyOf(66),envelope.copyOf().also { it[4]=2 })) {
        check(runCatching { BiometricEnvelopeFrameLab.snapshot(bad) }.isFailure)
      }
      check(runCatching { BiometricEnvelopeFrameLab.encode(ByteArray(11),ByteArray(48)) }.isFailure)
    }
    scenario("tampered-iv-ciphertext-tag-rejected") {
      for (offset in listOf(5,17,64)) {
        val bad = envelope.copyOf().also { it[offset]=(it[offset].toInt() xor 1).toByte() }
        BiometricEnvelopeFrameLab.snapshot(bad).use { s -> denied { open(key,s) } }
      }
    }
    scenario("wrong-key-rejected") {
      BiometricEnvelopeFrameLab.snapshot(envelope).use { s -> denied { open(newKey(),s) } }
    }
    scenario("wrong-domain-rejected") {
      BiometricEnvelopeFrameLab.snapshot(envelope).use { s -> denied { open(key,s,byteArrayOf(1)) } }
    }
    scenario("fresh-encryptions-have-distinct-iv") {
      BiometricEnvelopeFrameLab.snapshot(seal(key,plain)).use { a ->
        BiometricEnvelopeFrameLab.snapshot(seal(key,plain)).use { b ->
          check(!a.iv().contentEquals(b.iv()))
        }
      }
    }
  } finally {
    plain.fill(0)
  }
  check(passed == 9)
  println("PASS (LAB): M181 actual envelope frame 9/9 AES-GCM scenarios")
}
