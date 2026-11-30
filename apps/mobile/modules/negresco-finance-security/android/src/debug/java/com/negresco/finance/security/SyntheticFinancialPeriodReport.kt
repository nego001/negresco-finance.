package com.negresco.finance.security

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/** Native Debug-only period report. Undated presets are disclosed separately. */
internal object SyntheticFinancialPeriodReport {
  data class Period(val from:LocalDate,val to:LocalDate) {
    init {
      require(from.year in 1900..2100 && to.year in 1900..2100)
      require(!from.isAfter(to) && ChronoUnit.DAYS.between(from,to)<366)
    }
  }
  data class Report(val period:Period,val opening:Long,val closing:Long,
    val totals:SyntheticFinancialDashboard.Totals,
    val categories:List<SyntheticFinancialDashboard.CategoryTotal>,
    val months:List<SyntheticFinancialDashboard.Month>,
    val count:Int,val undated:SyntheticFinancialDashboard.Totals)
  fun build(base:SyntheticDebugFinancialLedger.Overview,
    active:SyntheticCustomEntryLedger.Snapshot,period:Period):Report {
    // Reuse the dashboard's verified snapshot consistency checks.
    val verified=SyntheticFinancialDashboard.build(base,active,YearMonth.from(period.to))
    fun totals(rows:List<SyntheticCustomEntryLedger.Row>)=SyntheticFinancialDashboard.Totals(
      rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents })
    val opening=totals(active.rows.filter { it.entry.date.isBefore(period.from) }).balance
    val selected=active.rows.filter { !it.entry.date.isBefore(period.from) && !it.entry.date.isAfter(period.to) }
    val movement=totals(selected)
    val closing=Math.addExact(opening,movement.balance)
    check(closing==totals(active.rows.filter { !it.entry.date.isAfter(period.to) }).balance)
    val categories=SyntheticEntryDraft.Category.entries.map { category ->
      val rows=selected.filter { it.entry.category==category }
      SyntheticFinancialDashboard.CategoryTotal(category,rows.sumOf { it.entry.cents },rows.size)
    }
    val first=YearMonth.from(period.from)
    val last=YearMonth.from(period.to)
    val months=(0L..ChronoUnit.MONTHS.between(first,last)).map { offset ->
      val month=first.plusMonths(offset)
      val rows=selected.filter { YearMonth.from(it.entry.date)==month }
      SyntheticFinancialDashboard.Month(month,totals(rows),rows.size)
    }
    check(months.sumOf { it.totals.income }==movement.income &&
      months.sumOf { it.totals.expense }==movement.expense && months.sumOf { it.count }==selected.size)
    return Report(period,opening,closing,movement,categories,months,selected.size,verified.undated)
  }
  private fun money(n:Long)=if(n<0) "- "+SyntheticDebugFinancialLedger.formatCents(Math.negateExact(n))
    else SyntheticDebugFinancialLedger.formatCents(n)
  fun summary(r:Report):String {
    val categories=r.categories.joinToString("\n") {
      val name=when(it.category) {
        SyntheticEntryDraft.Category.SALARY -> "Receitas"
        SyntheticEntryDraft.Category.FOOD -> "Alimentação"
        SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
      }
      name+": "+money(it.cents)+" ("+it.count+")"
    }
    val months=r.months.joinToString("\n") {
      it.month.toString()+" | + "+money(it.totals.income)+" | - "+money(it.totals.expense)
    }
    return "RELATÓRIO FINANCEIRO FICTÍCIO\n"+r.period.from+" a "+r.period.to+
      "\nRegistros ativos no período: "+r.count+
      "\nSaldo inicial datado: "+money(r.opening)+
      "\nReceitas do período: "+money(r.totals.income)+
      "\nDespesas do período: "+money(r.totals.expense)+
      "\nResultado do período: "+money(r.totals.balance)+
      "\nSaldo final datado: "+money(r.closing)+
      "\n\nPredefinidos sem data (excluídos dos saldos e períodos): "+money(r.undated.balance)+
      "\n\nCategorias\n"+categories+"\n\nMovimentos mensais (limitados ao período)\n"+months
  }
}
