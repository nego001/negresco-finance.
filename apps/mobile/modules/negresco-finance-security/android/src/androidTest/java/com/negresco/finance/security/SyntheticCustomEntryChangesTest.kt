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
class SyntheticCustomEntryChangesTest {
  private fun id()=UUID.randomUUID().toString()
  private fun fixture(block:(SQLiteDatabase)->Unit) {
    System.loadLibrary("sqlcipher")
    val ctx=InstrumentationRegistry.getInstrumentation().targetContext
    val root=File(ctx.cacheDir,"changes_test_"+id())
    check(root.mkdir())
    val key=ByteArray(32).also { SecureRandom().nextBytes(it) }
    try {
      val file=File(root,"fixture.db")
      check(file.createNewFile())
      SQLiteDatabase.openDatabase(file.absolutePath,key,null,
        SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY,null).use(block)
    } finally { key.fill(0); assertTrue(root.deleteRecursively()) }
  }
  private fun entry(cents:Long)=SyntheticEntryDraft.Entry(cents,SyntheticEntryDraft.Category.FOOD,
    "Despesa fictícia",java.time.LocalDate.of(2026,11,29))

  @Test fun editThenDeleteRetainsOriginalAndAllEvents()=fixture { db ->
    val target=id()
    val original=entry(1999)
    SyntheticCustomEntryLedger.append(db,target,original)
    val edit=SyntheticCustomEntryChanges.Change(id(),target,0,entry(2500))
    val edited=SyntheticCustomEntryChanges.apply(db,edit)
    assertEquals(2500L,edited.active.expense)
    assertEquals(1,edited.active.rows.single().revision)
    assertEquals(edited,SyntheticCustomEntryChanges.apply(db,edit))
    val remove=SyntheticCustomEntryChanges.Change(id(),target,1,null)
    val deleted=SyntheticCustomEntryChanges.apply(db,remove)
    assertTrue(deleted.active.rows.isEmpty())
    assertEquals(0L,deleted.active.expense)
    assertEquals(listOf(edit,remove),deleted.events)
    assertEquals(original,SyntheticCustomEntryLedger.read(db).rows.single().entry)
    assertEquals(deleted,SyntheticCustomEntryChanges.apply(db,remove))
  }

  @Test fun staleRevisionConflictingReplayAndRemovedTargetReject()=fixture { db ->
    val target=id()
    SyntheticCustomEntryLedger.append(db,target,entry(1000))
    val edit=SyntheticCustomEntryChanges.Change(id(),target,0,entry(2000))
    val before=SyntheticCustomEntryChanges.apply(db,edit)
    for (invalid in listOf(edit.copy(replacement=entry(3000)),
      SyntheticCustomEntryChanges.Change(id(),target,0,null),
      SyntheticCustomEntryChanges.Change(id(),id(),0,null),
      SyntheticCustomEntryChanges.Change(target,target,1,null))) {
      assertTrue(runCatching { SyntheticCustomEntryChanges.apply(db,invalid) }.isFailure)
      assertEquals(before,SyntheticCustomEntryChanges.read(db))
    }
    val deleted=SyntheticCustomEntryChanges.apply(db,SyntheticCustomEntryChanges.Change(id(),target,1,null))
    assertTrue(runCatching { SyntheticCustomEntryChanges.apply(db,SyntheticCustomEntryChanges.Change(id(),target,2,entry(1))) }.isFailure)
    assertEquals(deleted,SyntheticCustomEntryChanges.read(db))
  }

  @Test fun failedEventInsertDoesNotAlterEffectiveBalance()=fixture { db ->
    val target=id()
    SyntheticCustomEntryLedger.append(db,target,entry(1000))
    val before=SyntheticCustomEntryChanges.apply(db,SyntheticCustomEntryChanges.Change(id(),target,0,entry(2000)))
    db.execSQL("CREATE TRIGGER reject_change BEFORE INSERT ON synthetic_custom_change_v1 BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
    assertTrue(runCatching { SyntheticCustomEntryChanges.apply(db,SyntheticCustomEntryChanges.Change(id(),target,1,null)) }.isFailure)
    assertEquals(before,SyntheticCustomEntryChanges.read(db))
  }
}
