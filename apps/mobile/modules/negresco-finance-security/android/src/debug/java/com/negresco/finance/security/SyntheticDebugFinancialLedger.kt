package com.negresco.finance.security

import net.zetetic.database.sqlcipher.SQLiteDatabase

/** DEBUG-only financial demonstration with bounded preset entries.
 * No real account, arbitrary financial input, user database or JS-visible key.
 * The caller owns the biometric-gated encrypted database handle.
 */
internal object SyntheticDebugFinancialLedger {
  enum class Category(val label: String) {
    SALARY("Salário"), FOOD("Alimentação"), TRANSPORT("Transporte")
  }
  data class Entry(val id: Long, val cents: Long, val category: Category)
  data class Overview(val entries: List<Entry>, val income: Long, val expense: Long) {
    val balance: Long get() = income - expense
  }

  private val fixture = listOf(
    Entry(1, 100_000, Category.SALARY),
    Entry(2, 12_500, Category.FOOD),
    Entry(3, 7_500, Category.TRANSPORT)
  )

  // IDs and amounts are fixed, never supplied by JS or editable by the user.
  enum class Preset(val entry: Entry, val label: String) {
    EXTRA_INCOME(Entry(4, 25_000, Category.SALARY), "Receita fictícia: R$ 250,00"),
    EXTRA_FOOD(Entry(5, 3_500, Category.FOOD), "Alimentação fictícia: R$ 35,00"),
    EXTRA_TRANSPORT(Entry(6, 1_500, Category.TRANSPORT), "Transporte fictício: R$ 15,00")
  }

  private fun expected(selection: Set<Preset>): List<Entry> =
    fixture + Preset.entries.filter { it in selection }.map { it.entry }

  private fun insert(db: SQLiteDatabase, entry: Entry) {
    db.execSQL("INSERT INTO synthetic_preview_entry(id,cents,category) VALUES (?,?,?)",
      arrayOf(entry.id, entry.cents, entry.category.name))
  }

  fun createDemo(db: SQLiteDatabase) {
    db.beginTransaction()
    try {
      db.execSQL("""CREATE TABLE synthetic_preview_entry(
        id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 6),
        cents INTEGER NOT NULL CHECK(typeof(cents)='integer' AND cents BETWEEN 1 AND 100000000),
        category TEXT NOT NULL CHECK(category IN ('SALARY','FOOD','TRANSPORT')))""")
      fixture.forEach { insert(db, it) }
      readDemo(db)
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  /** One atomic registration batch, bound to the exact initial fixture.
   * Replays or inconsistent pre-existing rows are rejected, never overwritten.
   */
  fun appendPresets(db: SQLiteDatabase, selection: Set<Preset>): Overview {
    val chosen = selection.toSet()
    require(chosen.isNotEmpty())
    db.beginTransaction()
    try {
      readDemo(db)
      Preset.entries.filter { it in chosen }.forEach { insert(db, it.entry) }
      val overview = readDemo(db, chosen)
      db.setTransactionSuccessful()
      return overview
    } finally { db.endTransaction() }
  }

  /** Append only previously absent presets to an existing verified ledger.
   * A mixed duplicate/new batch is rejected in its entirety. */
  fun appendSavedPresets(db: SQLiteDatabase, selection: Set<Preset>): Overview {
    val chosen = selection.toSet()
    require(chosen.isNotEmpty())
    db.beginTransaction()
    try {
      val (_, existing) = readSavedDemo(db)
      check(existing.intersect(chosen).isEmpty()) { "duplicate synthetic preset" }
      Preset.entries.filter { it in chosen }.forEach { insert(db, it.entry) }
      val result = readDemo(db, existing + chosen)
      db.setTransactionSuccessful()
      return result
    } finally { db.endTransaction() }
  }

  private fun readRows(db: SQLiteDatabase): List<Entry> {
    val entries = mutableListOf<Entry>()
    db.rawQuery("SELECT id,cents,category,typeof(id),typeof(cents),typeof(category) FROM synthetic_preview_entry ORDER BY id LIMIT 7", null).use { c ->
      while (c.moveToNext()) {
        check(entries.size < 6 && c.getString(3) == "integer" &&
          c.getString(4) == "integer" && c.getString(5) == "text")
        entries.add(Entry(c.getLong(0), c.getLong(1), Category.valueOf(c.getString(2))))
      }
    }
    return entries.toList()
  }

  fun readDemo(db: SQLiteDatabase, selection: Set<Preset> = emptySet()): Overview {
    val entries = readRows(db)
    check(entries == expected(selection.toSet()))
    return overview(entries)
  }

  /** Reopening a saved Debug fixture: accept only an exact known subset,
   * not arbitrary amounts, new categories, or missing base rows. */
  fun readSavedDemo(db: SQLiteDatabase): Pair<Overview, Set<Preset>> {
    val rows = readRows(db)
    val selected = Preset.entries.filter { it.entry in rows }.toSet()
    check(rows == expected(selected))
    return overview(rows) to selected
  }

  private fun overview(entries: List<Entry>): Overview =
    Overview(entries.toList(),
      entries.filter { it.category == Category.SALARY }.sumOf { it.cents },
      entries.filter { it.category != Category.SALARY }.sumOf { it.cents })

  fun formatCents(cents: Long): String {
    require(cents >= 0)
    return "R$ " + (cents / 100) + "," + (cents % 100).toString().padStart(2, '0')
  }

  fun summary(value: Overview, selection: Set<Preset> = emptySet()): String {
    check(value.entries == expected(selection))
    check(value.income == value.entries.filter { it.category == Category.SALARY }.sumOf { it.cents })
    check(value.expense == value.entries.filter { it.category != Category.SALARY }.sumOf { it.cents })
    return "DEMONSTRAÇÃO FICTÍCIA\nReceitas: " + formatCents(value.income) +
      "\nDespesas: " + formatCents(value.expense) + "\nSaldo: " + formatCents(value.balance) +
      "\nHistórico (" + value.entries.size + " registros):\n" +
      value.entries.joinToString("\n") { entry ->
        entry.category.label + ": " +
          (if (entry.category == Category.SALARY) "+ " else "- ") + formatCents(entry.cents)
      }
  }
}
