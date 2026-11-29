package com.negresco.finance.security

import java.security.KeyPairGenerator
import java.security.KeyPair
import java.security.Signature
import com.negresco.finance.security.SyntheticFinancialAuthorityVerdictLab as V
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

fun main() {
  val signer=KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
  val other=KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
  val expected=SyntheticFinancialAuthorityClaimLab("19400000-0000-4000-8000-000000000001",2,4,2,"ab".repeat(32))
  fun sign(c:SyntheticFinancialAuthorityClaimLab,n:ByteArray,k:KeyPair=signer):ByteArray =
    Signature.getInstance("Ed25519").run {
      initSign(k.private)
      update(SyntheticFinancialAuthorityChallengeLab.payloadFixtureOnly(c,n))
      sign()
    }
  fun session()=SyntheticFinancialAuthoritySessionLab(expected,signer.public)
  var checks=0
  fun verify(v:V,w:V) { check(v==w) { "M195 expected $w, got $v" };checks++ }
  val ok=V.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    val sig=sign(expected,n)
    verify(s.verifyOnceFixtureOnly(n,expected,sig),ok)
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_CONSUMED_OR_EXPIRED)
    check(s.challengeFixtureOnly()==null)
  }
  for(c in listOf(expected.copy(accountId="19400000-0000-4000-8000-000000000002"),
    expected.copy(generation=1),expected.copy(rowCount=5),expected.copy(operationCount=3),
    expected.copy(sha256="ac".repeat(32)))) {
    val s=session();val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,c,sign(c,n)),V.DENY_CLAIM_MISMATCH)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,sign(expected,n,other)),V.DENY_SIGNATURE)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    val sig=sign(expected,n);sig[0]=(sig[0].toInt() xor 1).toByte()
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_SIGNATURE)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    val old=session().challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,sign(expected,old)),V.DENY_SIGNATURE)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!;val sig=sign(expected,n)
    n[0]=(n[0].toInt() xor 1).toByte()
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_NONCE)
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_CONSUMED_OR_EXPIRED)
  }
  run {
    val s=SyntheticFinancialAuthoritySessionLab(expected,null);val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,sign(expected,n)),V.DENY_MISSING_PIN)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected.copy(rowCount=-1),ByteArray(64)),V.DENY_MALFORMED)
  }
  run {
    var clock=0L
    val s=SyntheticFinancialAuthoritySessionLab(expected,signer.public){clock}
    val n=s.challengeFixtureOnly()!!;val sig=sign(expected,n)
    clock=30_000_000_000L
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_CONSUMED_OR_EXPIRED)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!;val sig=sign(expected,n)
    val pool=Executors.newFixedThreadPool(8)
    try {
      val results=(1..8).map { pool.submit<V> { s.verifyOnceFixtureOnly(n,expected,sig) } }
        .map { it.get(10,TimeUnit.SECONDS) }
      check(results.count { it==ok }==1 && results.count { it==V.DENY_CONSUMED_OR_EXPIRED }==7)
      checks++
    } finally { pool.shutdownNow() }
  }
  run {
    var reads=0
    val s=SyntheticFinancialAuthoritySessionLab(expected,signer.public) {
      if(++reads>=4) 30_000_000_000L else 0L
    }
    val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,sign(expected,n)),V.DENY_CONSUMED_OR_EXPIRED)
  }
  run {
    var clock=0L
    val s=SyntheticFinancialAuthoritySessionLab(expected,signer.public){clock}
    val n=s.challengeFixtureOnly()!!;val sig=sign(expected,n)
    clock=30_000_000_000L
    check(s.challengeFixtureOnly()==null)
    clock=0L
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_CONSUMED_OR_EXPIRED)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    val otherDomain= SyntheticFinancialAuthorityChallengeLab.payloadFixtureOnly(expected,n)
    otherDomain[4]=(otherDomain[4].toInt() xor 1).toByte()
    val sig=Signature.getInstance("Ed25519").run {
      initSign(signer.private);update(otherDomain);sign()
    }
    verify(s.verifyOnceFixtureOnly(n,expected,sig),V.DENY_SIGNATURE)
  }
  run {
    val ec=KeyPairGenerator.getInstance("EC").also { it.initialize(256) }.generateKeyPair()
    val s=SyntheticFinancialAuthoritySessionLab(expected,ec.public)
    val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,sign(expected,n)),V.DENY_MISSING_PIN)
  }
  run {
    val s=session();val n=s.challengeFixtureOnly()!!
    verify(s.verifyOnceFixtureOnly(n,expected,ByteArray(63)),V.DENY_SIGNATURE)
  }
  check(checks==21)
  println("PASS (LAB): M195 $checks Ed25519 financial authority challenge scenarios, no live authority")
}
