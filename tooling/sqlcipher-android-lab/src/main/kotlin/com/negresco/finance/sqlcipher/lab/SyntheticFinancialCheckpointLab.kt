package com.negresco.finance.sqlcipher.lab

/** Independently retained test checkpoint, NOT an authenticated live authority.
 * Never accepts a match as authorization to unlock, restore, or write. */
internal data class SyntheticFinancialCheckpointLab(
  val rowCount: Long, val operationCount: Int, val sha256: String
) {
  init {
    require(rowCount in 0L..1000L && operationCount in 0..rowCount.toInt())
    require(sha256.matches(Regex("[0-9a-f]{64}")))
  }
  enum class Decision {
    MATCH_FIXTURE_ONLY, DENY_OLDER, DENY_DIVERGENT,
    HOLD_UNCHECKPOINTED_NEWER, HOLD_NO_INDEPENDENT_CHECKPOINT
  }
  fun compareWithRetainedFixture(retained: SyntheticFinancialCheckpointLab?): Decision {
    if (retained == null) return Decision.HOLD_NO_INDEPENDENT_CHECKPOINT
    if (rowCount < retained.rowCount || operationCount < retained.operationCount) return Decision.DENY_OLDER
    if (rowCount > retained.rowCount || operationCount > retained.operationCount) return Decision.HOLD_UNCHECKPOINTED_NEWER
    return if (sha256 == retained.sha256) Decision.MATCH_FIXTURE_ONLY else Decision.DENY_DIVERGENT
  }
}
