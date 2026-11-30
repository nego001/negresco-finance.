package com.negresco.finance.security

import android.content.Context
import java.io.File
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.StandardCopyOption
import java.nio.file.StandardOpenOption
import java.security.SecureRandom
import javax.crypto.Cipher
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Disposable synthetic values only. Explicit creation, existing-only reopening.
 * A ready envelope is published last; incomplete state is never repaired.
 * No claims of power-loss durability or independent rollback protection.
 */
internal class SyntheticDebugPersistentLedger(context: Context) {
  enum class State { ABSENT, READY, HOLD }
  companion object {
    const val ROOT = "negresco_debug_persistent_finance_v1"
    const val ALIAS = "negresco_debug_persistent_finance_key_v1"
    val aad: ByteArray get() = "negresco.debug.finance.saved.v1".toByteArray(Charsets.US_ASCII)
  }
  private val parent = context.applicationContext.noBackupFilesDir.canonicalFile
  private val root = File(parent, ROOT)
  private val db = File(root, "ledger.db")
  private val frame = File(root, "wrapped.ready")
  private val pending = File(root, "wrapped.pending")
  private val lock = File(root, "exclusive.lock")
  private fun exists(file: File) = Files.exists(file.toPath(), LinkOption.NOFOLLOW_LINKS)
  private fun safe(file: File): Boolean = !Files.isSymbolicLink(file.toPath()) &&
    file.canonicalFile.parentFile == root.canonicalFile
  private fun safeRoot(): Boolean = root.isDirectory && !Files.isSymbolicLink(root.toPath()) &&
    root.canonicalFile.parentFile == parent &&
    listOf(db, frame, pending, lock, File(root,"ledger.db-wal"), File(root,"ledger.db-shm"),
      File(root,"ledger.db-journal")).all(::safe)
  fun state(): State {
    if (!exists(root)) return State.ABSENT
    return if (safeRoot() && lock.isFile && db.isFile && db.length() >= 16 &&
      frame.isFile && frame.length() == 60L && !exists(pending)) State.READY else State.HOLD
  }
  private fun <T> locked(work: () -> T): T {
    check(safeRoot() && lock.isFile)
    return FileChannel.open(lock.toPath(), StandardOpenOption.WRITE).use { c ->
      val held = c.tryLock() ?: error("saved demo busy")
      held.use { check(safeRoot()); work() }
    }
  }
  private fun verify(database: SQLiteDatabase) {
    database.rawQuery("PRAGMA cipher_version", null).use {
      check(it.moveToFirst() && !it.getString(0).isNullOrBlank())
    }
    database.rawQuery("PRAGMA cipher_integrity_check", null).use { check(!it.moveToFirst()) }
    database.rawQuery("PRAGMA integrity_check", null).use {
      check(it.moveToFirst() && it.getString(0) == "ok" && !it.moveToNext())
    }
  }
  fun provision(authenticatedEncryptor: Cipher, selection: Set<SyntheticDebugFinancialLedger.Preset>) {
    val chosen = selection.toSet()
    check(state() == State.ABSENT)
    val secret = ByteArray(32).also { SecureRandom().nextBytes(it) }
    try {
      val iv = authenticatedEncryptor.iv.copyOf()
      check(iv.size == 12)
      val wrapped = authenticatedEncryptor.doFinal(secret)
      check(wrapped.size == 48)
      // A successful authenticated crypto operation precedes any DB creation.
      check(root.mkdir())
      check(safeRoot() && lock.createNewFile())
      locked {
        check(root.list()?.toSet() == setOf(lock.name))
        check(db.createNewFile())
        System.loadLibrary("sqlcipher")
        SQLiteDatabase.openDatabase(db.absolutePath, secret, null,
          SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY, null).use {
          SyntheticDebugFinancialLedger.createDemo(it)
          SyntheticFinancialSchema.initialize(it)
          if (chosen.isNotEmpty()) SyntheticDebugFinancialLedger.appendPresets(it, chosen)
          verify(it)
          SyntheticDebugFinancialLedger.readDemo(it, chosen)
        }
        val bytes = iv + wrapped
        FileChannel.open(pending.toPath(), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use { c ->
          val buffer = ByteBuffer.wrap(bytes)
          while (buffer.hasRemaining()) c.write(buffer)
          c.force(true)
        }
        Files.move(pending.toPath(), frame.toPath(), StandardCopyOption.ATOMIC_MOVE)
      }
    } finally { secret.fill(0) }
  }
  private fun signedCents(value: Long): String = if (value < 0)
    "- " + SyntheticDebugFinancialLedger.formatCents(Math.negateExact(value))
    else SyntheticDebugFinancialLedger.formatCents(value)

  private fun combinedSummary(base: SyntheticDebugFinancialLedger.Overview,
    custom: SyntheticCustomEntryLedger.Snapshot): String {
    val income = Math.addExact(base.income, custom.income)
    val expense = Math.addExact(base.expense, custom.expense)
    val baseRows = base.entries.joinToString("\n") { e ->
      e.category.label + ": " + signedCents(if (e.category == SyntheticDebugFinancialLedger.Category.SALARY) e.cents else -e.cents)
    }
    val customRows = custom.rows.takeLast(30).joinToString("\n") { row ->
      val e = row.entry
      e.date.toString() + " · " + e.category.name + " · " + e.description + ": " +
        signedCents(if (e.category == SyntheticEntryDraft.Category.SALARY) e.cents else -e.cents)
    }
    return "DEMONSTRAÇÃO FICTÍCIA\nReceitas: " + signedCents(income) +
      "\nDespesas: " + signedCents(expense) + "\nSaldo: " + signedCents(Math.subtractExact(income, expense)) +
      "\nHistórico predefinido:\n" + baseRows +
      "\nHistórico personalizado (" + custom.rows.size + " registros; até 30 exibidos):\n" + customRows
  }

  fun envelope(): ByteArray = locked {
    check(state() == State.READY)
    frame.readBytes().also { check(it.size == 60) }
  }
  fun reopen(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray): String =
    accessSaved(authenticatedDecryptor, expectedEnvelope, emptySet())

  fun append(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    selection: Set<SyntheticDebugFinancialLedger.Preset>): String {
    val chosen = selection.toSet()
    require(chosen.isNotEmpty())
    return accessSaved(authenticatedDecryptor, expectedEnvelope, chosen)
  }

  fun appendCustom(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    pending: SyntheticCustomEntryAttempt.Pending): String =
    accessSaved(authenticatedDecryptor, expectedEnvelope, emptySet(), pending)

  data class SearchSnapshot(val result:SyntheticCustomEntrySearch.Result,val pending:Boolean)

  fun searchCustom(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    filter: SyntheticCustomEntrySearch.Filter): String {
    val snapshot=searchSnapshot(authenticatedDecryptor,expectedEnvelope,filter)
    val result=SyntheticCustomEntrySearch.summary(snapshot.result)
    return if(snapshot.pending) "Operação pendente: use Recuperar operação com biometria.\n\n"+result else result
  }

  fun searchSnapshot(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    filter:SyntheticCustomEntrySearch.Filter):SearchSnapshot =
    withSaved(authenticatedDecryptor,expectedEnvelope,false) { database ->
      SyntheticDebugFinancialLedger.readSavedDemo(database)
      val active=SyntheticCustomEntryChanges.read(database).active
      val status=SyntheticCustomOperationRecovery.read(database)
      SearchSnapshot(SyntheticCustomEntrySearch.search(active,filter),
        status?.phase==SyntheticCustomOperationRecovery.Phase.PENDING)
    }

  fun changeCustom(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    change: SyntheticCustomEntryChanges.Change): String =
    accessSaved(authenticatedDecryptor, expectedEnvelope, emptySet(), change = change)

  fun inspectOperations(authenticatedDecryptor:Cipher,expectedEnvelope:ByteArray,
    requests:List<SyntheticCustomOperationRecovery.Request>):List<SyntheticCustomOperationRecovery.Inspection> =
    withSaved(authenticatedDecryptor,expectedEnvelope,false) { database ->
      require(requests.size in 1..2 && requests.map { it.id }.toSet().size==requests.size)
      SyntheticDebugFinancialLedger.readSavedDemo(database)
      SyntheticCustomEntryChanges.read(database)
      requests.map { SyntheticCustomOperationRecovery.inspect(database,it) }
    }

  data class RecoverySnapshot(val receipt:SyntheticCustomOperationRecovery.Record?,val summary:String)

  fun recoverCustom(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray): String =
    recoverSnapshot(authenticatedDecryptor,expectedEnvelope).summary

  fun recoverSnapshot(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray): RecoverySnapshot =
    withSaved(authenticatedDecryptor,expectedEnvelope,true) { database ->
      val (overview,selected)=SyntheticDebugFinancialLedger.readSavedDemo(database)
      SyntheticCustomEntryChanges.read(database)
      val receipt=SyntheticCustomOperationRecovery.recover(database)
      val active=SyntheticCustomEntryChanges.read(database).active
      val summary=if(active.rows.isEmpty()) SyntheticDebugFinancialLedger.summary(overview,selected)
        else combinedSummary(overview,active)
      RecoverySnapshot(receipt,(if(receipt==null) "Nenhuma operação personalizada registrada para recuperação."
        else "Operação conferida: "+receipt.request.kind.name+" · "+receipt.request.id)+"\n\n"+summary)
    }

  data class DashboardSnapshot(val report:SyntheticFinancialDashboard.Report,val pending:Boolean,
    val insights:SyntheticFinancialInsights.Report?=null)

  fun dashboard(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    month: java.time.YearMonth): String {
    val snapshot=dashboardSnapshot(authenticatedDecryptor,expectedEnvelope,month)
    val result=SyntheticFinancialDashboard.summary(snapshot.report)
    return if(snapshot.pending) "Operação pendente: use Recuperar operação com biometria.\n\n"+result else result
  }

  fun dashboardSnapshot(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    month: java.time.YearMonth): DashboardSnapshot =
    withSaved(authenticatedDecryptor,expectedEnvelope,false) { database ->
      val (base,_) = SyntheticDebugFinancialLedger.readSavedDemo(database)
      val active = SyntheticCustomEntryChanges.read(database).active
      val status = SyntheticCustomOperationRecovery.read(database)
      val pending=status?.phase == SyntheticCustomOperationRecovery.Phase.PENDING
      DashboardSnapshot(SyntheticFinancialDashboard.build(base,active,month),pending,
        if(pending) null else SyntheticFinancialInsights.build(active,month))
    }

  fun periodReport(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    period:SyntheticFinancialPeriodReport.Period):String =
    withSaved(authenticatedDecryptor,expectedEnvelope,false) { database ->
      val (base,_) = SyntheticDebugFinancialLedger.readSavedDemo(database)
      val active = SyntheticCustomEntryChanges.read(database).active
      val status = SyntheticCustomOperationRecovery.read(database)
      val summary = SyntheticFinancialPeriodReport.summary(SyntheticFinancialPeriodReport.build(base,active,period))
      if(status?.phase == SyntheticCustomOperationRecovery.Phase.PENDING)
        "Operação pendente: confira a recuperação antes de usar este relatório.\n\n"+summary
      else summary
    }

  fun periodPdf(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    period:SyntheticFinancialPeriodReport.Period):ByteArray =
    withSaved(authenticatedDecryptor,expectedEnvelope,false) { database ->
      val (base,_) = SyntheticDebugFinancialLedger.readSavedDemo(database)
      val active = SyntheticCustomEntryChanges.read(database).active
      val status = SyntheticCustomOperationRecovery.read(database)
      check(status?.phase != SyntheticCustomOperationRecovery.Phase.PENDING) {
        "recover pending operation before export"
      }
      SyntheticFinancialReportPdf.render(SyntheticFinancialPeriodReport.build(base,active,period))
    }

  private fun <T> withSaved(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    writable:Boolean, work:(SQLiteDatabase)->T): T = locked {
    check(state() == State.READY && expectedEnvelope.size == 60)
    val current = frame.readBytes()
    check(java.security.MessageDigest.isEqual(current, expectedEnvelope))
    val secret = authenticatedDecryptor.doFinal(current.copyOfRange(12,60))
    try {
      check(secret.size == 32)
      System.loadLibrary("sqlcipher")
      val flags = if (writable) SQLiteDatabase.OPEN_READWRITE else SQLiteDatabase.OPEN_READONLY
      SQLiteDatabase.openDatabase(db.absolutePath, secret, null, flags, null).use {
        verify(it)
        SyntheticFinancialSchema.verify(it)
        work(it)
      }
    } finally { secret.fill(0) }
  }

  private fun accessSaved(authenticatedDecryptor: Cipher, expectedEnvelope: ByteArray,
    chosen: Set<SyntheticDebugFinancialLedger.Preset>,
    custom: SyntheticCustomEntryAttempt.Pending? = null,
    search: SyntheticCustomEntrySearch.Filter? = null,
    change: SyntheticCustomEntryChanges.Change? = null,
    recover: Boolean = false): String {
    check(listOf(chosen.isNotEmpty(),custom != null,search != null,change != null,recover).count { it } <= 1)
    return withSaved(authenticatedDecryptor,expectedEnvelope,
      chosen.isNotEmpty() || custom != null || change != null || recover) {
        SyntheticDebugFinancialLedger.readSavedDemo(it)
        SyntheticCustomEntryChanges.read(it)
        val previous = SyntheticCustomOperationRecovery.read(it)
        if (chosen.isNotEmpty()) {
          check(previous?.phase != SyntheticCustomOperationRecovery.Phase.PENDING)
          SyntheticDebugFinancialLedger.appendSavedPresets(it, chosen)
        }
        if (custom != null) SyntheticCustomOperationRecovery.execute(it,SyntheticCustomOperationRecovery.creation(custom))
        if (change != null) SyntheticCustomOperationRecovery.execute(it,SyntheticCustomOperationRecovery.correction(change))
        val recovered = if (recover) SyntheticCustomOperationRecovery.recover(it) else null
        val (overview, selected) = SyntheticDebugFinancialLedger.readSavedDemo(it)
        val added = SyntheticCustomEntryChanges.read(it).active
        val result = if (search != null) SyntheticCustomEntrySearch.summary(SyntheticCustomEntrySearch.search(added, search))
        else if (added.rows.isEmpty()) SyntheticDebugFinancialLedger.summary(overview, selected)
        else combinedSummary(overview, added)
        val status = SyntheticCustomOperationRecovery.read(it)
        if (recover) {
          (if (recovered == null) "Nenhuma operação personalizada registrada para recuperação."
          else "Operação conferida: " + recovered.request.kind.name + " · " + recovered.request.id) + "\n\n" + result
        } else if (status?.phase == SyntheticCustomOperationRecovery.Phase.PENDING) {
          "Operação pendente: use Recuperar operação com biometria.\n\n" + result
        } else result
    }
  }
}
