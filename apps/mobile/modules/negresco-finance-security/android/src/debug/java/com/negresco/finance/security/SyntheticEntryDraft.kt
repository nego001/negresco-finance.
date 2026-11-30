package com.negresco.finance.security

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.ResolverStyle

/** Debug-only synthetic entry validation. */
internal object SyntheticEntryDraft {
  enum class Category { SALARY, FOOD, TRANSPORT }
  data class Entry(val cents: Long, val category: Category, val description: String, val date: LocalDate)
  private val money = Regex("(?:0|[1-9][0-9]{0,6})(?:,[0-9]{1,2})?")
  private val datePattern = Regex("[0-9]{2}/[0-9]{2}/[0-9]{4}")
  private val dateFormat = DateTimeFormatter.ofPattern("dd/MM/uuuu", java.util.Locale.ROOT)
    .withResolverStyle(ResolverStyle.STRICT)
  // UI normalization only. Persisted data and recovery continue using strict parse().
  class FormError(message:String):IllegalArgumentException(message)
  fun normalizeDateInput(raw:String):String =
    if(raw.matches(Regex("[0-9]{8}"))) raw.substring(0,2)+"/"+raw.substring(2,4)+"/"+raw.substring(4)
    else raw
  fun normalizeAmountInput(raw:String):String =
    if(raw.matches(Regex("[0-9]{1,7}\\.[0-9]{1,2}"))) raw.replace('.',',') else raw
  fun displayAmountInput(raw:String):String {
    val cents=try { parseAmount(normalizeAmountInput(raw)) }
      catch(_:IllegalArgumentException) { return raw }
    return "${cents/100},${(cents%100).toString().padStart(2,'0')}"
  }
  fun parseForm(amount:String,category:Category,description:String,date:String):Entry {
    val value=normalizeAmountInput(amount)
    val day=normalizeDateInput(date)
    val cents=try { parseAmount(value) } catch(_:IllegalArgumentException) {
      throw FormError("Valor inválido. Informe um valor positivo, com até duas casas decimais.")
    }
    try { validateDescription(description) } catch(_:IllegalArgumentException) {
      throw FormError("Descrição inválida. Informe um texto fictício de até 120 caracteres.")
    }
    val parsed=try { parseDate(day) } catch(_:java.time.DateTimeException) {
      throw FormError("Data inválida. Informe uma data real no formato DD/MM/AAAA.")
    } catch(_:IllegalArgumentException) {
      throw FormError("Data inválida. Informe uma data real no formato DD/MM/AAAA.")
    }
    return Entry(cents,category,description,parsed)
  }
  fun requireChanged(previous:Entry,replacement:Entry) {
    if(previous==replacement) throw FormError("Nenhuma alteração detectada. Modifique um campo antes de editar.")
  }
  fun parse(amount: String, category: Category, description: String, date: String): Entry {
    val cents=parseAmount(amount)
    validateDescription(description)
    return Entry(cents,category,description,parseDate(date))
  }
  private fun parseAmount(amount:String):Long {
    require(money.matches(amount))
    val parts = amount.split(',')
    val cents = parts[0].toLong() * 100 + (parts.getOrNull(1)?.padEnd(2, '0')?.toLong() ?: 0L)
    require(cents in 1L..100_000_000L)
    return cents
  }
  private fun validateDescription(description:String) {
    require(description.length in 1..120 && description == description.trim())
    require(description.codePoints().allMatch { cp ->
      Character.isLetterOrDigit(cp) || Character.getType(cp) == Character.NON_SPACING_MARK.toInt() ||
        cp in setOf(32,45,46,44,47,40,41,38,39)
    })
    require(description.codePoints().anyMatch { Character.isLetterOrDigit(it) })
  }
  private fun parseDate(date:String):LocalDate {
    require(datePattern.matches(date))
    val parsed = LocalDate.parse(date,dateFormat)
    require(parsed.year in 1900..2100)
    return parsed
  }
}
