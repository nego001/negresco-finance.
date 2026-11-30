package com.negresco.finance.security

import java.time.YearMonth
import java.time.DayOfWeek
import java.util.Locale

/** Debug-only read-only suggestions; input validated by financial insights. */
internal object SyntheticAdaptiveInsights {
  data class Suggestion(val description:String,val recorded:SyntheticEntryDraft.Category,
    val suggested:SyntheticEntryDraft.Category,val observations:Int,val months:Int)
  data class Habit(val category:SyntheticEntryDraft.Category,val cents:Long,val count:Int,val weekendCents:Long)
  data class Report(val suggestions:List<Suggestion>,val suggestionCount:Int,val habits:List<Habit>)
  private fun key(s:String)=s.lowercase(Locale.ROOT)
  fun buildValidated(rows:List<SyntheticCustomEntryLedger.Row>,month:YearMonth):Report {
    val entries=rows.map { it.entry }
    val historical=entries.filter { YearMonth.from(it.date) in month.minusMonths(3)..month.minusMonths(1) }
      .groupBy { key(it.description) }
    val current=entries.filter { YearMonth.from(it.date)==month && it.category!=SyntheticEntryDraft.Category.SALARY }
    val suggestions=current.groupBy { key(it.description) to it.category }.values.mapNotNull { group ->
      val e=group.minBy { it.description }
      val history=historical[key(e.description)].orEmpty()
      val months=history.map { YearMonth.from(it.date) }.distinct().size
      val category=history.map { it.category }.distinct().singleOrNull()
      if(history.size<3 || months<2 || category==null ||
        category==SyntheticEntryDraft.Category.SALARY || category==e.category) null
      else Suggestion(e.description,e.category,category,history.size,months)
    }.sortedWith(compareByDescending<Suggestion> { it.observations }
      .thenByDescending { it.months }.thenBy { it.description }.thenBy { it.recorded.ordinal })
    val habits=current.groupBy { it.category }.map { (category,group) ->
      Habit(category,group.sumOf { it.cents },group.size,
        group.filter { it.date.dayOfWeek==DayOfWeek.SATURDAY || it.date.dayOfWeek==DayOfWeek.SUNDAY }
          .sumOf { it.cents })
    }.sortedWith(compareByDescending<Habit> { it.cents }.thenBy { it.category.ordinal })
    return Report(suggestions.take(10),suggestions.size,habits)
  }
  private fun name(c:SyntheticEntryDraft.Category)=when(c) {
    SyntheticEntryDraft.Category.SALARY -> "Receita"
    SyntheticEntryDraft.Category.FOOD -> "Alimentação"
    SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
  }
  fun summary(r:Report):String=buildString {
    appendLine("Sugestões de categoria: ${r.suggestionCount} (até 10 exibidas)")
    for(s in r.suggestions) appendLine(s.description+" · "+name(s.recorded)+" → "+name(s.suggested)+
      " · ${s.observations} registros em ${s.months} meses anteriores")
    if(r.suggestionCount==0) appendLine("Nenhuma divergência com histórico suficiente e unânime.")
    appendLine("Sugestões não alteram lançamentos.")
    appendLine("Hábitos observados no mês selecionado")
    if(r.habits.isEmpty()) appendLine("Sem despesas registradas.")
    for(h in r.habits) appendLine(name(h.category)+": ${h.count} despesas · "+
      SyntheticDebugFinancialLedger.formatCents(h.cents)+" · fins de semana: "+
      SyntheticDebugFinancialLedger.formatCents(h.weekendCents))
    append("Totais registrados, não projeções nem classificação automática.")
  }
}
