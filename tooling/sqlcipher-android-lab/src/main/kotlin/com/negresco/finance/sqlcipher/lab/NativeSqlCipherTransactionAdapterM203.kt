package com.negresco.finance.sqlcipher.lab

/**
 * Isolated laboratory adapter. Owns only a scoped reference to the existing
 * keyed ledger. No Expo export, key acquisition, new schema or authorization.
 * Callers must close the ledger; this adapter never grants access.
 */
internal class NativeSqlCipherTransactionAdapterM203(private val ledger: SyntheticFinancialLedger) {
  sealed interface Request {
    data object Overview : Request
    data object VerifyFullIntegrity : Request
    data class History(val afterId: Long = 0, val limit: Int = 25,
      val category: SyntheticFinancialLedger.Category? = null) : Request
    data class Append(val operationId: String, val entries: List<SyntheticFinancialLedger.Entry>) : Request
    data class Recover(val operationId: String, val entries: List<SyntheticFinancialLedger.Entry>) : Request
    data class AssessRecovery(val operationId: String, val entries: List<SyntheticFinancialLedger.Entry>) : Request
  }
  sealed interface Result {
    data class Overview(val totals: SyntheticFinancialLedger.Totals) : Result
    data class VerifyFullIntegrity(val snapshot: SyntheticFinancialLedger.StrictIntegritySnapshot) : Result
    data class History(val page: SyntheticFinancialLedger.HistoryPage) : Result
    data class Append(val receipt: SyntheticFinancialLedger.IdentifiedReceipt) : Result
    data class Recover(val receipt: SyntheticFinancialLedger.AppendReceipt?) : Result
    data class AssessRecovery(val assessment: SyntheticFinancialLedger.RecoveryAssessment) : Result
  }
  // All underlying validation, transaction ownership and bounds remain native.
  fun execute(request: Request): Result = when (request) {
    Request.Overview -> Result.Overview(ledger.totals())
    Request.VerifyFullIntegrity -> Result.VerifyFullIntegrity(ledger.auditFullyIdentifiedFixtureOnly())
    is Request.History -> Result.History(ledger.history(request.afterId, request.limit, request.category))
    is Request.Append -> Result.Append(ledger.appendIdentifiedBatch(request.operationId, request.entries))
    is Request.Recover -> Result.Recover(ledger.recoverIdentifiedBatch(request.operationId, request.entries))
    is Request.AssessRecovery -> Result.AssessRecovery(ledger.assessIdentifiedBatch(request.operationId, request.entries))
  }
}
