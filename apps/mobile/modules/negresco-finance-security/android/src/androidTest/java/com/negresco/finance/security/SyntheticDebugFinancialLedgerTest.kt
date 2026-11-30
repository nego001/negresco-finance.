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

  @Test fun allPresetSelectionsProduceExactEncryptedHistory() = withFixture { file, key ->
    val presets = SyntheticDebugFinancialLedger.Preset.entries
    // A separate database per combination, including the empty selection.
    for (mask in 0 until (1 shl presets.size)) {
      val target = File(file.parentFile, "selection-" + mask + ".db")
      val selected = presets.filterIndexed { i, _ -> mask and (1 shl i) != 0 }.toSet()
      create(target, key).use {
        SyntheticDebugFinancialLedger.createDemo(it)
        if (selected.isNotEmpty()) SyntheticDebugFinancialLedger.appendPresets(it, selected)
      }
      SQLiteDatabase.openDatabase(target.absolutePath, key, null, SQLiteDatabase.OPEN_READONLY, null).use {
        val result = SyntheticDebugFinancialLedger.readDemo(it, selected)
        val income = 100_000L + if (presets[0] in selected) 25_000L else 0L
        val expense = 20_000L + (if (presets[1] in selected) 3_500L else 0L) +
          (if (presets[2] in selected) 1_500L else 0L)
        assertEquals(income, result.income)
        assertEquals(expense, result.expense)
        assertEquals(income-expense, result.balance)
        assertEquals(3+selected.size, result.entries.size)
        assertTrue(SyntheticDebugFinancialLedger.summary(result, selected).contains(
          SyntheticDebugFinancialLedger.formatCents(income-expense)))
        if (selected.isNotEmpty()) assertTrue(runCatching {
          SyntheticDebugFinancialLedger.readDemo(it)
        }.isFailure)
      }
    }
  }

  @Test fun duplicatePresetBatchCannotDoubleCountOrOverwrite() = withFixture { file, key ->
    val selected = SyntheticDebugFinancialLedger.Preset.entries.toSet()
    create(file, key).use {
      SyntheticDebugFinancialLedger.createDemo(it)
      assertEquals(100_000L, SyntheticDebugFinancialLedger.appendPresets(it, selected).balance)
      assertTrue(runCatching { SyntheticDebugFinancialLedger.appendPresets(it, selected) }.isFailure)
      assertEquals(6, SyntheticDebugFinancialLedger.readDemo(it, selected).entries.size)
    }
  }

  @Test fun failedPresetBatchRollsBackEarlierInsert() = withFixture { file, key ->
    create(file, key).use {
      SyntheticDebugFinancialLedger.createDemo(it)
      it.execSQL("CREATE TRIGGER fail_preview BEFORE INSERT ON synthetic_preview_entry WHEN NEW.id=5 BEGIN SELECT RAISE(ABORT,'synthetic fault'); END")
      assertTrue(runCatching {
        SyntheticDebugFinancialLedger.appendPresets(it, SyntheticDebugFinancialLedger.Preset.entries.toSet())
      }.isFailure)
      assertEquals(3, SyntheticDebugFinancialLedger.readDemo(it).entries.size)
      assertEquals(80_000L, SyntheticDebugFinancialLedger.readDemo(it).balance)
    }
  }
}
