package com.negresco.finance.security

/** Debug-only hypothetical cash-flow scenario, not a bank balance or forecast. */
internal object SyntheticFinancialScenario {
  private const val MAX_CENTS=100_000_000_000L
  data class Result(val baseIncome:Long,val baseExpense:Long,val incomeReductionPercent:Int,
    val expenseChangePercent:Int,val purchaseCents:Long,val months:Int,val monthlyIncome:Long,
    val monthlyExpense:Long,val monthlyNet:Long,val firstMonthNet:Long,val cumulativeNet:Long,
    val baselineCumulativeNet:Long,val difference:Long)
  // Integer cents, nearest cent, half-up; nonnegative inputs only.
  private fun adjusted(cents:Long,percent:Int):Long=
    Math.addExact(Math.multiplyExact(cents,percent.toLong()),50L)/100L
  fun simulate(base:SyntheticFinancialDashboard.Totals,incomeReductionPercent:Int,
    expenseChangePercent:Int,purchaseCents:Long,months:Int):Result {
    require(base.income in 0L..MAX_CENTS && base.expense in 0L..MAX_CENTS)
    require(incomeReductionPercent in 0..100 && expenseChangePercent in -100..100)
    require(purchaseCents in 0L..100_000_000L && months in 1..120)
    val income=adjusted(base.income,100-incomeReductionPercent)
    val expense=adjusted(base.expense,100+expenseChangePercent)
    val net=Math.subtractExact(income,expense)
    val first=Math.subtractExact(net,purchaseCents)
    val cumulative=Math.subtractExact(Math.multiplyExact(net,months.toLong()),purchaseCents)
    val baseline=Math.multiplyExact(base.balance,months.toLong())
    return Result(base.income,base.expense,incomeReductionPercent,expenseChangePercent,purchaseCents,
      months,income,expense,net,first,cumulative,baseline,Math.subtractExact(cumulative,baseline))
  }
  private fun money(n:Long)=if(n<0) "- "+SyntheticDebugFinancialLedger.formatCents(-n)
    else SyntheticDebugFinancialLedger.formatCents(n)
  fun summary(r:Result):String=buildString {
    appendLine("Cenário hipotético · ${r.months} meses")
    appendLine("Receita mensal simulada: "+money(r.monthlyIncome))
    appendLine("Despesa mensal simulada: "+money(r.monthlyExpense))
    appendLine("Compra pontual no primeiro mês: "+money(r.purchaseCents))
    appendLine("Resultado do primeiro mês: "+money(r.firstMonthNet))
    appendLine("Resultado mensal sem compra: "+money(r.monthlyNet))
    appendLine("Resultado acumulado: "+money(r.cumulativeNet))
    appendLine("Referência sem mudanças: "+money(r.baselineCumulativeNet))
    appendLine("Diferença acumulada: "+money(r.difference))
    if(r.firstMonthNet<0 || r.monthlyNet<0) appendLine("Atenção: resultado negativo no cenário.")
    append("Hipótese constante, sem saldo inicial, juros, inflação ou outras despesas não registradas. Não comprova capacidade de pagamento.")
  }
}
