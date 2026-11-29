package com.negresco.finance.security

import java.sql.Connection
import java.sql.DriverManager
import java.util.UUID
import com.negresco.finance.security.SyntheticFinancialEngineM200.*

// Disposable PostgreSQL fixture only. No app dependencies or real data.
internal class TransactionalFinancialAdapterM202 private constructor(private val schema: String) {
  enum class Fault { NONE, BEFORE_COMMIT, AFTER_COMMIT }
  private val url = requireNotNull(System.getenv("NEGRESCO_LAB_PG_URL"))
  init {
    require(url == "jdbc:postgresql://localhost:5432/negresco_sec05c_lab")
    require(schema.matches(Regex("m202_[a-f0-9]{32}")))
  }
  companion object {
    fun create(): TransactionalFinancialAdapterM202 {
      val fixture = TransactionalFinancialAdapterM202("m202_" + UUID.randomUUID().toString().replace("-", ""))
      fixture.transaction { db ->
        db.createStatement().use { s ->
          s.execute("CREATE SCHEMA ${fixture.schema}")
          s.execute("CREATE TABLE ${fixture.schema}.head (singleton boolean PRIMARY KEY CHECK(singleton), balance bigint NOT NULL, count bigint NOT NULL CHECK(count>=0))")
          s.execute("INSERT INTO ${fixture.schema}.head VALUES (true,0,0)")
          s.execute("""CREATE TABLE ${fixture.schema}.receipts (
            id text PRIMARY KEY CHECK(id ~ '^[A-Za-z0-9-]{1,64}$'),
            kind text NOT NULL CHECK(kind IN ('INCOME','EXPENSE')),
            cents bigint NOT NULL CHECK(cents>0),
            sequence bigint UNIQUE NOT NULL CHECK(sequence>0),
            balance bigint NOT NULL)""")
        }
      }
      return fixture
    }
    fun reopen(schema: String) = TransactionalFinancialAdapterM202(schema)
  }
  fun fixtureName() = schema
  private fun connect() = DriverManager.getConnection(url, System.getenv("PGUSER") ?: "postgres", requireNotNull(System.getenv("PGPASSWORD")))
  private fun <T> transaction(action: (Connection) -> T): T = connect().use { db ->
    db.autoCommit = false
    db.transactionIsolation = Connection.TRANSACTION_READ_COMMITTED
    try {
      val result = action(db)
      db.commit()
      result
    } catch (e: Throwable) {
      try { db.rollback() } catch (rollback: Exception) { e.addSuppressed(rollback) }
      throw e
    }
  }
  private class InjectedRollback : RuntimeException()
  private fun find(db: Connection, id: String): Receipt? =
    db.prepareStatement("SELECT kind,cents,sequence,balance FROM $schema.receipts WHERE id=?").use { ps ->
      ps.setString(1,id)
      ps.executeQuery().use { rs ->
        if (!rs.next()) null else Receipt(Entry(id,Kind.valueOf(rs.getString(1)),rs.getLong(2)),rs.getLong(3),rs.getLong(4))
      }
    }
  private fun head(db: Connection, lock: Boolean): Pair<Long,Long> =
    db.createStatement().use { s ->
      s.executeQuery("SELECT balance,count FROM $schema.head WHERE singleton" + if (lock) " FOR UPDATE" else "").use { rs ->
        check(rs.next()); rs.getLong(1) to rs.getLong(2)
      }
    }
  fun append(entry: Entry, fault: Fault = Fault.NONE): Result {
    if (!entry.id.matches(Regex("[A-Za-z0-9-]{1,64}")) || entry.cents <= 0) return Result(Status.INVALID)
    val result = try {
      transaction { db ->
        val (balance,count) = head(db,true)
        val previous = find(db,entry.id)
        if (previous != null) return@transaction if (previous.entry == entry) Result(Status.REPLAY,previous) else Result(Status.CONFLICT)
        val next = try {
          val sum = if (entry.kind == Kind.INCOME) Math.addExact(balance,entry.cents) else Math.subtractExact(balance,entry.cents)
          sum to Math.addExact(count,1L)
        } catch (_: ArithmeticException) { return@transaction Result(Status.OVERFLOW) }
        val receipt = Receipt(entry,next.second,next.first)
        db.prepareStatement("INSERT INTO $schema.receipts(id,kind,cents,sequence,balance) VALUES (?,?,?,?,?)").use { ps ->
          ps.setString(1,entry.id); ps.setString(2,entry.kind.name); ps.setLong(3,entry.cents)
          ps.setLong(4,receipt.sequence); ps.setLong(5,receipt.balance); check(ps.executeUpdate()==1)
        }
        db.prepareStatement("UPDATE $schema.head SET balance=?,count=? WHERE singleton").use { ps ->
          ps.setLong(1,next.first); ps.setLong(2,next.second); check(ps.executeUpdate()==1)
        }
        if (fault == Fault.BEFORE_COMMIT) throw InjectedRollback()
        Result(Status.APPLIED,receipt)
      }
    } catch (_: InjectedRollback) { return Result(Status.INTERRUPTED) }
    return if (fault == Fault.AFTER_COMMIT && result.status == Status.APPLIED) Result(Status.INTERRUPTED) else result
  }
  fun recover(id: String): Result = transaction { db -> find(db,id)?.let { Result(Status.REPLAY,it) } ?: Result(Status.MISSING) }
  fun overview(): Overview = transaction { db -> val (balance,count)=head(db,false); Overview(balance,Math.toIntExact(count)) }
  fun history(): List<Receipt> = transaction { db ->
    db.createStatement().use { s ->
      s.executeQuery("SELECT id,kind,cents,sequence,balance FROM $schema.receipts ORDER BY sequence").use { rs ->
        buildList { while(rs.next()) add(Receipt(Entry(rs.getString(1),Kind.valueOf(rs.getString(2)),rs.getLong(3)),rs.getLong(4),rs.getLong(5))) }
      }
    }
  }
  fun destroyFixture() = transaction { db -> db.createStatement().use { it.execute("DROP SCHEMA $schema CASCADE") }; Unit }
}
