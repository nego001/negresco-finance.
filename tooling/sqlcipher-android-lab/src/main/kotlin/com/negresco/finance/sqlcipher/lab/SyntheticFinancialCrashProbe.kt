package com.negresco.finance.sqlcipher.lab

import android.app.Application
import android.content.Context
import android.os.Process
import java.io.File
import java.io.FileOutputStream

/** Fixed synthetic crash fixture; never accepts IPC-supplied key, path or payload. */
internal class SyntheticFinancialCrashProbe private constructor(
  private val point: Point, private val witness: File
) {
  enum class Point { BEFORE_COMMIT, AFTER_COMMIT }
  private val pending = File(witness.parentFile,WITNESS_PENDING_FILE)
  private val ack = File(witness.parentFile,ACK_FILE)
  fun assertIsolated() {
    check(Application.getProcessName().endsWith(":sqlcipher_crash_test"))
    check(!witness.exists() && !pending.exists() && !ack.exists())
  }
  fun reach(candidate: Point) {
    if (point != candidate) return
    assertIsolated()
    check(pending.createNewFile())
    FileOutputStream(pending).use {
      it.write(("${candidate.name}:${Process.myPid()}").toByteArray(Charsets.US_ASCII))
      it.fd.sync()
    }
    check(pending.renameTo(witness))
    // The instrumentation must return from Binder and observe this exact
    // live PID at the boundary before permitting self-termination.
    val deadline = android.os.SystemClock.elapsedRealtime() + 15_000L
    while (!ack.isFile && android.os.SystemClock.elapsedRealtime() < deadline) {
      Thread.sleep(50L)
    }
    check(ack.isFile) { "Instrumentation did not acknowledge the live boundary" }
    Process.killProcess(Process.myPid())
    Thread.sleep(5000L)
    error("Financial crash fixture did not terminate")
  }
  companion object {
    const val WITNESS_FILE = "negresco_financial_crash_witness_test_only"
    const val WITNESS_PENDING_FILE = "negresco_financial_crash_witness_pending_test_only"
    const val ACK_FILE = "negresco_financial_crash_ack_test_only"
    const val OPERATION_ID = "00000000-0000-4000-8000-000000000190"
    fun forIsolatedProcess(context: Context, point: Point): SyntheticFinancialCrashProbe =
      SyntheticFinancialCrashProbe(point, File(context.noBackupFilesDir,WITNESS_FILE)).also { it.assertIsolated() }
    fun batch() = listOf(
      SyntheticFinancialLedger.Entry(2,30,SyntheticFinancialLedger.Category.FOOD),
      SyntheticFinancialLedger.Entry(3,20,SyntheticFinancialLedger.Category.TRANSPORT))
  }
}
