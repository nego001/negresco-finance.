"""M183: require every actual synthetic finance JNI scenario."""
import sys
from sqlcipher_runtime_report_m182 import verify
CLASS="com.negresco.finance.sqlcipher.lab.SyntheticFinancialLedgerInstrumentedTest"
EXPECTED=frozenset((
    "integerTotalsSurviveKeyedReopen",
    "duplicateExistingIdRollsBackEntireBatch",
    "invalidAmountAndDuplicateBatchRejectedBeforeWrite",
    "closedLedgerRejectsAccess",
    "wrongKeyCannotReadPersistedFinancialFixture",
    "emptyOrLegacyDatabaseNeverMigratesImplicitly",
    "historyUsesStableIdOrderAndExactCursor",
    "historyCategoryFilterPaginatesOnlyMatchingEntries",
    "historyAndLookupPersistAfterReopen",
    "historyRejectsInvalidParametersAndClosedHandle",
    "historyDoesNotExposeRolledBackEntries",
    "analyticsEmptyAndIncomeOnlyHaveNoExpenseShare",
    "analyticsGroupedAmountsAndSharesPersistAfterReopen",
    "analyticsRoundingComplementAndLargestTieAreDeterministic",
    "analyticsOneExpenseCategoryReceivesAllShare",
    "analyticsRollbacksDoNotChangeGroupsAndCloseDeniesRead",
    "analyticsLargeAmountsRetainIntegerPrecision",
    "concurrentSameHandleCommitsEachDistinctBatchExactlyOnce",
    "independentConnectionsCommitDistinctBatchesWithoutLostUpdate",
    "independentConnectionsDuplicateRaceRollsBackLosingBatch",
    "independentConnectionsCannotExceedSharedCapacity",
    "receiptReportsOnlyCommittedBatchAndRejectsOversizedInput",
    "recoveryObservesExactBatchAfterKeyedReopen",
    "recoveryObservesAbsentBatchWithoutCreatingRows",
    "recoveryDistinguishesPartialMatchFromConflict",
    "recoveryAfterDuplicateRollbackNeverReportsFullMatch",
    "recoveryRejectsInvalidBatchAndClosedConnection",
    "recoveryReconcilesMaximumBatchAcrossIndependentConnections",
    "biometricFinancialAppendRejectsMalformedFrameWithoutChangingLedger",
    "biometricFinancialAppendRejectsStoppedActivityBeforeKeyAccess",
    "biometricFinancialAppendRejectsInvalidBatchBeforePromptOrDatabaseCreation",
    "identifiedReplayReturnsOriginalReceiptAfterReopenAndLaterWrite",
    "identifiedConflictingPayloadNeverChangesExistingLedger",
    "identifiedFailedBatchLeavesNoReceiptAndNoPartialRows",
    "identifiedIndependentConnectionsRaceReturnsOneCommitAndOneReplay",
    "identifiedInvalidIdAndClosedHandleAreRejected",
    "identifiedOldSchemaIsRefusedWithoutImplicitMigration",
    "killedFinancialProcessBeforeCommitRollsBackRowsAndReceipt",
    "killedFinancialProcessAfterCommitRecoversOriginalReceiptWithoutDuplicate",
    "recoveryAssessmentDistinguishesMissingReceiptFromMatchingRows",
    "identifiedBiometricRejectsInvalidIdBeforePromptOrOpening",
    "identifiedBiometricRejectsStoppedActivityEvenForExistingReceipt",
    "identifiedBiometricRejectsMalformedEnvelopeWithoutReservingOperationId",
    "integrityAuditAcceptsMixedIdentifiedAndUnassignedRows",
    "integrityAuditRejectsMissingIdentifiedRow",
    "integrityAuditRejectsChangedIdentifiedRow",
    "integrityAuditRejectsInvalidCanonicalPayload",
    "integrityAuditRejectsDuplicateClaimOfSameRows",
    "integrityAuditRejectsInconsistentReceiptEvenWithPlausibleTotals",
    "integrityAuditDeniesClosedConnection",
    "financialCheckpointStableAcrossKeyedReopen",
    "financialCheckpointDetectsRestoredOlderAuthenticatedDatabase",
    "financialCheckpointDetectsSameCountDifferentLogicalContent",
    "financialCheckpointIncludesOperationIdentityAndReceipt",
    "financialCheckpointHoldsMissingOrUncheckpointedNewerState",
    "authorityDiagnosticMatchesActualSqlcipherSnapshot",
    "authorityDiagnosticRejectsRestoredOlderEncryptedSnapshot",
    "authorityDiagnosticRejectsWrongSignerAndMissingPin",
    "authorityDiagnosticHoldsAbsentResponseAndRejectsReplay",
    "authorityDiagnosticRejectsConcurrentCheckpointChange",
    "authorityBiometricDiagnosticRejectsMalformedFrameWithoutResponder",
    "authorityBiometricDiagnosticRejectsStoppedActivityWithoutResponder",
))
if __name__=="__main__":
    try:
        if len(sys.argv)!=2:
            raise RuntimeError("report path required")
        count=verify(sys.argv[1],EXPECTED,CLASS)
        print("PASS (LAB): M183 actual SQLCipher financial ledger "+str(count)+"/"+str(len(EXPECTED))+" scenarios, zero skips")
    except Exception:
        print("BLOCK (LAB): M183 financial ledger runtime incomplete",file=sys.stderr)
        raise SystemExit(1)
