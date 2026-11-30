package com.negresco.finance.security

import java.time.YearMonth
import java.time.LocalDate
import java.util.Locale

/** Local, deterministic insights over dated active synthetic rows only.
 * Historical scenario only; no network, AI claims, automatic classification or mutations. */
internal object SyntheticFinancialInsights {
  data class Recurrence(val category:SyntheticEntryDraft.Category,val description:String,
    val latestCents:Long)
  data class UnusualExpense(val category:SyntheticEntryDraft.Category,val description:String,
    val cents:Long,val medianCents:Long,val sampleCount:Int)
  data class Projection(val target:YearMonth,val baseline:List<YearMonth>,
    val estimated:SyntheticFinancialDashboard.Totals,val lowestHistoricalNet:Long,val highestHistoricalNet:Long)
  data class ExpectedExpense(val category:SyntheticEntryDraft.Category,val description:String,
    val estimatedCents:Long,val estimatedDate:LocalDate?,val minimumCents:Long,val maximumCents:Long)
  data class ExpenseForecast(val target:YearMonth,val possible:List<ExpectedExpense>,
    val possibleCount:Int,val totalEstimatedCents:Long,val matchingDescriptionCount:Int)
  enum class BudgetStatus { INSUFFICIENT_HISTORY, WITHIN, NEAR, AT_LIMIT, EXCEEDED }
  data class Budget(val category:SyntheticEntryDraft.Category,val spentCents:Long,
    val suggestedCents:Long?,val observedMonths:Int,val status:BudgetStatus) {
    val remainingCents:Long? get()=suggestedCents?.let { it-spentCents }
    val usageBasisPoints:Long? get()=suggestedCents?.let { Math.multiplyExact(spentCents,10000L)/it }
  }
  data class Report(val current:SyntheticFinancialDashboard.Month,
    val previous:SyntheticFinancialDashboard.Month,val recurring:List<Recurrence>,
    val unusual:List<UnusualExpense>,val recurringCount:Int,val unusualCount:Int,val adaptive:SyntheticAdaptiveInsights.Report,
    val projection:Projection?,val expenseForecast:ExpenseForecast,val budgets:List<Budget>)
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
    val samples=history.groupBy { it.entry.category }.mapValues { (_,rows) ->
      rows.map { it.entry.cents }.sorted()
    }
    val unusual=current.mapNotNull { row ->
      val e=row.entry
      val sample=samples[e.category].orEmpty()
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
    val baseline=(3L downTo 1L).map { snapshot(month.minusMonths(it)) }
    // Missing or one-sided months cannot distinguish absent data from true zero.
    // Do not infer completeness even when all three months contain both sides.
    val projection=if(baseline.all { it.totals.income>0 && it.totals.expense>0 }) {
      val income=baseline.map { it.totals.income }.sorted()[1]
      val expense=baseline.map { it.totals.expense }.sorted()[1]
      Projection(month,baseline.map { it.month },SyntheticFinancialDashboard.Totals(income,expense),
        baseline.minOf { it.totals.balance },baseline.maxOf { it.totals.balance })
    } else null
    val expenseForecast=forecast(grouped,month)
    return Report(snapshot(month),snapshot(month.minusMonths(1)),recurring.take(DISPLAY_LIMIT),
      unusual.take(DISPLAY_LIMIT),recurring.size,unusual.size,SyntheticAdaptiveInsights.buildValidated(active.rows,month),projection,expenseForecast,budgets(grouped,month))
  }
  /** Estimate only from three previous months; matching current descriptions
   * suppress the item regardless of category or amount. Not proof of payment. */
  private fun forecast(grouped:Map<YearMonth,List<SyntheticCustomEntryLedger.Row>>,month:YearMonth):ExpenseForecast {
    val prior=(3L downTo 1L).flatMap { grouped[month.minusMonths(it)].orEmpty() }
    val recorded=grouped[month].orEmpty().map { it.entry.description.lowercase(Locale.ROOT) }.toSet()
    var matching=0
    val possible=prior.groupBy { it.entry.description.lowercase(Locale.ROOT) }.mapNotNull { (key,rows) ->
      if(rows.size!=3 || rows.map { YearMonth.from(it.entry.date) }.toSet().size!=3 ||
        !rows.all(::expense) || rows.map { it.entry.category }.distinct().size!=1) return@mapNotNull null
      val entries=rows.map { it.entry }
      val amounts=entries.map { it.cents }.sorted()
      if((amounts.last()-amounts.first())*10>amounts.first()) return@mapNotNull null
      if(key in recorded) { matching++; return@mapNotNull null }
      val days=entries.map { it.date.dayOfMonth }.sorted()
      val allMonthEnd=entries.all { it.date.dayOfMonth==it.date.lengthOfMonth() }
      val date=when {
        allMonthEnd -> month.atEndOfMonth()
        days.last()-days.first()<=3 -> month.atDay(minOf(days[1],month.lengthOfMonth()))
        else -> null
      }
      val last=entries.maxBy { it.date }
      ExpectedExpense(last.category,last.description,amounts[1],date,amounts.first(),amounts.last())
    }.sortedWith(compareBy<ExpectedExpense> { it.estimatedDate==null }
      .thenBy { it.estimatedDate }.thenByDescending { it.estimatedCents }
      .thenBy { it.category.ordinal }.thenBy { it.description })
    return ExpenseForecast(month,possible.take(DISPLAY_LIMIT),possible.size,
      possible.sumOf { it.estimatedCents },matching)
  }
  /** Historical reference, not an affordability assessment or a user-set limit.
   * Empty category-months are treated as unknown, not zero spending. */
  private fun budgets(grouped:Map<YearMonth,List<SyntheticCustomEntryLedger.Row>>,month:YearMonth):List<Budget> {
    return SyntheticEntryDraft.Category.entries.filter { it!=SyntheticEntryDraft.Category.SALARY }.map { category ->
      fun spent(m:YearMonth)=grouped[m].orEmpty().filter { it.entry.category==category }.sumOf { it.entry.cents }
      val previous=(1L..3L).map { spent(month.minusMonths(it)) }.filter { it>0 }.sorted()
      val current=spent(month)
      val limit=if(previous.size==3) previous[1] else null
      val status=when {
        limit==null -> BudgetStatus.INSUFFICIENT_HISTORY
        current>limit -> BudgetStatus.EXCEEDED
        current==limit -> BudgetStatus.AT_LIMIT
        current*5>=limit*4 -> BudgetStatus.NEAR
        else -> BudgetStatus.WITHIN
      }
      Budget(category,current,limit,previous.size,status)
    }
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
    appendLine()
    appendLine("Cenário histórico do resultado mensal · estimativa, não saldo bancário")
    val p=r.projection
    if(p==null) appendLine("Histórico insuficiente: são necessários três meses anteriores com receitas e despesas registradas.")
    else {
      appendLine("Base: "+p.baseline.joinToString()+" · mês estimado: "+p.target)
      appendLine("Receitas estimadas: "+money(p.estimated.income)+" · despesas estimadas: "+money(p.estimated.expense))
      appendLine("Resultado mensal estimado: "+money(p.estimated.balance)+" · resultado registrado: "+money(r.current.totals.balance))
      appendLine("Menor e maior resultado históricos: "+money(p.lowestHistoricalNet)+" a "+money(p.highestHistoricalNet))
      appendLine("Medianas independentes de receitas e despesas; faixa histórica não é intervalo de confiança.")
      appendLine("Não há garantia de registros completos nem de repetição dos valores.")
    }
    appendLine()
    val expected=r.expenseForecast
    appendLine("Possíveis despesas recorrentes · "+expected.target+" · não registradas como gastos")
    appendLine("Estimativa total: "+money(expected.totalEstimatedCents)+" · ${expected.possibleCount} padrões (até 10 exibidos)")
    for(e in expected.possible) appendLine(category(e.category)+" · "+e.description+" · "+money(e.estimatedCents)+
      " · data estimada: "+(e.estimatedDate?.toString() ?: "indefinida")+
      " · valores históricos: "+money(e.minimumCents)+" a "+money(e.maximumCents))
    if(expected.possibleCount==0) appendLine("Nenhum padrão elegível sem descrição correspondente.")
    appendLine("Padrões omitidos por descrição já registrada no mês: ${expected.matchingDescriptionCount}. Isso não comprova pagamento.")
    appendLine("Estimativas não são lançamentos e não devem ser somadas à projeção mensal.")
    appendLine()
    appendLine("Orçamentos de referência · sugestões, não limites definidos pelo usuário")
    for(b in r.budgets) {
      appendLine(category(b.category)+" · gasto registrado: "+money(b.spentCents))
      val limit=b.suggestedCents
      val usage=b.usageBasisPoints
      if(limit==null || usage==null) {
        appendLine("Histórico insuficiente: ${b.observedMonths}/3 meses com despesas nesta categoria.")
      } else {
        val percent="${usage/100},${(usage%100).toString().padStart(2,'0')}%"
        val status=when(b.status) {
          BudgetStatus.WITHIN -> "Abaixo de 80% da referência"
          BudgetStatus.NEAR -> "Atenção: 80% ou mais da referência"
          BudgetStatus.AT_LIMIT -> "Referência atingida"
          BudgetStatus.EXCEEDED -> "Referência ultrapassada"
          BudgetStatus.INSUFFICIENT_HISTORY -> error("inconsistent budget")
        }
        appendLine("Referência: "+money(limit)+" · consumo: "+percent+" · "+status)
        appendLine("Diferença restante: "+money(requireNotNull(b.remainingCents)))
      }
    }
    appendLine("Mediana dos três meses anteriores por categoria. Ausência de registros não comprova ausência de gastos.")
    appendLine("A referência não comprova capacidade de pagamento e não inclui previsões nem gera bloqueios.")
    append("Heurísticas locais; não comprovam recorrência, fraude ou ausência de risco. Predefinidos sem data excluídos.")
  }
}
