package com.negresco.finance.security

/** Local explainable review prompts over validated synthetic reports.
 * No investment advice, savings guarantee, transaction mutation or external calls. */
internal object SyntheticFinancialAdvisor {
  enum class Kind { RECORDED_DEFICIT, HISTORICAL_DEFICIT, BUDGET_EXCEEDED, BUDGET_NEAR,
    UNUSUAL_EXPENSES, POSSIBLE_RECURRING, CATEGORY_REVIEW, INSUFFICIENT_HISTORY }
  enum class Priority { HIGH, REVIEW, INFORMATION }
  data class Advice(val kind:Kind,val priority:Priority,
    val category:SyntheticEntryDraft.Category?=null,val evidenceCents:Long?=null,val count:Int?=null)
  fun build(r:SyntheticFinancialInsights.Report):List<Advice> {
    val out=mutableListOf<Advice>()
    if(r.current.count>0 && r.current.totals.balance<0)
      out+=Advice(Kind.RECORDED_DEFICIT,Priority.HIGH,evidenceCents=-r.current.totals.balance)
    val historical=r.projection?.lowestHistoricalNet
    if(historical!=null && historical<0)
      out+=Advice(Kind.HISTORICAL_DEFICIT,Priority.HIGH,evidenceCents=-historical)
    for(b in r.budgets) {
      when(b.status) {
        SyntheticFinancialInsights.BudgetStatus.EXCEEDED ->
          out+=Advice(Kind.BUDGET_EXCEEDED,Priority.REVIEW,b.category,-requireNotNull(b.remainingCents))
        SyntheticFinancialInsights.BudgetStatus.NEAR,
        SyntheticFinancialInsights.BudgetStatus.AT_LIMIT ->
          out+=Advice(Kind.BUDGET_NEAR,Priority.REVIEW,b.category,requireNotNull(b.remainingCents))
        else -> Unit
      }
    }
    if(r.unusualCount>0) out+=Advice(Kind.UNUSUAL_EXPENSES,Priority.REVIEW,count=r.unusualCount)
    if(r.expenseForecast.possibleCount>0) out+=Advice(Kind.POSSIBLE_RECURRING,Priority.REVIEW,
      evidenceCents=r.expenseForecast.totalEstimatedCents,count=r.expenseForecast.possibleCount)
    if(r.adaptive.suggestionCount>0) out+=Advice(Kind.CATEGORY_REVIEW,Priority.INFORMATION,count=r.adaptive.suggestionCount)
    if(r.projection==null || r.budgets.any { it.suggestedCents==null })
      out+=Advice(Kind.INSUFFICIENT_HISTORY,Priority.INFORMATION)
    return out.sortedWith(compareBy<Advice> { it.priority.ordinal }.thenBy { it.kind.ordinal }
      .thenBy { it.category?.ordinal ?: -1 })
  }
  private fun money(value:Long?)=SyntheticDebugFinancialLedger.formatCents(requireNotNull(value))
  private fun name(category:SyntheticEntryDraft.Category?)=when(category) {
    SyntheticEntryDraft.Category.FOOD -> "Alimentação"
    SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
    else -> error("expected expense category")
  }
  fun summary(items:List<Advice>):String=buildString {
    appendLine("NEGRESCO FINANCIAL ADVISOR · orientações de revisão")
    if(items.isEmpty()) appendLine("Nenhum alerta pelos critérios atuais; isso não garante equilíbrio financeiro.")
    for(a in items) {
      val priority=when(a.priority) {
        Priority.HIGH -> "Prioridade alta"
        Priority.REVIEW -> "Revisar"
        Priority.INFORMATION -> "Informação"
      }
      val message=when(a.kind) {
        Kind.RECORDED_DEFICIT -> "Despesas registradas superam receitas em "+money(a.evidenceCents)+
          ". Confira registros faltantes e compromissos antes de planejar novas despesas."
        Kind.HISTORICAL_DEFICIT -> "Um dos meses anteriores teve resultado negativo de "+money(a.evidenceCents)+
          ". Revise a estabilidade da renda e simule um cenário conservador."
        Kind.BUDGET_EXCEEDED -> name(a.category)+" ultrapassou a referência histórica em "+money(a.evidenceCents)+
          ". Revise os lançamentos e identifique somente gastos que possam ser ajustados sem comprometer necessidades."
        Kind.BUDGET_NEAR -> name(a.category)+" está próxima ou atingiu a referência; diferença restante "+money(a.evidenceCents)+
          ". Confira despesas ainda não registradas."
        Kind.UNUSUAL_EXPENSES -> "${a.count} despesas fora do padrão. Confira os registros; não são evidência de fraude."
        Kind.POSSIBLE_RECURRING -> "${a.count} padrões recorrentes sem descrição correspondente no mês, estimados em "+
          money(a.evidenceCents)+". Confira compromissos reais; não some automaticamente ao saldo ou à projeção."
        Kind.CATEGORY_REVIEW -> "${a.count} divergências de categoria. Revise manualmente as sugestões antes de alterar registros."
        Kind.INSUFFICIENT_HISTORY -> "Histórico insuficiente para uma ou mais referências. Complete os registros antes de concluir sobre tendências."
      }
      appendLine(priority+": "+message)
    }
    append("Orientações sobre dados fictícios, não diagnóstico financeiro. Sem promessa de economia ou mudança automática.")
  }
}
