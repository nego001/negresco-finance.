package com.negresco.finance.sqlcipher.lab

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.security.SecureRandom
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.Assert.*
import com.negresco.finance.sqlcipher.lab.SecureFinancialMigrationM212 as M

@RunWith(AndroidJUnit4::class)
class SecureFinancialMigrationM212Test {
  private val ctx get()=InstrumentationRegistry.getInstrumentation().targetContext
  private val root get()=File(ctx.noBackupFilesDir,"negresco_m211_disposable_v1")
  private val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
  private val candidate get()=NativeEncryptedStorageCandidateM211(ctx)
  private val source=listOf(M.Entry(2,30,M.Kind.EXPENSE),M.Entry(1,100,M.Kind.INCOME))
  private var owned=false
  @Before fun cleanStart() { assertFalse(root.exists()) }
  @After fun cleanEnd() {
    try { if(owned && root.exists()) assertTrue(root.deleteRecursively()) }
    finally { key.fill(0) }
  }
  private fun create(stop:NativeEncryptedStorageCandidateM211.Stop=NativeEncryptedStorageCandidateM211.Stop.NONE) {
    owned=true;candidate.provisionExplicitly(key,stop)
  }
  @Test fun migrationCopiesAndReopensWithoutChangingSource() {
    create()
    val mutable=source.toMutableList()
    val before=mutable.toList()
    val first=candidate.migrateFixture(key,mutable)
    assertEquals(M.Disposition.COPIED,first.disposition)
    assertEquals(2,first.count);assertEquals(70L,first.balance)
    assertEquals(before,mutable)
    val again=candidate.migrateFixture(key,mutable.reversed())
    assertEquals(first.copy(disposition=M.Disposition.PREVIOUSLY_COPIED),again)
    assertEquals(before,mutable)
  }
  @Test fun beforeCommitRollsBackRowsAndReceipt() {
    create()
    assertTrue(runCatching { candidate.migrateFixture(key,source,M.Stop.BEFORE_COMMIT) }.exceptionOrNull() is M.Interrupted)
    val first=candidate.migrateFixture(key,source)
    assertEquals(M.Disposition.COPIED,first.disposition)
    assertEquals(70L,first.balance)
  }
  @Test fun afterCommitLostReplyRecoversExactReceipt() {
    create()
    assertTrue(runCatching { candidate.migrateFixture(key,source,M.Stop.AFTER_COMMIT) }.exceptionOrNull() is M.Interrupted)
    val replay=candidate.migrateFixture(key,source)
    assertEquals(M.Disposition.PREVIOUSLY_COPIED,replay.disposition)
    assertEquals(2,replay.count);assertEquals(70L,replay.balance)
  }
  @Test fun conflictingSourceCannotReplaceCommittedMigration() {
    create()
    val first=candidate.migrateFixture(key,source)
    val changed=source.map { if(it.id==1L) it.copy(cents=101) else it }
    assertTrue(runCatching { candidate.migrateFixture(key,changed) }.isFailure)
    assertEquals(first.copy(disposition=M.Disposition.PREVIOUSLY_COPIED),candidate.migrateFixture(key,source))
  }
  @Test fun invalidSourceDoesNotReserveMigration() {
    create()
    for(bad in listOf(emptyList(),source+source.first(),listOf(M.Entry(1,0,M.Kind.EXPENSE)))) {
      assertTrue(runCatching { candidate.migrateFixture(key,bad) }.isFailure)
    }
    assertEquals(M.Disposition.COPIED,candidate.migrateFixture(key,source).disposition)
  }
  @Test fun missingOrPendingCandidateCannotMigrate() {
    assertTrue(runCatching { candidate.migrateFixture(key,source) }.isFailure)
    assertFalse(root.exists())
    create(NativeEncryptedStorageCandidateM211.Stop.AFTER_ENVELOPE)
    assertTrue(runCatching { candidate.migrateFixture(key,source) }.isFailure)
    assertFalse(File(root,"candidate.db").exists())
  }
  @Test fun wrongRootSecretCannotMigrate() {
    create()
    val wrong=key.copyOf().also { it[0]=(it[0].toInt() xor 1).toByte() }
    try { assertTrue(runCatching { candidate.migrateFixture(wrong,source) }.isFailure) }
    finally { wrong.fill(0) }
    assertEquals(M.Disposition.COPIED,candidate.migrateFixture(key,source).disposition)
  }
  @Test fun maximumSnapshotPreservesIntegerPrecision() {
    create()
    val rows=(1L..1000L).map { M.Entry(it,100_000_000,M.Kind.INCOME) }
    val result=candidate.migrateFixture(key,rows)
    assertEquals(1000,result.count);assertEquals(100_000_000_000L,result.balance)
    assertEquals(result.copy(disposition=M.Disposition.PREVIOUSLY_COPIED),candidate.migrateFixture(key,rows.reversed()))
  }
}
