package com.negresco.finance.security

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.ResolverStyle
import java.text.Normalizer
import java.util.Locale

/** Pure bounded search over a verified synthetic ledger snapshot. */
internal object SyntheticCustomEntrySearch {
  data class Filter(val text: String = "", val category: SyntheticEntryDraft.Category? = null,
    val from: LocalDate? = null, val to: LocalDate? = null, val page: Int = 1)
  data class Result(val total: Int, val page: Int, val pages: Int,
    val income: Long, val expense: Long, val rows: List<SyntheticCustomEntryLedger.Row>)
  private const val PAGE_SIZE = 20
  private val dateFormat = DateTimeFormatter.ofPattern("dd/MM/uuuu", Locale.ROOT)
    .withResolverStyle(ResolverStyle.STRICT)
  fun date(raw: String): LocalDate? {
    if (raw.isEmpty()) return null
    require(raw.matches(Regex("[0-9]{2}/[0-9]{2}/[0-9]{4}")))
    return LocalDate.parse(raw,dateFormat).also { require(it.year in 1900..2100) }
  }
  private fun fold(s: String): String = Normalizer.normalize(s,Normalizer.Form.NFD)
    .replace(Regex("\\p{M}+"),"").lowercase(Locale.ROOT)
  fun search(snapshot: SyntheticCustomEntryLedger.Snapshot, filter: Filter): Result {
    require(filter.text.length <= 120 && filter.text.none { Character.isISOControl(it) })
    require(filter.page in 1..50)
    require(filter.from == null || filter.to == null || !filter.from.isAfter(filter.to))
    require(snapshot.rows.size <= 1000)
    val needle=fold(filter.text.trim())
    val rows=snapshot.rows.filter { row ->
      val e=row.entry
      (filter.category==null || filter.category==e.category) &&
        (filter.from==null || !e.date.isBefore(filter.from)) &&
        (filter.to==null || !e.date.isAfter(filter.to)) &&
        fold(e.description).contains(needle)
    }.sortedWith(compareByDescending<SyntheticCustomEntryLedger.Row> { it.entry.date }
      .thenBy { it.operationId })
    val pages=maxOf(1,(rows.size+PAGE_SIZE-1)/PAGE_SIZE)
    require(filter.page<=pages)
    var income=0L
    var expense=0L
    for(row in rows) {
      if(row.entry.category==SyntheticEntryDraft.Category.SALARY)
        income=Math.addExact(income,row.entry.cents)
      else expense=Math.addExact(expense,row.entry.cents)
    }
    return Result(rows.size,filter.page,pages,income,expense,
      rows.drop((filter.page-1)*PAGE_SIZE).take(PAGE_SIZE))
  }
  fun summary(result: Result): String {
    fun money(cents:Long)=SyntheticDebugFinancialLedger.formatCents(cents)
    val rows=result.rows.joinToString("\n") { row ->
      val e=row.entry
      val category=when(e.category) {
        SyntheticEntryDraft.Category.SALARY -> "Receita"
        SyntheticEntryDraft.Category.FOOD -> "Alimentação"
        SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
      }
      e.date.format(dateFormat)+" · "+category+" · "+e.description+": "+
        (if(e.category==SyntheticEntryDraft.Category.SALARY) "+ " else "- ")+money(e.cents)+
        "\nID: "+row.operationId+" · Revisão: "+row.revision
    }
    return "PESQUISA FICTÍCIA (somente lançamentos personalizados)\n"+
      "Encontrados: "+result.total+" · Página "+result.page+"/"+result.pages+
      "\nReceitas filtradas: "+money(result.income)+"\nDespesas filtradas: "+money(result.expense)+
      "\n"+if(result.rows.isEmpty()) "Nenhum lançamento encontrado." else rows
  }
}
