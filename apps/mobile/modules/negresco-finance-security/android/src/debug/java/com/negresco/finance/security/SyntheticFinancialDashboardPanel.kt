package com.negresco.finance.security

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.view.View
import android.widget.LinearLayout
import android.widget.EditText
import android.widget.Button
import android.text.InputFilter
import android.widget.ProgressBar
import android.widget.TextView

/** Read-only dashboard and ephemeral goal simulation. Receives a typed native snapshot; retains no database or key.
 * All financial labels and bars are removed on background or next operation. */
internal class SyntheticFinancialDashboardPanel(private val context:Context) {
  companion object {
    private const val MAX=10000
    internal fun scale(value:Long,maximum:Long):Int {
      require(value>=0 && maximum>=value && maximum<=100_000_000_000L)
      if(maximum==0L) return 0
      return (Math.multiplyExact(value,MAX.toLong())/maximum).toInt()
    }
  }
  private val incomeColor=Color.rgb(21,115,91)
  private val expenseColor=Color.rgb(164,82,25)
  val view=LinearLayout(context).apply {
    orientation=LinearLayout.VERTICAL
    visibility=View.GONE
    isSaveEnabled=false
    setSaveFromParentEnabled(false)
  }
  private fun dp(n:Int)=(n*context.resources.displayMetrics.density).toInt()
  private fun money(n:Long)=if(n<0) "- "+SyntheticDebugFinancialLedger.formatCents(Math.negateExact(n))
    else SyntheticDebugFinancialLedger.formatCents(n)
  private fun text(value:String,large:Boolean=false):TextView=TextView(context).apply {
    text=value
    textSize=if(large) 20f else 14f
    if(large) setTypeface(null,Typeface.BOLD)
    setPadding(0,dp(6),0,dp(4))
    isSaveEnabled=false
  }
  private fun heading(value:String) { view.addView(text(value,true)) }
  private fun bar(label:String,value:Long,maximum:Long,color:Int) {
    view.addView(text(label+" · "+money(value)))
    view.addView(ProgressBar(context,null,android.R.attr.progressBarStyleHorizontal).apply {
      max=MAX
      progress=scale(value,maximum)
      progressTintList=ColorStateList.valueOf(color)
      progressBackgroundTintList=ColorStateList.valueOf(Color.rgb(210,216,224))
      importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
      isSaveEnabled=false
      layoutParams=LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,dp(12))
    })
  }
  private var clearGoal:(()->Unit)?=null
  fun clear() {
    clearGoal?.invoke()
    clearGoal=null
    view.removeAllViews()
    view.visibility=View.GONE
  }
  private fun goalForm(projection:SyntheticFinancialInsights.Projection?) {
    heading("Simulador de meta fictícia")
    view.addView(text("Valores manuais, sem guardar nem movimentar dinheiro. Prazo de 1 a 120 meses a partir da simulação."))
    fun field(label:String,max:Int)=EditText(context).apply {
      hint=label
      setSingleLine(true)
      filters=arrayOf(InputFilter.LengthFilter(max))
      isSaveEnabled=false
      setSaveFromParentEnabled(false)
    }
    val target=field("Objetivo em reais",10)
    val reserved=field("Valor já reservado (0 se nenhum)",10)
    val months=field("Prazo em meses",3)
    val result=text("")
    val button=Button(context).apply {
      text="Simular meta"
      isSaveEnabled=false
    }
    // Only the current authenticated panel may retain the historical reference.
    var reference=projection
    button.setOnClickListener {
      result.text=try {
        val period=months.text.toString()
        require(period.matches(Regex("[1-9][0-9]{0,2}")))
        SyntheticSavingsGoal.summary(SyntheticSavingsGoal.plan(
          SyntheticSavingsGoal.parseCents(target.text.toString()),
          SyntheticSavingsGoal.parseCents(reserved.text.toString()),
          period.toInt(),reference))
      } catch(_:IllegalArgumentException) {
        "Confira o valor positivo da meta, a reserva entre zero e a meta e o prazo de 1 a 120 meses."
      }
    }
    listOf(target,reserved,months,button,result).forEach { view.addView(it) }
    clearGoal={
      button.setOnClickListener(null)
      button.isEnabled=false
      reference=null
      listOf(target,reserved,months).forEach { it.text.clear(); it.isEnabled=false }
      result.text=""
    }
  }
  fun render(snapshot:SyntheticDebugPersistentLedger.DashboardSnapshot) {
    clear()
    val report=snapshot.report
    require(report.months.size==6)
    if(snapshot.pending) heading("Operação pendente — confira a recuperação antes de novas gravações.")
    heading("NEGRESCO FINANCE · DASHBOARD DEBUG")
    heading("Saldo geral: "+money(report.overall.balance))
    view.addView(text("Receitas: "+money(report.overall.income)+" · Despesas: "+money(report.overall.expense)))
    view.addView(text(report.activeCount.toString()+" registros ativos · predefinidos sem data incluídos apenas no total geral"))
    heading("Mês "+report.selected.month)
    view.addView(text("Saldo do mês: "+money(report.selected.totals.balance)+" · "+report.selected.count+" lançamentos"))
    heading("Receitas e despesas dos últimos seis meses")
    val maxMonth=report.months.maxOf { maxOf(it.totals.income,it.totals.expense) }
    for(month in report.months) {
      view.addView(text(month.month.toString()+" · saldo "+money(month.totals.balance),true))
      bar("Receitas",month.totals.income,maxMonth,incomeColor)
      bar("Despesas",month.totals.expense,maxMonth,expenseColor)
    }
    heading("Despesas por categoria · "+report.selected.month)
    val expenses=report.categories.filter { it.category!=SyntheticEntryDraft.Category.SALARY }
    val total=report.selected.totals.expense
    check(expenses.sumOf { it.cents }==total)
    for(category in expenses) {
      val name=when(category.category) {
        SyntheticEntryDraft.Category.FOOD -> "Alimentação"
        SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
        else -> error("not expense")
      }
      bar(name,category.cents,total,expenseColor)
    }
    view.addView(text("Dados exclusivamente fictícios. Barras mensais usam escala comum; categorias usam o total de despesas do mês."))
    if(!snapshot.pending) snapshot.insights?.let { insights ->
      view.addView(text(SyntheticFinancialInsights.summary(insights)))
      goalForm(insights.projection)
    }
    view.visibility=View.VISIBLE
  }
}
