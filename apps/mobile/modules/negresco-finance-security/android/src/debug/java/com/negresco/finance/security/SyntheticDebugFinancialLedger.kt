package com.negresco.finance.security

import net.zetetic.database.sqlcipher.SQLiteDatabase

/**
 * First functional native app slice, DEBUG only. No user input, real account,
 * reusable authorization, persistent user data or JS-visible key.
 * The caller owns the biometric-gated encrypted database handle.
 */
internal object SyntheticDebugFinancialLedger {
  enum class Category { SALARY, FOOD, TRANSPORT }
  data class Entry(val id: Long, val cents: Long, val category: Category)
  data class Overview(val entries: List<Entry>, val income: Long, val expense: Long) {
    val balance: Long get() = income - expense
  }

  // Explicit fixed demonstration, not real money or an arbitrary input API.
  private val fixture = listOf(
    Entry(1, 100_000, Category.SALARY),
    Entry(2, 12_500, Category.FOOD),
    Entry(3, 7_500, Category.TRANSPORT)
  )

  fun createDemo(db: SQLiteDatabase) {
    db.beginTransaction()
    try {
      db.execSQL("""CREATE TABLE synthetic_preview_entry(
        id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 3),
        cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
        category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')))""")
      for (entry in fixture) {
        db.execSQL("INSERT INTO synthetic_preview_entry(id,cents,category) VALUES (?,?,?)",
          arrayOf(entry.id, entry.cents, entry.category.name))
      }
      readDemo(db)
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  fun readDemo(db: SQLiteDatabase): Overview {
    val entries = mutableListOf<Entry>()
    db.rawQuery("SELECT id,cents,category,typeof(id),typeof(cents),typeof(category) FROM synthetic_preview_entry ORDER BY id LIMIT 4", null).use { c ->
      while (c.moveToNext()) {
        check(entries.size < 3 && c.getString(3) == "integer" &&
          c.getString(4) == "integer" && c.getString(5) == "text")
        entries.add(Entry(c.getLong(0), c.getLong(1), Category.valueOf(c.getString(2))))
      }
    }
    // Fixed synthetic fixture: a missing, extra, or altered row cannot pass.
    check(entries == fixture)
    return Overview(entries.toList(),
      entries.filter { it.category == Category.SALARY }.sumOf { it.cents },
      entries.filter { it.category != Category.SALARY }.sumOf { it.cents })
  }

  fun formatCents(cents: Long): String {
    require(cents >= 0)
    return "R$ " + (cents / 100) + "," + (cents % 100).toString().padStart(2, '0')
  }

  fun summary(value: Overview): String {
    check(value.entries == fixture && value.income == 100_000L && value.expense == 20_000L)
    return "DEMONSTRAÇÃO FICTÍCIA\nReceitas: " + formatCents(value.income) +
      "\nDespesas: " + formatCents(value.expense) + "\nSaldo: " + formatCents(value.balance) +
      "\nHistórico: salário, alimentação e transporte (3 registros)."
  }
}
