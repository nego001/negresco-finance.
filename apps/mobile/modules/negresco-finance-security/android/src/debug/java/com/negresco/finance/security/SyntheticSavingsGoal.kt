package com.negresco.finance.security

/** Debug-only goal simulation. No ledger writes, persistence, interest or bank balance assumptions. */
internal object SyntheticSavingsGoal {
  enum class Status { COMPLETE, UNKNOWN, NON_POSITIVE_REFERENCE, ABOVE_REFERENCE, WITHIN_REFERENCE }
  data class Plan(val targetCents:Long,val reservedCents:Long,val months:Int,val remainingCents:Long,
    val monthlyRequiredCents:Long,val progressBasisPoints:Long,val historicalReferenceCents:Long?,
    val monthsAtReference:Long?,val status:Status)
  private fun ceilDivide(n:Long,d:Long):Long {
    require(n>=0 && d>0)
    return n/d+if(n%d==0L) 0L else 1L
  }
  fun parseCents(raw:String):Long {
    require(Regex("(?:0|[1-9][0-9]{0,6})(?:[,.][0-9]{1,2})?").matches(raw))
    val parts=raw.replace('.',',').split(',')
    return (parts[0].toLong()*100+(parts.getOrNull(1)?.padEnd(2,'0')?.toLong() ?: 0L))
      .also { require(it in 0L..100_000_000L) }
  }
  fun plan(targetCents:Long,reservedCents:Long,months:Int,
    projection:SyntheticFinancialInsights.Projection?):Plan {
    require(targetCents in 1L..100_000_000L && reservedCents in 0L..targetCents && months in 1..120)
    val remaining=targetCents-reservedCents
    val required=ceilDivide(remaining,months.toLong())
    // Minimum observed net of the three reference months, not disposable income.
    val reference=projection?.lowestHistoricalNet
    val status=when {
      remaining==0L -> Status.COMPLETE
      reference==null -> Status.UNKNOWN
      reference<=0L -> Status.NON_POSITIVE_REFERENCE
      required>reference -> Status.ABOVE_REFERENCE
      else -> Status.WITHIN_REFERENCE
    }
    return Plan(targetCents,reservedCents,months,remaining,required,reservedCents*10000/targetCents,
      reference,if(remaining==0L) 0L else reference?.takeIf { it>0 }?.let { ceilDivide(remaining,it) },status)
  }
  private fun money(n:Long)=if(n<0) "- "+SyntheticDebugFinancialLedger.formatCents(-n)
    else SyntheticDebugFinancialLedger.formatCents(n)
  fun summary(p:Plan):String=buildString {
    appendLine("Meta simulada: "+money(p.targetCents)+" · reservado informado: "+money(p.reservedCents))
    appendLine("Progresso: ${p.progressBasisPoints/100},${(p.progressBasisPoints%100).toString().padStart(2,'0')}%")
    appendLine("Falta: "+money(p.remainingCents)+" · contribuição mensal necessária: "+money(p.monthlyRequiredCents))
    appendLine("Prazo informado: ${p.months} meses · sem juros ou rendimentos")
    p.historicalReferenceCents?.let { appendLine("Menor resultado mensal histórico: "+money(it)) }
    appendLine(when(p.status) {
      Status.COMPLETE -> "Objetivo atingido segundo o valor reservado informado."
      Status.UNKNOWN -> "Histórico insuficiente para comparar a contribuição."
      Status.NON_POSITIVE_REFERENCE -> "Referência histórica não positiva; prazo histórico indisponível."
      Status.ABOVE_REFERENCE -> "Contribuição necessária acima da referência histórica."
      Status.WITHIN_REFERENCE -> "Contribuição dentro da referência histórica; não comprova capacidade de poupar."
    })
    if(p.remainingCents>0) p.monthsAtReference?.let { appendLine("Prazo hipotético pela referência: $it meses") }
    append("Valores informados não comprovam reservas reais. Simulação sem movimentação financeira.")
  }
}
