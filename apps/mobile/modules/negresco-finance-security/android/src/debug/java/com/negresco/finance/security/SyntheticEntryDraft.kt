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
  fun parse(amount: String, category: Category, description: String, date: String): Entry {
    require(money.matches(amount))
    val parts = amount.split(',')
    val cents = parts[0].toLong() * 100 + (parts.getOrNull(1)?.padEnd(2, '0')?.toLong() ?: 0L)
    require(cents in 1L..100_000_000L)
    require(description.length in 1..120 && description == description.trim())
    require(description.codePoints().allMatch { cp ->
      Character.isLetterOrDigit(cp) || Character.getType(cp) == Character.NON_SPACING_MARK.toInt() ||
        cp in setOf(32,45,46,44,47,40,41,38,39)
    })
    require(description.codePoints().anyMatch { Character.isLetterOrDigit(it) })
    require(datePattern.matches(date))
    val parsed = LocalDate.parse(date,dateFormat)
    require(parsed.year in 1900..2100)
    return Entry(cents,category,description,parsed)
  }
}
