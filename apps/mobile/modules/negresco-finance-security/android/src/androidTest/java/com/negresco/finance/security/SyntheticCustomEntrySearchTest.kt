package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticCustomEntrySearchTest {
  private fun row(id:Int,amount:String,category:SyntheticEntryDraft.Category,description:String,date:String)=
    SyntheticCustomEntryLedger.Row("00000000-0000-0000-0000-%012d".format(java.util.Locale.ROOT,id),
      SyntheticEntryDraft.parse(amount,category,description,date))
  private fun snapshot(rows:List<SyntheticCustomEntryLedger.Row>)=
    SyntheticCustomEntryLedger.Snapshot(rows,
      rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents })

  @Test fun accentInsensitiveDescriptionCategoryAndInclusiveDates() {
    val food=SyntheticEntryDraft.Category.FOOD
    val rows=listOf(
      row(1,"10,00",food,"Almoço fictício","01/11/2026"),
      row(2,"20,01",food,"ALMOÇO fictício","30/11/2026"),
      row(3,"30,00",food,"Almoço fictício","01/12/2026"),
      row(4,"50,00",SyntheticEntryDraft.Category.SALARY,"Almoço fictício","01/11/2026"))
    val result=SyntheticCustomEntrySearch.search(snapshot(rows),SyntheticCustomEntrySearch.Filter(
      "almoco",food,LocalDate.of(2026,11,1),LocalDate.of(2026,11,30)))
    assertEquals(listOf(rows[1],rows[0]),result.rows)
    assertEquals(2,result.total)
    assertEquals(3001L,result.expense)
    assertEquals(0L,result.income)
    assertTrue(SyntheticCustomEntrySearch.summary(result).contains(rows[1].operationId))
  }

  @Test fun pagesAreStableNonOverlappingAndTotalsCoverAllMatches() {
    val rows=(1..41).map { row(it,"1,01",SyntheticEntryDraft.Category.SALARY,"Receita fictícia","01/11/2026") }
    val data=snapshot(rows.reversed())
    val results=(1..3).map { SyntheticCustomEntrySearch.search(data,SyntheticCustomEntrySearch.Filter(page=it)) }
    assertEquals(listOf(20,20,1),results.map { it.rows.size })
    assertEquals(rows,results.flatMap { it.rows })
    assertTrue(results.all { it.total==41 && it.pages==3 && it.income==4141L })
    assertTrue(runCatching { SyntheticCustomEntrySearch.search(data,SyntheticCustomEntrySearch.Filter(page=4)) }.isFailure)
  }

  @Test fun invalidFiltersRejectAndEmptySearchDoesNotInventRows() {
    val data=snapshot(emptyList())
    for (filter in listOf(SyntheticCustomEntrySearch.Filter(page=0),
      SyntheticCustomEntrySearch.Filter(text="a\n"),
      SyntheticCustomEntrySearch.Filter(from=LocalDate.of(2026,12,1),to=LocalDate.of(2026,11,1)))) {
      assertTrue(runCatching { SyntheticCustomEntrySearch.search(data,filter) }.isFailure)
    }
    assertTrue(runCatching { SyntheticCustomEntrySearch.date("29/02/2026") }.isFailure)
    assertEquals(LocalDate.of(2028,2,29),SyntheticCustomEntrySearch.date("29/02/2028"))
    val result=SyntheticCustomEntrySearch.search(data,SyntheticCustomEntrySearch.Filter())
    assertEquals(0,result.total)
    assertTrue(SyntheticCustomEntrySearch.summary(result).contains("Nenhum lançamento encontrado."))
  }
}
