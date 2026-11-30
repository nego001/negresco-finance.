package com.negresco.finance.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SyntheticFormInputQaTest {
  private val salary=SyntheticEntryDraft.Category.SALARY
  private fun form(amount:String="500", date:String="30112026", description:String="Salario teste QA",
    category:SyntheticEntryDraft.Category=salary)=SyntheticEntryDraft.parseForm(amount,category,description,date)

  @Test fun compactDateAndDecimalInputProduceSameEntry() {
    assertEquals(SyntheticEntryDraft.parse("500,00",salary,"Salario teste QA","30/11/2026"),form())
    assertEquals(12550L,form("125.50").cents)
    assertEquals(12550L,form("125,5").cents)
    assertEquals(form(date="30/11/2026"),form(date="30112026"))
    assertEquals(form(date="29/02/2028"),form(date="29022028"))
    assertEquals("01/11/2026",SyntheticEntryDraft.normalizeDateInput("01112026"))
    assertEquals("",SyntheticEntryDraft.normalizeDateInput(""))
  }

  @Test fun ambiguousAndInvalidValuesAreNotSilentlyConverted() {
    for(raw in listOf("1.000","1.000,00","0","-500","500,001","1000000,01","1e3"," 500 ")) {
      val error=assertThrows(SyntheticEntryDraft.FormError::class.java) { form(amount=raw) }
      assertTrue(error.message!!.startsWith("Valor inválido"))
    }
    for(raw in listOf("31112026","29022026","20261130","301126","30-11-2026","01011899")) {
      val error=assertThrows(SyntheticEntryDraft.FormError::class.java) { form(date=raw) }
      assertTrue(error.message!!.startsWith("Data inválida"))
    }
    assertTrue(assertThrows(SyntheticEntryDraft.FormError::class.java) {
      form(description=" ")
    }.message!!.startsWith("Descrição inválida"))
  }

  @Test fun persistedParserRemainsStrictAndNoOpUsesCanonicalValues() {
    assertThrows(IllegalArgumentException::class.java) {
      SyntheticEntryDraft.parse("500.00",salary,"Salario teste QA","30/11/2026")
    }
    assertThrows(IllegalArgumentException::class.java) {
      SyntheticEntryDraft.parse("500",salary,"Salario teste QA","30112026")
    }
    assertThrows(SyntheticEntryDraft.FormError::class.java) {
      SyntheticEntryDraft.requireChanged(form(),form("500,00","30/11/2026"))
    }
    SyntheticEntryDraft.requireChanged(form(),form("100"))
    SyntheticEntryDraft.requireChanged(form(),form(category=SyntheticEntryDraft.Category.TRANSPORT))
  }
}
