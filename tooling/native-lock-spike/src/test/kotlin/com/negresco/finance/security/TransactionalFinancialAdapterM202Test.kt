package com.negresco.finance.security

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import com.negresco.finance.security.SyntheticFinancialEngineM200.*
import com.negresco.finance.security.TransactionalFinancialAdapterM202.Fault as DbFault

fun main(args: Array<String>) {
  fun income(id:String,cents:Long=7)=Entry(id,Kind.INCOME,cents)
  if(args.size==2) {
    val fixture=TransactionalFinancialAdapterM202.reopen(args[0])
    check(fixture.append(income(args[1])).status in setOf(Status.APPLIED,Status.REPLAY))
    return
  }
  check(args.isEmpty())
  var passed=0
  fun scenario(name:String,block:(TransactionalFinancialAdapterM202)->Unit) {
    val fixture=TransactionalFinancialAdapterM202.create()
    try { block(fixture);passed++;println("PASS: $name") }
    finally { fixture.destroyFixture() }
  }
  fun parallel(count:Int,action:(Int)->Status):List<Status> {
    val pool=Executors.newFixedThreadPool(8)
    return try {
      (1..count).map { i -> pool.submit<Status> { action(i) } }.map { it.get(30,TimeUnit.SECONDS) }
    } finally { pool.shutdownNow();check(pool.awaitTermination(30,TimeUnit.SECONDS)) }
  }
  scenario("empty database") { check(it.overview()==Overview(0,0));check(it.history().isEmpty()) }
  scenario("exact arithmetic and ordered receipts") {
    check(it.append(income("a",101)).receipt==Receipt(income("a",101),1,101))
    val expense=Entry("b",Kind.EXPENSE,110)
    check(it.append(expense).receipt==Receipt(expense,2,-9))
    check(it.overview()==Overview(-9,2));check(it.history().map { row->row.sequence }==listOf(1L,2L))
  }
  scenario("receipt uniqueness and conflicting replay") {
    val result=it.append(income("a"))
    check(it.append(income("a"))==Result(Status.REPLAY,result.receipt))
    check(it.append(income("a",8)).status==Status.CONFLICT)
    check(it.overview()==Overview(7,1))
  }
  scenario("rollback after both SQL writes") {
    it.append(income("a"))
    check(it.append(income("b"),DbFault.BEFORE_COMMIT)==Result(Status.INTERRUPTED))
    val reopened=TransactionalFinancialAdapterM202.reopen(it.fixtureName())
    check(reopened.overview()==Overview(7,1));check(reopened.recover("b").status==Status.MISSING)
    check(reopened.append(income("b")).receipt?.sequence==2L)
  }
  scenario("commit with lost reply") {
    check(it.append(income("a"),DbFault.AFTER_COMMIT)==Result(Status.INTERRUPTED))
    val reopened=TransactionalFinancialAdapterM202.reopen(it.fixtureName())
    check(reopened.recover("a")==Result(Status.REPLAY,Receipt(income("a"),1,7)))
    check(reopened.append(income("a")).status==Status.REPLAY);check(reopened.overview()==Overview(7,1))
  }
  scenario("independent JVM recovery") {
    val child=ProcessBuilder(java.nio.file.Path.of(System.getProperty("java.home"),"bin","java").toString(),
      "-cp",System.getProperty("java.class.path"),"com.negresco.finance.security.TransactionalFinancialAdapterM202TestKt",
      it.fixtureName(),"child").inheritIO().start()
    try { check(child.waitFor(30,TimeUnit.SECONDS));check(child.exitValue()==0) }
    finally { if(child.isAlive) child.destroyForcibly().waitFor(10,TimeUnit.SECONDS) }
    check(it.recover("child").receipt==Receipt(income("child"),1,7))
  }
  scenario("64 concurrent duplicate requests") {
    val results=parallel(64){ _->it.append(income("same")).status }
    check(results.count { s->s==Status.APPLIED }==1);check(results.count { s->s==Status.REPLAY }==63)
    check(it.overview()==Overview(7,1))
  }
  scenario("64 concurrent distinct requests") {
    check(parallel(64){ n->it.append(income("t-$n")).status }.all { s->s==Status.APPLIED })
    check(it.overview()==Overview(448,64));check(it.history().map { row->row.sequence }==(1L..64L).toList())
  }
  scenario("invalid and overflowing entries do not commit") {
    check(it.append(income("",1)).status==Status.INVALID);check(it.append(income("zero",0)).status==Status.INVALID)
    it.append(income("max",Long.MAX_VALUE));check(it.append(income("extra",1)).status==Status.OVERFLOW)
    check(it.overview()==Overview(Long.MAX_VALUE,1));check(it.recover("extra").status==Status.MISSING)
  }
  scenario("fixture isolation") {
    val other=TransactionalFinancialAdapterM202.create()
    try { it.append(income("a"));check(other.overview()==Overview(0,0));check(other.recover("a").status==Status.MISSING) }
    finally { other.destroyFixture() }
  }
  check(passed==10)
  println("M202: $passed/10 PostgreSQL scenarios passed")
}
