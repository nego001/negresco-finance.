package com.negresco.finance.security

import java.time.YearMonth

/** Native Debug-only analytics. No inferred dates for legacy fixed fixtures. */
internal object SyntheticFinancialDashboard {
  data class Totals(val income:Long,val expense:Long) {
    val balance:Long get()=Math.subtractExact(income,expense)
  }
  data class CategoryTotal(val category:SyntheticEntryDraft.Category,val cents:Long,val count:Int)
  data class Month(val month:YearMonth,val totals:Totals,val count:Int)
  data class Report(val overall:Totals,val undated:Totals,val selected:Month,
    val categories:List<CategoryTotal>,val months:List<Month>,val activeCount:Int)
  fun build(base:SyntheticDebugFinancialLedger.Overview,
    active:SyntheticCustomEntryLedger.Snapshot,selected:YearMonth):Report {
    require(selected.year in 1900..2100)
    require(base.entries.size in 3..6 && active.rows.size<=1000)
    check(active.rows.map { it.operationId }.toSet().size==active.rows.size)
    fun totals(rows:List<SyntheticCustomEntryLedger.Row>):Totals=Totals(
      rows.filter { it.entry.category==SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents },
      rows.filter { it.entry.category!=SyntheticEntryDraft.Category.SALARY }.sumOf { it.entry.cents })
    val all=totals(active.rows)
    check(all.income==active.income && all.expense==active.expense)
    check(base.income==base.entries.filter { it.category==SyntheticDebugFinancialLedger.Category.SALARY }.sumOf { it.cents })
    check(base.expense==base.entries.filter { it.category!=SyntheticDebugFinancialLedger.Category.SALARY }.sumOf { it.cents })
    val groups=active.rows.groupBy { YearMonth.from(it.entry.date) }
    fun month(m:YearMonth):Month {
      val rows=groups[m].orEmpty()
      return Month(m,totals(rows),rows.size)
    }
    val selectedRows=groups[selected].orEmpty()
    val categories=SyntheticEntryDraft.Category.entries.map { category ->
      val rows=selectedRows.filter { it.entry.category==category }
      CategoryTotal(category,rows.sumOf { it.entry.cents },rows.size)
    }
    return Report(Totals(Math.addExact(base.income,all.income),Math.addExact(base.expense,all.expense)),
      Totals(base.income,base.expense),month(selected),categories,
      (5L downTo 0L).map { month(selected.minusMonths(it)) },base.entries.size+active.rows.size)
  }
  private fun money(value:Long):String=if(value<0) "- "+SyntheticDebugFinancialLedger.formatCents(Math.negateExact(value))
    else SyntheticDebugFinancialLedger.formatCents(value)
  private fun lines(value:Totals):String="Receitas: "+money(value.income)+"\nDespesas: "+money(value.expense)+"\nSaldo: "+money(value.balance)
  private fun label(category:SyntheticEntryDraft.Category)=when(category) {
    SyntheticEntryDraft.Category.SALARY -> "Receita"
    SyntheticEntryDraft.Category.FOOD -> "Alimentação"
    SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
  }
  fun summary(report:Report):String {
    val categoryLines=report.categories.joinToString("\n") { label(it.category)+": "+money(it.cents)+" ("+it.count+")" }
    val monthLines=report.months.joinToString("\n") {
      it.month.toString()+" | + "+money(it.totals.income)+" | - "+money(it.totals.expense)+" | saldo "+money(it.totals.balance)
    }
    return "DASHBOARD FICTÍCIO\nSaldo geral ("+report.activeCount+" registros ativos)\n"+lines(report.overall)+
      "\n\nPredefinidos sem data (fora dos meses)\n"+lines(report.undated)+
      "\n\nMês "+report.selected.month+" ("+report.selected.count+" registros)\n"+lines(report.selected.totals)+
      "\n\nCategorias do mês\n"+categoryLines+"\n\nEvolução dos últimos 6 meses\n"+monthLines
  }
}
