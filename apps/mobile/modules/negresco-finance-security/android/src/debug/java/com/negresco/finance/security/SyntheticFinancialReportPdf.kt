package com.negresco.finance.security

import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import java.io.ByteArrayOutputStream
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Bounded aggregate-only DEBUG PDF. No account identifiers, descriptions or UUIDs. */
internal object SyntheticFinancialReportPdf {
  private val dates=DateTimeFormatter.ofPattern("dd/MM/uuuu",Locale.ROOT)
  private fun money(cents:Long)=if(cents<0) "- "+SyntheticDebugFinancialLedger.formatCents(Math.negateExact(cents))
    else SyntheticDebugFinancialLedger.formatCents(cents)
  fun render(report:SyntheticFinancialPeriodReport.Report):ByteArray {
    require(report.months.size in 1..13 && report.categories.size==3)
    check(Math.addExact(report.opening,report.totals.balance)==report.closing)
    check(report.months.sumOf { it.totals.income }==report.totals.income)
    check(report.months.sumOf { it.totals.expense }==report.totals.expense)
    val document=PdfDocument()
    try {
      val page=document.startPage(PdfDocument.PageInfo.Builder(595,842,1).create())
      try {
        val canvas=page.canvas
        val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        val navy=Color.rgb(23,43,68)
        val muted=Color.rgb(75,85,99)
        fun line(value:String,x:Float,y:Float,size:Float=11f,bold:Boolean=false,color:Int=navy) {
          paint.color=color; paint.textSize=size
          paint.typeface=if(bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
          check(paint.measureText(value)<=595f-x-35f) { "PDF line exceeds page" }
          canvas.drawText(value,x,y,paint)
        }
        fun rule(y:Float) {
          paint.color=Color.rgb(210,219,229)
          paint.strokeWidth=0.7f
          canvas.drawLine(36f,y,559f,y,paint)
        }
        canvas.drawColor(Color.WHITE)
        line("NEGRESCO FINANCE",36f,48f,23f,true)
        line("RELATÓRIO FICTÍCIO · DEBUG",36f,69f,12f,true,muted)
        line(report.period.from.format(dates)+" a "+report.period.to.format(dates),36f,89f)
        rule(101f)
        line("Saldo final datado",36f,125f,12f,true)
        line(money(report.closing),36f,154f,24f,true)
        line("Saldo inicial: "+money(report.opening),36f,180f)
        line("Receitas: "+money(report.totals.income),36f,200f)
        line("Despesas: "+money(report.totals.expense),310f,200f)
        line("Resultado: "+money(report.totals.balance),36f,220f)
        line("Registros ativos: "+report.count,310f,220f)
        rule(234f)
        line("CATEGORIAS DO PERÍODO",36f,255f,12f,true)
        report.categories.forEachIndexed { index,item ->
          val name=when(item.category) {
            SyntheticEntryDraft.Category.SALARY -> "Receitas"
            SyntheticEntryDraft.Category.FOOD -> "Alimentação"
            SyntheticEntryDraft.Category.TRANSPORT -> "Transporte"
          }
          line(name,36f,275f+index*19f)
          line(money(item.cents)+" ("+item.count+")",310f,275f+index*19f)
        }
        rule(323f)
        line("MOVIMENTAÇÃO MENSAL NO PERÍODO",36f,344f,12f,true)
        line("Mês",36f,365f,10f,true)
        line("Receitas",145f,365f,10f,true)
        line("Despesas",285f,365f,10f,true)
        line("Resultado",425f,365f,10f,true)
        report.months.forEachIndexed { index,month ->
          val y=385f+index*20f
          line(month.month.toString(),36f,y,10f)
          line(money(month.totals.income),145f,y,10f)
          line(money(month.totals.expense),285f,y,10f)
          line(money(month.totals.balance),425f,y,10f)
        }
        rule(650f)
        line("Predefinidos sem data: "+money(report.undated.balance),36f,675f,11f,true)
        line("Não incluídos nos saldos datados nem na movimentação mensal.",36f,693f,10f,false,muted)
        line("Somente dados fictícios. O arquivo PDF exportado não é criptografado.",36f,750f,10f,true)
        line("Negresco Finance · Demonstração local · Página 1 de 1",36f,803f,10f,false,muted)
      } finally { document.finishPage(page) }
      val output=ByteArrayOutputStream()
      document.writeTo(output)
      return output.toByteArray().also { check(it.size in 100..1_048_576) }
    } finally { document.close() }
  }
}
