package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.zetetic.database.sqlcipher.SQLiteDatabase
import java.io.File
import java.security.SecureRandom
import java.util.UUID
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticDebugFinancialLedgerTest {
  private fun withFixture(test: (File, ByteArray) -> Unit) {
    System.loadLibrary("sqlcipher")
    val ctx = InstrumentationRegistry.getInstrumentation().targetContext
    val root = File(ctx.cacheDir, "financial_preview_test_" + UUID.randomUUID())
    check(root.mkdir())
    val file = File(root, "demo.db")
    val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
    try { test(file, key) }
    finally {
      key.fill(0)
      assertTrue(root.deleteRecursively())
    }
  }

  private fun create(file: File, key: ByteArray): SQLiteDatabase {
    check(file.createNewFile())
    return SQLiteDatabase.openDatabase(file.absolutePath, key, null,
      SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY, null)
  }

  @Test fun encryptedDemoReopensWithExactHistoryAndBalance() = withFixture { file, key ->
    create(file, key).use { SyntheticDebugFinancialLedger.createDemo(it) }
    SQLiteDatabase.openDatabase(file.absolutePath, key, null, SQLiteDatabase.OPEN_READONLY, null).use {
      val overview = SyntheticDebugFinancialLedger.readDemo(it)
      assertEquals(100_000L, overview.income)
      assertEquals(20_000L, overview.expense)
      assertEquals(80_000L, overview.balance)
      assertEquals(listOf(1L,2L,3L), overview.entries.map { e -> e.id })
      assertTrue(SyntheticDebugFinancialLedger.summary(overview).contains("R$ 800,00"))
    }
  }

  @Test fun duplicateCreationCannotOverwriteCommittedDemo() = withFixture { file, key ->
    create(file, key).use {
      SyntheticDebugFinancialLedger.createDemo(it)
      assertTrue(runCatching { SyntheticDebugFinancialLedger.createDemo(it) }.isFailure)
      assertEquals(80_000L, SyntheticDebugFinancialLedger.readDemo(it).balance)
    }
  }

  @Test fun changedRowCannotBeReportedAsValidDemo() = withFixture { file, key ->
    create(file, key).use {
      SyntheticDebugFinancialLedger.createDemo(it)
      it.execSQL("UPDATE synthetic_preview_entry SET cents=12501 WHERE id=2")
      assertTrue(runCatching { SyntheticDebugFinancialLedger.readDemo(it) }.isFailure)
    }
  }
}
