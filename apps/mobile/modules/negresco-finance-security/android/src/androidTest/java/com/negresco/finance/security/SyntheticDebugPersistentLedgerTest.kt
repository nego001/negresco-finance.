package com.negresco.finance.security

import android.content.ComponentName
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Software wrapping key is exclusively for unattended synthetic storage tests.
 * No AndroidKeyStore biometric consent is claimed by these tests. */
@RunWith(AndroidJUnit4::class)
class SyntheticDebugPersistentLedgerTest {
  private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
  private val root get() = File(context.noBackupFilesDir, SyntheticDebugPersistentLedger.ROOT)

  private fun fixture(block: (SyntheticDebugPersistentLedger, ByteArray) -> Unit) {
    check(!root.exists())
    val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
    try { block(SyntheticDebugPersistentLedger(context),key) }
    finally {
      key.fill(0)
      if (root.exists()) assertTrue(root.deleteRecursively())
    }
  }

  private fun encrypt(key: ByteArray): Cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
    init(Cipher.ENCRYPT_MODE,SecretKeySpec(key,"AES"))
    updateAAD(SyntheticDebugPersistentLedger.aad)
  }
  private fun decrypt(key: ByteArray,frame: ByteArray): Cipher =
    Cipher.getInstance("AES/GCM/NoPadding").apply {
      init(Cipher.DECRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,frame.copyOfRange(0,12)))
      updateAAD(SyntheticDebugPersistentLedger.aad)
    }

  @Test fun savedDemoSurvivesNewStorageInstanceAndCannotBeOverwritten() = fixture { ledger,key ->
    assertEquals(SyntheticDebugPersistentLedger.State.ABSENT,ledger.state())
    ledger.provision(encrypt(key),SyntheticDebugFinancialLedger.Preset.entries.toSet())
    val reopened = SyntheticDebugPersistentLedger(context)
    assertEquals(SyntheticDebugPersistentLedger.State.READY,reopened.state())
    val frame = reopened.envelope()
    val summary = reopened.reopen(decrypt(key,frame),frame)
    assertTrue(summary.contains("R$ 1000,00"))
    assertTrue(summary.contains("6 registros"))
    assertTrue(runCatching { reopened.provision(encrypt(key),emptySet()) }.isFailure)
    assertArrayEquals(frame,reopened.envelope())
    assertEquals(summary,reopened.reopen(decrypt(key,frame),frame))
  }

  @Test fun wrongWrappingKeyCannotOpenOrReplaceExistingDemo() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame = ledger.envelope()
    val wrong = key.copyOf().apply { this[0] = (this[0].toInt() xor 1).toByte() }
    try {
      assertTrue(runCatching { ledger.reopen(decrypt(wrong,frame),frame) }.isFailure)
      assertEquals(SyntheticDebugPersistentLedger.State.READY,ledger.state())
      assertArrayEquals(frame,ledger.envelope())
      assertTrue(ledger.reopen(decrypt(key,frame),frame).contains("R$ 800,00"))
    } finally { wrong.fill(0) }
  }

  @Test fun incompleteDirectoryHoldsWithoutImplicitRecovery() = fixture { ledger,key ->
    assertTrue(root.mkdir())
    val residue = File(root,"wrapped.pending")
    residue.writeBytes(byteArrayOf(1,2,3))
    assertEquals(SyntheticDebugPersistentLedger.State.HOLD,ledger.state())
    assertTrue(runCatching { ledger.provision(encrypt(key),emptySet()) }.isFailure)
    assertTrue(runCatching { ledger.envelope() }.isFailure)
    assertArrayEquals(byteArrayOf(1,2,3),residue.readBytes())
    assertEquals(setOf("wrapped.pending"),root.list()?.toSet())
  }

  @Test fun openingSavedDemoScreenCannotProvisionKeyOrDatabase() {
    check(!root.exists())
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    check(!store.containsAlias(SyntheticDebugPersistentLedger.ALIAS))
    val info = context.packageManager.getActivityInfo(
      ComponentName(context,SyntheticDebugPersistentFinanceActivity::class.java),0)
    assertFalse(info.exported)
    ActivityScenario.launch(SyntheticDebugPersistentFinanceActivity::class.java).use {
      assertFalse(root.exists())
      assertFalse(KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        .containsAlias(SyntheticDebugPersistentLedger.ALIAS))
    }
    assertFalse(root.exists())
  }

  @Test fun savedLedgerAcceptsNewPresetsAcrossSeparateOpens() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame = ledger.envelope()
    val first = ledger.append(decrypt(key,frame),frame,setOf(SyntheticDebugFinancialLedger.Preset.EXTRA_INCOME))
    assertTrue(first.contains("R$ 1050,00"))
    val reopened = SyntheticDebugPersistentLedger(context)
    val second = reopened.append(decrypt(key,frame),frame,setOf(
      SyntheticDebugFinancialLedger.Preset.EXTRA_FOOD,
      SyntheticDebugFinancialLedger.Preset.EXTRA_TRANSPORT))
    assertTrue(second.contains("R$ 1000,00"))
    assertTrue(second.contains("6 registros"))
    assertEquals(second,reopened.reopen(decrypt(key,frame),frame))
    assertArrayEquals(frame,reopened.envelope())
  }

  @Test fun mixedDuplicateBatchCannotInsertAnyNewPreset() = fixture { ledger,key ->
    val income = SyntheticDebugFinancialLedger.Preset.EXTRA_INCOME
    val food = SyntheticDebugFinancialLedger.Preset.EXTRA_FOOD
    ledger.provision(encrypt(key),setOf(income))
    val frame = ledger.envelope()
    val before = ledger.reopen(decrypt(key,frame),frame)
    assertTrue(runCatching { ledger.append(decrypt(key,frame),frame,setOf(income,food)) }.isFailure)
    assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    assertTrue(ledger.append(decrypt(key,frame),frame,setOf(food)).contains("5 registros"))
  }

  @Test fun wrongKeyCannotAppendToSavedLedger() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame = ledger.envelope()
    val before = ledger.reopen(decrypt(key,frame),frame)
    val wrong = key.copyOf().apply { this[0] = (this[0].toInt() xor 1).toByte() }
    try {
      assertTrue(runCatching { ledger.append(decrypt(wrong,frame),frame,
        setOf(SyntheticDebugFinancialLedger.Preset.EXTRA_INCOME)) }.isFailure)
      assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    } finally { wrong.fill(0) }
  }

  @Test fun customEntryReopensWithCombinedBalanceAndExactRetry() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame = ledger.envelope()
    val draft = SyntheticEntryDraft.parse("900,00",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val pending = SyntheticCustomEntryAttempt().prepare(draft)
    val first = ledger.appendCustom(decrypt(key,frame),frame,pending)
    assertTrue(first.contains("Saldo: - R$ 100,00"))
    val reopened = SyntheticDebugPersistentLedger(context)
    assertEquals(first,reopened.reopen(decrypt(key,frame),frame))
    assertEquals(first,reopened.appendCustom(decrypt(key,frame),frame,pending))
    assertTrue(runCatching { reopened.appendCustom(decrypt(key,frame),frame,
      pending.copy(entry=draft.copy(cents=90_001L))) }.isFailure)
    assertEquals(first,reopened.reopen(decrypt(key,frame),frame))
  }

  @Test fun savedSearchUsesVerifiedReadAndLeavesFinancialHistoryUnchanged() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val entry=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Almoço fictício","29/11/2026")
    val request=SyntheticCustomEntryAttempt().prepare(entry)
    ledger.appendCustom(decrypt(key,frame),frame,request)
    val before=ledger.reopen(decrypt(key,frame),frame)
    val found=ledger.searchCustom(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter("almoco"))
    assertTrue(found.contains(request.id))
    assertTrue(found.contains("R$ 19,99"))
    val empty=ledger.searchCustom(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter("ausente"))
    assertTrue(empty.contains("Nenhum lançamento encontrado."))
    val wrong=key.copyOf().apply { this[0]=(this[0].toInt() xor 1).toByte() }
    try {
      assertTrue(runCatching { ledger.searchCustom(decrypt(wrong,frame),frame,SyntheticCustomEntrySearch.Filter()) }.isFailure)
    } finally { wrong.fill(0) }
    assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    assertArrayEquals(frame,ledger.envelope())
  }

  @Test fun savedEditAndLogicalRemovalSurviveReopenAndUpdateTotals() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val original=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val request=SyntheticCustomEntryAttempt().prepare(original)
    ledger.appendCustom(decrypt(key,frame),frame,request)
    val edit=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),request.id,0,original.copy(cents=2500))
    val edited=ledger.changeCustom(decrypt(key,frame),frame,edit)
    assertTrue(edited.contains("Saldo: R$ 775,00"))
    val reopened=SyntheticDebugPersistentLedger(context)
    assertEquals(edited,reopened.reopen(decrypt(key,frame),frame))
    assertTrue(reopened.searchCustom(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter()).contains("Revisão: 1"))
    val remove=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),request.id,1,null)
    val deleted=reopened.changeCustom(decrypt(key,frame),frame,remove)
    assertTrue(deleted.contains("Saldo: R$ 800,00"))
    assertEquals(deleted,reopened.changeCustom(decrypt(key,frame),frame,remove))
    assertTrue(reopened.searchCustom(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter()).contains("Nenhum lançamento encontrado."))
    assertArrayEquals(frame,reopened.envelope())
  }

  @Test fun dashboardReflectsEditedAndDeletedEntriesWithoutChangingStorage() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val original=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val request=SyntheticCustomEntryAttempt().prepare(original)
    ledger.appendCustom(decrypt(key,frame),frame,request)
    val month=java.time.YearMonth.of(2026,11)
    val initial=ledger.dashboard(decrypt(key,frame),frame,month)
    assertTrue(initial.contains("Alimentação: R$ 19,99 (1)"))
    val edit=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),request.id,0,
      original.copy(cents=2500,date=java.time.LocalDate.of(2026,10,29)))
    ledger.changeCustom(decrypt(key,frame),frame,edit)
    val edited=ledger.dashboard(decrypt(key,frame),frame,month)
    assertTrue(edited.contains("Alimentação: R$ 0,00 (0)"))
    assertTrue(edited.contains("2026-10 | + R$ 0,00 | - R$ 25,00"))
    assertTrue(edited.contains("Saldo: R$ 775,00"))
    val remove=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),request.id,1,null)
    ledger.changeCustom(decrypt(key,frame),frame,remove)
    val before=ledger.reopen(decrypt(key,frame),frame)
    val result=ledger.dashboard(decrypt(key,frame),frame,month)
    assertTrue(result.contains("Saldo: R$ 800,00"))
    assertFalse(result.contains("R$ 25,00"))
    assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    assertArrayEquals(frame,ledger.envelope())
  }

  @Test fun typedDashboardUsesSameVerifiedStorageAndRejectsWrongKey() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val month=java.time.YearMonth.of(2026,11)
    val entry=SyntheticEntryDraft.parse("25,01",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val request=SyntheticCustomEntryAttempt().prepare(entry)
    ledger.appendCustom(decrypt(key,frame),frame,request)
    val snapshot=ledger.dashboardSnapshot(decrypt(key,frame),frame,month)
    assertEquals(77499L,snapshot.report.overall.balance)
    assertEquals(2501L,snapshot.report.selected.totals.expense)
    assertFalse(snapshot.pending)
    assertEquals(SyntheticFinancialDashboard.summary(snapshot.report),ledger.dashboard(decrypt(key,frame),frame,month))
    val wrong=key.copyOf().apply { this[0]=(this[0].toInt() xor 1).toByte() }
    try {
      assertTrue(runCatching { ledger.dashboardSnapshot(decrypt(wrong,frame),frame,month) }.isFailure)
    } finally { wrong.fill(0) }
    assertEquals(snapshot,ledger.dashboardSnapshot(decrypt(key,frame),frame,month))
    assertArrayEquals(frame,ledger.envelope())
  }

  @Test fun periodReportUsesCurrentEffectiveDatesAndLeavesStorageUnchanged() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val entry=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val pending=SyntheticCustomEntryAttempt().prepare(entry)
    ledger.appendCustom(decrypt(key,frame),frame,pending)
    val period=SyntheticFinancialPeriodReport.Period(java.time.LocalDate.of(2026,11,1),java.time.LocalDate.of(2026,11,30))
    assertTrue(ledger.periodReport(decrypt(key,frame),frame,period).contains("Despesas do período: R$ 19,99"))
    val edit=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),pending.id,0,entry.copy(date=java.time.LocalDate.of(2026,10,31)))
    ledger.changeCustom(decrypt(key,frame),frame,edit)
    val before=ledger.reopen(decrypt(key,frame),frame)
    val report=ledger.periodReport(decrypt(key,frame),frame,period)
    assertTrue(report.contains("Saldo inicial datado: - R$ 19,99"))
    assertTrue(report.contains("Despesas do período: R$ 0,00"))
    assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    assertArrayEquals(frame,ledger.envelope())
  }

  @Test fun pdfExportReopensAsOnePageAndDoesNotChangeLedger() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val entry=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    ledger.appendCustom(decrypt(key,frame),frame,SyntheticCustomEntryAttempt().prepare(entry))
    val period=SyntheticFinancialPeriodReport.Period(java.time.LocalDate.of(2025,12,1),java.time.LocalDate.of(2026,12,1))
    val before=ledger.reopen(decrypt(key,frame),frame)
    val bytes=ledger.periodPdf(decrypt(key,frame),frame,period)
    val file=java.io.File.createTempFile("synthetic-report-",".pdf",context.cacheDir)
    try {
      assertEquals("%PDF-",String(bytes,0,5,Charsets.US_ASCII))
      file.writeBytes(bytes)
      android.os.ParcelFileDescriptor.open(file,android.os.ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
        // PdfRenderer owns the descriptor; its close may close it before this outer scope.
        android.graphics.pdf.PdfRenderer(descriptor).use { renderer ->
          assertEquals(1,renderer.pageCount)
          renderer.openPage(0).use { page ->
            assertEquals(595,page.width)
            assertEquals(842,page.height)
            val bitmap=android.graphics.Bitmap.createBitmap(595,842,android.graphics.Bitmap.Config.ARGB_8888)
            try {
              page.render(bitmap,null,null,android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              assertEquals(android.graphics.Color.WHITE,bitmap.getPixel(10,10))
              assertTrue((30..560).any { x -> (25..70).any { y -> bitmap.getPixel(x,y)!=android.graphics.Color.WHITE } })
            } finally { bitmap.recycle() }
          }
        }
      }
    } finally { bytes.fill(0); assertTrue(file.delete()) }
    assertEquals(before,ledger.reopen(decrypt(key,frame),frame))
    val wrong=key.copyOf().apply { this[0]=(this[0].toInt() xor 1).toByte() }
    try {
      assertTrue(runCatching { ledger.periodPdf(decrypt(wrong,frame),frame,period) }.isFailure)
    } finally { wrong.fill(0) }
  }

  @Test fun pendingOperationBlocksPdfUntilExplicitRecovery() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val entry=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
    val request=SyntheticCustomOperationRecovery.creation(SyntheticCustomEntryAttempt().prepare(entry))
    val secret=decrypt(key,frame).doFinal(frame.copyOfRange(12,60))
    try {
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READWRITE,null).use { db ->
        assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,request,
          SyntheticCustomOperationRecovery.Stop.AFTER_STAGE) }.isFailure)
      }
    } finally { secret.fill(0) }
    val period=SyntheticFinancialPeriodReport.Period(java.time.LocalDate.of(2026,11,1),java.time.LocalDate.of(2026,11,30))
    assertTrue(runCatching { ledger.periodPdf(decrypt(key,frame),frame,period) }.isFailure)
    assertTrue(ledger.periodReport(decrypt(key,frame),frame,period).contains("Operação pendente"))
    ledger.recoverCustom(decrypt(key,frame),frame)
    val bytes=ledger.periodPdf(decrypt(key,frame),frame,period)
    try { assertEquals("%PDF-",String(bytes,0,5,Charsets.US_ASCII)) } finally { bytes.fill(0) }
  }

  @Test fun completeFinancialLifecycleReconcilesAcrossIndependentStorageInstances() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val month=java.time.YearMonth.of(2026,11)
    val period=SyntheticFinancialPeriodReport.Period(month.atDay(1),month.atEndOfMonth())
    val income=SyntheticCustomEntryAttempt().prepare(
      SyntheticEntryDraft.parse("500,00",SyntheticEntryDraft.Category.SALARY,"Receita fictícia","01/11/2026"))
    val expense=SyntheticCustomEntryAttempt().prepare(
      SyntheticEntryDraft.parse("125,50",SyntheticEntryDraft.Category.FOOD,"Almoço fictício","29/11/2026"))
    ledger.appendCustom(decrypt(key,frame),frame,income)
    val reopened=SyntheticDebugPersistentLedger(context)
    reopened.appendCustom(decrypt(key,frame),frame,expense)
    val before=reopened.searchSnapshot(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter("almoco"))
    assertEquals(expense.id,before.result.rows.single().operationId)
    assertEquals(12550L,before.result.expense)
    val edit=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),expense.id,0,
      expense.entry.copy(cents=10000))
    reopened.changeCustom(decrypt(key,frame),frame,edit)
    val revised=reopened.searchSnapshot(decrypt(key,frame),frame,SyntheticCustomEntrySearch.Filter("almoco"))
    assertEquals(1,revised.result.rows.single().revision)
    assertEquals(10000L,revised.result.expense)
    val stale=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),expense.id,0,null)
    assertTrue(runCatching { reopened.changeCustom(decrypt(key,frame),frame,stale) }.isFailure)
    val inspection=reopened.inspectOperations(decrypt(key,frame),frame,listOf(
      SyntheticCustomOperationRecovery.correction(stale),SyntheticCustomOperationRecovery.creation(income)))
    assertEquals(listOf(SyntheticCustomOperationRecovery.Resolution.ABSENT,
      SyntheticCustomOperationRecovery.Resolution.COMMITTED),inspection.map { it.resolution })
    val remove=SyntheticCustomEntryChanges.Change(java.util.UUID.randomUUID().toString(),expense.id,1,null)
    val request=SyntheticCustomOperationRecovery.correction(remove)
    val secret=decrypt(key,frame).doFinal(frame.copyOfRange(12,60))
    try {
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READWRITE,null).use { db ->
        assertTrue(runCatching { SyntheticCustomOperationRecovery.execute(db,request,
          SyntheticCustomOperationRecovery.Stop.AFTER_MUTATION) }.isFailure)
      }
    } finally { secret.fill(0) }
    val finalLedger=SyntheticDebugPersistentLedger(context)
    assertTrue(finalLedger.dashboardSnapshot(decrypt(key,frame),frame,month).pending)
    assertTrue(runCatching { finalLedger.periodPdf(decrypt(key,frame),frame,period) }.isFailure)
    assertEquals(SyntheticCustomOperationRecovery.Record(request,SyntheticCustomOperationRecovery.Phase.COMMITTED),
      finalLedger.recoverSnapshot(decrypt(key,frame),frame).receipt)
    val finalDashboard=finalLedger.dashboardSnapshot(decrypt(key,frame),frame,month)
    assertFalse(finalDashboard.pending)
    assertEquals(130000L,finalDashboard.report.overall.balance)
    assertEquals(50000L,finalDashboard.report.selected.totals.balance)
    assertEquals(1,finalDashboard.report.selected.count)
    assertTrue(finalLedger.periodReport(decrypt(key,frame),frame,period).contains("Saldo final datado: R$ 500,00"))
    val bytes=finalLedger.periodPdf(decrypt(key,frame),frame,period)
    try { assertEquals("%PDF-",String(bytes,0,5,Charsets.US_ASCII)) } finally { bytes.fill(0) }
    assertEquals(finalDashboard,finalLedger.dashboardSnapshot(decrypt(key,frame),frame,month))
    assertArrayEquals(frame,finalLedger.envelope())
  }

  @Test fun mandatorySchemaRejectsMissingHistoryTableWithoutRecreatingIt() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val secret=decrypt(key,frame).doFinal(frame.copyOfRange(12,60))
    try {
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READWRITE,null).use { db ->
        assertEquals(1,SyntheticFinancialSchema.version(db))
        SyntheticFinancialSchema.verify(db)
        assertNull(SyntheticCustomOperationRecovery.read(db))
        db.execSQL("DROP TABLE synthetic_custom_entry_v1")
      }
      val entry=SyntheticEntryDraft.parse("19,99",SyntheticEntryDraft.Category.FOOD,"Teste fictício","29/11/2026")
      assertTrue(runCatching { ledger.reopen(decrypt(key,frame),frame) }.isFailure)
      assertTrue(runCatching { ledger.appendCustom(decrypt(key,frame),frame,SyntheticCustomEntryAttempt().prepare(entry)) }.isFailure)
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READONLY,null).use { db ->
        assertTrue(runCatching { SyntheticFinancialSchema.verify(db) }.isFailure)
      }
      assertArrayEquals(frame,ledger.envelope())
    } finally { secret.fill(0) }
  }

  @Test fun unqualifiedLegacySchemaCannotBeAutomaticallyOpenedOrUpgraded() = fixture { ledger,key ->
    ledger.provision(encrypt(key),emptySet())
    val frame=ledger.envelope()
    val secret=decrypt(key,frame).doFinal(frame.copyOfRange(12,60))
    try {
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READWRITE,null).use { db ->
        db.execSQL("PRAGMA user_version=0")
      }
      assertTrue(runCatching { ledger.reopen(decrypt(key,frame),frame) }.isFailure)
      assertTrue(runCatching { ledger.recoverCustom(decrypt(key,frame),frame) }.isFailure)
      net.zetetic.database.sqlcipher.SQLiteDatabase.openDatabase(File(root,"ledger.db").absolutePath,secret,null,
        net.zetetic.database.sqlcipher.SQLiteDatabase.OPEN_READONLY,null).use { db ->
        assertEquals(0,SyntheticFinancialSchema.version(db))
        assertEquals(80000L,SyntheticDebugFinancialLedger.readSavedDemo(db).first.balance)
      }
      assertArrayEquals(frame,ledger.envelope())
    } finally { secret.fill(0) }
  }
}
