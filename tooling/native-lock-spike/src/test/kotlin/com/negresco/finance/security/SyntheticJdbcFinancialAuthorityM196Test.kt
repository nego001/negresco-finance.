package com.negresco.finance.security

import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.sql.Connection
import java.sql.DriverManager
import java.sql.SQLException
import java.util.UUID
import com.negresco.finance.security.SyntheticFinancialAuthorityVerdictLab as V

/** CI-only JDBC transport and ephemeral signer. Not a service or trust anchor. */
private class FinancialAuthorityJdbcFixture(private val signer: KeyPair) {
  private val url = requireNotNull(System.getenv("NEGRESCO_LAB_PG_URL"))
  init { require(url=="jdbc:postgresql://localhost:5432/negresco_sec05c_lab") }
  private fun connect(): Connection = DriverManager.getConnection(url,
    System.getenv("PGUSER") ?: "postgres",requireNotNull(System.getenv("PGPASSWORD")))
  data class Response(val claim:SyntheticFinancialAuthorityClaimLab,val nonce:ByteArray,val signature:ByteArray)
  fun seed(claim:SyntheticFinancialAuthorityClaimLab) {
    require(claim.valid() && claim.generation==0L && claim.rowCount==0 && claim.operationCount==0)
    connect().use { db ->
      db.prepareStatement("""INSERT INTO negresco_m194_checkpoint_lab.heads
        (account_id,generation,row_count,operation_count,digest) VALUES (?,0,0,0,decode(?,'hex'))""").use { ps ->
        ps.setObject(1,UUID.fromString(claim.accountId));ps.setString(2,claim.sha256)
        check(ps.executeUpdate()==1)
      }
    }
  }
  fun advance(before:SyntheticFinancialAuthorityClaimLab,after:SyntheticFinancialAuthorityClaimLab,
    operation:UUID,loseReply:Boolean=false):String? {
    require(before.valid() && after.valid() && before.accountId==after.accountId && after.generation==before.generation+1)
    val result=connect().use { db ->
      check(db.autoCommit)
      db.prepareStatement("""SELECT negresco_m194_checkpoint_lab.advance_fixture_only(
        ?,?,?,decode(?,'hex'),?,?,decode(?,'hex'))""").use { ps ->
        ps.setObject(1,UUID.fromString(before.accountId));ps.setObject(2,operation)
        ps.setLong(3,before.generation);ps.setString(4,before.sha256)
        ps.setInt(5,after.rowCount);ps.setInt(6,after.operationCount);ps.setString(7,after.sha256)
        ps.executeQuery().use { rs -> check(rs.next());val result=rs.getString(1);check(!rs.next());result }
      }
    }
    return if(loseReply) null else result
  }
  fun current(account:String):SyntheticFinancialAuthorityClaimLab? = connect().use { db ->
    db.prepareStatement("""SELECT generation,row_count,operation_count,encode(digest,'hex')
      FROM negresco_m194_checkpoint_lab.heads WHERE account_id=?""").use { ps ->
      ps.setObject(1,UUID.fromString(account))
      ps.executeQuery().use { rs ->
        if(!rs.next()) null else {
          val claim=SyntheticFinancialAuthorityClaimLab(account,rs.getLong(1),rs.getInt(2),rs.getInt(3),rs.getString(4))
          check(claim.valid() && !rs.next());claim
        }
      }
    }
  }
  fun signedCurrent(account:String,nonce:ByteArray):Response? {
    require(nonce.size==32)
    val owned=nonce.copyOf()
    val claim=current(account) ?: return null
    val signature=Signature.getInstance("Ed25519").run {
      initSign(signer.private)
      update(SyntheticFinancialAuthorityChallengeLab.payloadFixtureOnly(claim,owned))
      sign()
    }
    return Response(claim,owned,signature)
  }
}

private enum class Reconciliation {
  MATCH_SIGNED_FIXTURE_ONLY, HOLD_UNAVAILABLE, DENY_RESPONSE
}
private fun reconcile(expected:SyntheticFinancialAuthorityClaimLab,signer:KeyPair,
  read:(String,ByteArray)->FinancialAuthorityJdbcFixture.Response?):Reconciliation {
  val session=SyntheticFinancialAuthoritySessionLab(expected,signer.public)
  val nonce=session.challengeFixtureOnly() ?: return Reconciliation.DENY_RESPONSE
  val response=try { read(expected.accountId,nonce) } catch(_:SQLException) {
    return Reconciliation.HOLD_UNAVAILABLE
  } ?: return Reconciliation.HOLD_UNAVAILABLE
  val result=session.verifyOnceFixtureOnly(response.nonce,response.claim,response.signature)
  return if(result==V.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY)
    Reconciliation.MATCH_SIGNED_FIXTURE_ONLY else Reconciliation.DENY_RESPONSE
}
fun main() {
  val key=KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
  val lab=FinancialAuthorityJdbcFixture(key)
  val account=UUID.randomUUID().toString()
  val initial=SyntheticFinancialAuthorityClaimLab(account,0,0,0,"00".repeat(32))
  val first=initial.copy(generation=1,rowCount=1,operationCount=1,sha256="11".repeat(32))
  val second=first.copy(generation=2,rowCount=2,operationCount=2,sha256="22".repeat(32))
  val op=UUID.randomUUID()
  var checks=0
  fun verify(ok:Boolean) { check(ok) { "M196 scenario ${checks+1} failed" };checks++ }
  lab.seed(initial)
  verify(reconcile(initial,key,lab::signedCurrent)==Reconciliation.MATCH_SIGNED_FIXTURE_ONLY)
  verify(lab.advance(initial,first,op,loseReply=true)==null)
  verify(reconcile(first,key,lab::signedCurrent)==Reconciliation.MATCH_SIGNED_FIXTURE_ONLY)
  verify(lab.advance(initial,first,op)=="ALREADY_RECORDED_NO_GRANT")
  verify(reconcile(initial,key,lab::signedCurrent)==Reconciliation.DENY_RESPONSE)
  val oldSession=SyntheticFinancialAuthoritySessionLab(first,key.public)
  val old=checkNotNull(lab.signedCurrent(account,oldSession.challengeFixtureOnly()!!))
  verify(lab.advance(first,second,UUID.randomUUID())=="RECORDED_FIXTURE_ONLY")
  verify(reconcile(second,key,lab::signedCurrent)==Reconciliation.MATCH_SIGNED_FIXTURE_ONLY)
  verify(lab.advance(initial,first,op)=="ALREADY_RECORDED_NO_GRANT")
  verify(reconcile(first,key,lab::signedCurrent)==Reconciliation.DENY_RESPONSE)
  verify(reconcile(first,key){_,_->old}==Reconciliation.DENY_RESPONSE)
  verify(reconcile(second,key){a,n->
    val r=checkNotNull(lab.signedCurrent(a,n));r.signature[0]=(r.signature[0].toInt() xor 1).toByte();r
  }==Reconciliation.DENY_RESPONSE)
  verify(reconcile(second.copy(accountId=UUID.randomUUID().toString()),key,lab::signedCurrent)==Reconciliation.HOLD_UNAVAILABLE)
  verify(reconcile(second,key){_,_->throw SQLException("synthetic unavailable")}==Reconciliation.HOLD_UNAVAILABLE)
  // Signed old response with still-live original challenge is valid as a signature
  // even after a new DB commit: demonstrates the TOCTOU boundary, not permission.
  verify(oldSession.verifyOnceFixtureOnly(old.nonce,old.claim,old.signature)==V.VERIFIED_SIGNATURE_FIXTURE_ONLY_NOT_LIVE_AUTHORITY)
  verify(lab.current(account)==second)
  check(checks==15)
  println("PASS (LAB): M196 $checks PostgreSQL-to-Ed25519 reconciliation checks, no live authority")
}
