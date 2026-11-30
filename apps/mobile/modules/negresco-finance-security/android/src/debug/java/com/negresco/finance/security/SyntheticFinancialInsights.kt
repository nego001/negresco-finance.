package com.negresco.finance.security

import java.time.YearMonth
import java.util.Locale

/** Local, deterministic insights over dated active synthetic rows only.
 * No predictions, network, AI claims, automatic classification or mutations. */
internal object SyntheticFinancialInsights {
  data class Recurrence(val category:SyntheticEntryDraft.Category,val description:String,
    val latestCents:Long)
  data class UnusualExpense(val category:SyntheticEntryDraft.Category,val description:String,
    val cents:Long,val medianCents:Long,val sampleCount:Int)
  data class Report(val current:SyntheticFinancialDashboard.Month,
    val previous:SyntheticFinancialDashboard.Month,val recurring:List<Recurrence>,
    val unusual:List<UnusualExpense>,val recurringCount:Int,val unusualCount:Int,val adaptive:SyntheticAdaptiveInsights.Report)
  private const val DISPLAY_LIMIT=10
  private fun expense(row:SyntheticCustomEntryLedger.Row)=
    row.entry.category!=SyntheticEntryDraft.Category.SALARY
  fun build(active:SyntheticCustomEntryLedger.Snapshot,month:YearMonth):Report {
    require(month.year in 1900..2100 && active.rows.size<=1000)
    check(active.rows.map { it.operationId }.toSet().size==active.rows.size)
    active.rows.forEach { SyntheticCustomEntryLedger.validated(it.entry) }
    fun totals(rows:List<SyntheticCustomEntryLedger.Row>)=SyntheticFinancialDashboard.Totals(
      rows.filterNot(::expense).sumOf { it.entry.cents },
      rows.filter(::expense).sumOf { it.entry.cents })
    val all=totals(active.rows)
    check(all.income==active.income && all.expense==active.expense)
    val grouped=active.rows.groupBy { YearMonth.from(it.entry.date) }
    fun snapshot(m:YearMonth):SyntheticFinancialDashboard.Month {
      val rows=grouped[m].orEmpty()
      return SyntheticFinancialDashboard.Month(m,totals(rows),rows.size)
    }
    val current=grouped[month].orEmpty().filter(::expense)
    val history=(1L..3L).flatMap { grouped[month.minusMonths(it)].orEmpty() }.filter(::expense)
    // At least three observations, same category, prior three calendar months.
    // Conservative upper median, at least twice baseline and R$50 above it.
    val unusual=current.mapNotNull { row ->
      val e=row.entry
      val sample=history.filter { it.entry.category==e.category }.map { it.entry.cents }.sorted()
      if(sample.size<3) null else {
        val median=sample[sample.size/2]
        if(e.cents>=median*2 && e.cents-median>=5000)
          UnusualExpense(e.category,e.description,e.cents,median,sample.size)
        else null
      }
    }.sortedWith(compareByDescending<UnusualExpense> { it.cents-it.medianCents }
      .thenBy { it.category.ordinal }.thenBy { it.description }.thenBy { it.cents })
    // Exact case-insensitive description and category, exactly one per month in
    // three consecutive months, amounts within 10% of the lowest. Not a forecast.
    val recent=(0L..2L).flatMap { grouped[month.minusMonths(it)].orEmpty() }.filter(::expense)
    val recurring=recent.groupBy { it.entry.category to it.entry.description.lowercase(Locale.ROOT) }
      .values.mapNotNull { rows ->
        if(rows.size!=3 || rows.map { YearMonth.from(it.entry.date) }.toSet().size!=3) null
        else {
          val low=rows.minOf { it.entry.cents }
          val high=rows.maxOf { it.entry.cents }
          val latest=rows.single { YearMonth.from(it.entry.date)==month }.entry
          if((high-low)*10<=low) Recurrence(latest.category,latest.description,latest.cents) else null
        }
      }.sortedWith(compareByDescending<Recurrence> { it.latestCents }
        .thenBy { it.category.ordinal }.thenBy { it.description })
    return Report(snapshot(month),snapshot(month.minusMonths(1)),recurring.take(DISPLAY_LIMIT),
      unusual.take(DISPLAY_LIMIT),recurring.size,unusual.size,SyntheticAdaptiveInsights.buildValidated(active.rows,month))
  }
  private fun money(cents:Long):String=if(cents<0) "- "+SyntheticDebugFinancialLedger.formatCents(-cents)
    else SyntheticDebugFinancialLedger.formatCents(cents)
  private fun category(c:SyntheticEntryDraft.Category)=when(c) {
    SyntheticEntryDraft.Category.SALARY -> "Receita"
    SyntheticEntryDraft.Category.FOOD -> "Alimentação"
    SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
  }
  fun summary(r:Report):String=buildString {
    appendLine("INTELIGÊNCIA FINANCEIRA · DEBUG")
    appendLine("Comparação de movimentos registrados (não prevê fechamento).")
    appendLine("${r.previous.month}: receitas "+money(r.previous.totals.income)+
      " · despesas "+money(r.previous.totals.expense)+" · ${r.previous.count} registros")
    appendLine("${r.current.month}: receitas "+money(r.current.totals.income)+
      " · despesas "+money(r.current.totals.expense)+" · ${r.current.count} registros")
    if(r.previous.count==0 || r.current.count==0) appendLine("Comparação limitada: mês sem lançamentos registrados.")
    else {
      appendLine("Variação de despesas: "+money(r.current.totals.expense-r.previous.totals.expense))
      appendLine("Variação de resultado: "+money(r.current.totals.balance-r.previous.totals.balance))
    }
    appendLine()
    appendLine("Possíveis recorrências: ${r.recurringCount} (até 10 exibidas)")
    r.recurring.forEach { appendLine(category(it.category)+" · "+it.description+" · "+money(it.latestCents)) }
    if(r.recurringCount==0) appendLine("Nenhum padrão de três meses identificado.")
    appendLine()
    appendLine("Despesas fora do padrão: ${r.unusualCount} (até 10 exibidas)")
    r.unusual.forEach { appendLine(category(it.category)+" · "+it.description+": "+money(it.cents)+
      " · mediana anterior "+money(it.medianCents)+" (${it.sampleCount} registros)") }
    if(r.unusualCount==0) appendLine("Nenhum alerta identificado pelos critérios mínimos.")
    appendLine()
    appendLine(SyntheticAdaptiveInsights.summary(r.adaptive))
    append("Heurísticas locais; não comprovam recorrência, fraude ou ausência de risco. Predefinidos sem data excluídos.")
  }
}
