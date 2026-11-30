package com.negresco.finance.security

import com.negresco.finance.security.SecureStorageProvisioningM210 as P
import com.negresco.finance.security.SecureStorageProvisioningM210.Intent as I
import com.negresco.finance.security.SecureStorageProvisioningM210.Marker as M
import com.negresco.finance.security.SecureStorageProvisioningM210.Key as K
import com.negresco.finance.security.SecureStorageProvisioningM210.Artifact as A
import com.negresco.finance.security.SecureStorageProvisioningM210.Decision as D

fun main() {
  val empty=P.Observation(M.ABSENT,K.ABSENT,A.ABSENT,A.ABSENT)
  val pending=empty.copy(marker=M.PENDING)
  val keyed=pending.copy(key=K.PRESENT)
  val wrapped=keyed.copy(envelope=A.PRESENT)
  val stored=wrapped.copy(database=A.PRESENT)
  val ready=stored.copy(marker=M.READY)
  var scenarios=0
  fun scenario(name:String, body:()->Unit) { body();scenarios++;println("PASS: $name") }
  scenario("only explicit enrollment proposes pending marker") {
    for(i in I.entries) check(P.evaluate(i,empty)==if(i==I.EXPLICIT_ENROLL)D.PLAN_WRITE_PENDING_MARKER else D.HOLD_EMPTY)
  }
  scenario("explicit resume follows ordered crash boundaries") {
    check(P.evaluate(I.RESUME_PENDING,pending)==D.PLAN_CREATE_KEY)
    check(P.evaluate(I.RESUME_PENDING,keyed)==D.PLAN_CREATE_ENVELOPE)
    check(P.evaluate(I.RESUME_PENDING,wrapped)==D.PLAN_CREATE_DATABASE)
    check(P.evaluate(I.RESUME_PENDING,stored)==D.PLAN_VERIFY_AND_FINALIZE)
  }
  scenario("inspection and open never resume an incomplete enrollment") {
    for(o in listOf(pending,keyed,wrapped,stored)) for(i in I.entries.filter{it!=I.RESUME_PENDING})
      check(P.evaluate(i,o)==D.HOLD_PENDING)
  }
  scenario("ready storage opens only through verification plan") {
    for(i in I.entries) check(P.evaluate(i,ready)==if(i==I.OPEN_EXISTING) D.PLAN_VERIFY_EXISTING else D.HOLD_EXISTING)
  }
  scenario("lost or invalidated key never regenerates existing data") {
    for(o in listOf(ready.copy(key=K.ABSENT),stored.copy(key=K.ABSENT),
      wrapped.copy(key=K.ABSENT),ready.copy(key=K.INVALIDATED)))
      for(i in I.entries) check(P.evaluate(i,o)==D.HOLD_KEY_LOSS)
  }
  scenario("orphan key envelope database and sidecars refuse enrollment") {
    for(o in listOf(empty.copy(key=K.PRESENT),empty.copy(envelope=A.PRESENT),
      empty.copy(database=A.PRESENT),empty.copy(sidecarsPresent=true)))
      for(i in I.entries) check(P.evaluate(i,o)==D.HOLD_ORPHANED_ARTIFACT)
  }
  scenario("unsafe unknown or malformed evidence refuses all intents") {
    for(o in listOf(ready.copy(marker=M.INVALID),ready.copy(key=K.UNKNOWN),
      ready.copy(envelope=A.INVALID),ready.copy(database=A.INVALID)))
      for(i in I.entries) check(P.evaluate(i,o)==D.HOLD_UNSAFE_OR_UNKNOWN)
  }
  scenario("inconsistent ordering and incomplete ready marker hold") {
    for(o in listOf(keyed.copy(database=A.PRESENT),ready.copy(database=A.ABSENT),
      ready.copy(envelope=A.ABSENT))) for(i in I.entries)
      check(P.evaluate(i,o)==D.HOLD_INCONSISTENT)
  }
  scenario("sidecar without database holds; sidecars with database need verification") {
    check(P.evaluate(I.RESUME_PENDING,wrapped.copy(sidecarsPresent=true))==D.HOLD_ORPHANED_ARTIFACT)
    check(P.evaluate(I.OPEN_EXISTING,ready.copy(sidecarsPresent=true))==D.PLAN_VERIFY_EXISTING)
  }
  scenario("exhaustive observation and intent matrix") {
    var count=0
    for(m in M.entries)for(k in K.entries)for(e in A.entries)for(d in A.entries)
      for(s in listOf(false,true))for(i in I.entries) {
        val o=P.Observation(m,k,e,d,s)
        val decision=P.evaluate(i,o)
        check(decision==P.evaluate(i,o))
        when(decision) {
          D.PLAN_WRITE_PENDING_MARKER -> check(i==I.EXPLICIT_ENROLL && o==empty)
          D.PLAN_CREATE_KEY -> check(i==I.RESUME_PENDING && o==pending)
          D.PLAN_CREATE_ENVELOPE -> check(i==I.RESUME_PENDING && o==keyed)
          D.PLAN_CREATE_DATABASE -> check(i==I.RESUME_PENDING && o==wrapped)
          D.PLAN_VERIFY_AND_FINALIZE -> check(i==I.RESUME_PENDING && o.copy(sidecarsPresent=false)==stored)
          D.PLAN_VERIFY_EXISTING -> check(i==I.OPEN_EXISTING && o.copy(sidecarsPresent=false)==ready)
          else -> check(decision.name.startsWith("HOLD_"))
        }
        if(i==I.INSPECT || i==I.RECOVER_KEY) check(decision.name.startsWith("HOLD_"))
        count++
      }
    check(count==1440)
    println("M210: $count observation/intent combinations checked")
  }
  check(scenarios==10)
  println("M210: $scenarios/10 provisioning policy scenarios passed; no I/O or grants")
}
