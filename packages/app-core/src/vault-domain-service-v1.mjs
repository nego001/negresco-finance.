/**
 * Negresco Finance — FinancialVaultDomainService V1 (R01.3)
 *
 * Portable multiplatform domain service integrating existing shared domain
 * policies (auth-core session/step-up, app-core orchestrator/risk, audit-core
 * metadata-only events, contracts/financial-state-v1 FIN-01 reconciliation)
 * with the hardened NativeVaultStorageContractV1 + NativeOperationAuthority.
 *
 * Security invariants (fail-closed):
 * - Zero Node-only dependencies: portable across Android, Linux, Windows, macOS.
 * - Zero plaintext or in-memory fallback: rejects any adapter that allows
 *   plaintext fallback or omits required encrypted vault methods.
 * - Every persisted read/write or destructive operation requires BOTH:
 *   1. Unlocked, non-expired session passing evaluateSession + evaluateCapability
 *      (plus authorizeSensitiveAction step-up for export/restore/wipe);
 *   2. Single-use native-boundary authorization verified by NativeOperationAuthority.
 * - Locked, expired, cancelled or policy-denied sessions immediately lock the
 *   underlying vault adapter and throw VaultStorageError without swallowing errors.
 */
import {
  AuthState,
  SensitiveAction,
  authorizeSensitiveAction,
  evaluateSession,
} from '../../auth-core/src/session.mjs';
import { Capability, evaluateCapability } from './orchestrator.mjs';
import { createAuditEvent } from '../../audit-core/src/events.mjs';
import { reconcileFinancialState } from '../../contracts/src/financial-state-v1.mjs';
import {
  VaultErrorCode,
  VaultOperation,
  VaultStorageError,
  assertValidAccountId,
  assertValidVaultAdapter,
  assertVaultAuthority,
  validateFinancialEntries,
} from '../../security-core/src/native-vault-storage-contract-v1.mjs';

function toSafeAuditId(value, fallback = 'unknown') {
  const cleaned = String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Normalizes a persisted ledger row from either SQLCipher (snake_case)
 * or AuthenticatedAeadVaultStore (camelCase) into a canonical integer-cent entry.
 */
export function normalizePersistedEntry(row) {
  if (!row || typeof row !== 'object') {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Corrupted persisted ledger row');
  }
  const entryId = row.entryId ?? row.entry_id;
  const accountId = row.accountId ?? row.account_id;
  const amountCents = Number(row.amountCents ?? row.amount_cents);
  const currency = row.currency;
  const category = row.category;
  const description = row.description;
  const occurredAtMs = Number(row.occurredAtMs ?? row.occurred_at_ms);
  if (
    typeof entryId !== 'string' ||
    typeof accountId !== 'string' ||
    !Number.isSafeInteger(amountCents) ||
    typeof currency !== 'string' ||
    typeof category !== 'string' ||
    typeof description !== 'string' ||
    !Number.isSafeInteger(occurredAtMs)
  ) {
    throw new VaultStorageError(VaultErrorCode.INTEGRITY_CORRUPTION_DETECTED, 'Persisted ledger row failed schema validation');
  }
  return Object.freeze({
    entryId,
    accountId,
    amountCents,
    currency,
    category,
    description,
    occurredAtMs,
  });
}

function toIsoDateUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function toFin01Id(raw, fallbackPrefix) {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 63);
  if (/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(clean)) return clean;
  return `${fallbackPrefix}_${clean.replace(/^[^a-zA-Z0-9]+/, '') || '0'}`.slice(0, 64);
}

export class FinancialVaultDomainService {
  #accountId;
  #vaultAdapter;
  #authority;
  #auditSink;
  #sessionLocked = true;

  constructor({ accountId, vaultAdapter, authority, auditSink = null } = {}) {
    assertValidAccountId(accountId);
    const caps = assertValidVaultAdapter(vaultAdapter);
    if (caps.plaintextFallbackAllowed !== false) {
      throw new VaultStorageError(
        VaultErrorCode.PLAINTEXT_FALLBACK_FORBIDDEN,
        'Domain service refuses adapters allowing plaintext fallback'
      );
    }
    this.#authority = assertVaultAuthority(authority);
    this.#accountId = accountId;
    this.#vaultAdapter = vaultAdapter;
    this.#auditSink = typeof auditSink === 'function' ? auditSink : null;
  }

  get accountId() {
    return this.#accountId;
  }

  get isLocked() {
    return this.#sessionLocked;
  }

  get capabilities() {
    return this.#vaultAdapter.capabilities;
  }

  #emitAudit(type, correlationId, actorId, reasonCode, nowMs) {
    if (!this.#auditSink) return;
    const event = createAuditEvent(
      {
        type,
        correlationId: toSafeAuditId(correlationId, 'vault_op'),
        actorId: toSafeAuditId(actorId, 'anonymous'),
        reasonCode: toSafeAuditId(reasonCode, 'UNKNOWN'),
      },
      nowMs
    );
    this.#auditSink(event);
  }

  async #autoLockAndThrow(code, message, { auditType = 'SESSION_DENIED', correlationId = 'vault_op', actorId = 'anonymous', reasonCode = code, nowMs = Date.now() } = {}) {
    this.#sessionLocked = true;
    await this.#vaultAdapter.lock();
    this.#emitAudit(auditType, correlationId, actorId, reasonCode, nowMs);
    throw new VaultStorageError(code, message);
  }

  /**
   * Enforces session validity, orchestrator policy (scopes + device risk),
   * AbortSignal cancellation, and optional step-up authentication before any
   * vault adapter call. Auto-locks on denial.
   */
  async #enforceDomainPolicy({
    session,
    environment = null,
    requireStepUp = false,
    stepUp = null,
    requireUnlocked = true,
    operation = 'vault',
    nowMs = Date.now(),
    signal = null,
  } = {}) {
    if (signal?.aborted) {
      await this.#autoLockAndThrow(
        VaultErrorCode.OPERATION_CANCELLED,
        'Operation aborted at domain boundary',
        { auditType: 'POLICY_DENIED', correlationId: operation, actorId: session?.userId, reasonCode: 'OPERATION_CANCELLED', nowMs }
      );
    }
    const sessionEval = evaluateSession(session, nowMs);
    if (sessionEval.state !== AuthState.UNLOCKED) {
      const errCode = sessionEval.state === AuthState.EXPIRED
        ? VaultErrorCode.AUTHORIZATION_EXPIRED
        : VaultErrorCode.VAULT_LOCKED;
      await this.#autoLockAndThrow(
        errCode,
        `Session denied (${sessionEval.reason})`,
        { auditType: 'SESSION_DENIED', correlationId: operation, actorId: session?.userId, reasonCode: sessionEval.reason, nowMs }
      );
    }
    if (requireUnlocked && this.#sessionLocked) {
      this.#emitAudit('SESSION_DENIED', operation, session.userId, 'VAULT_SESSION_LOCKED', nowMs);
      throw new VaultStorageError(VaultErrorCode.VAULT_LOCKED, 'Domain vault session is locked; unlockAccount required');
    }

    const env = environment || { session, scopes: ['finance.read'], signals: {} };
    const effectiveEnv = { ...env, session };
    const capDecision = evaluateCapability(
      { capability: Capability.VIEW, userId: session.userId },
      effectiveEnv,
      nowMs
    );
    if (!capDecision.allowed) {
      await this.#autoLockAndThrow(
        VaultErrorCode.INVALID_AUTHORIZATION,
        `Domain capability policy denied (${capDecision.reason})`,
        { auditType: 'POLICY_DENIED', correlationId: operation, actorId: session.userId, reasonCode: capDecision.reason, nowMs }
      );
    }

    if (requireStepUp) {
      const stepDecision = authorizeSensitiveAction(
        {
          session,
          action: SensitiveAction.EXPORT_DATA,
          stepUp: stepUp ?? effectiveEnv.stepUp,
        },
        nowMs
      );
      if (!stepDecision.allowed) {
        await this.#autoLockAndThrow(
          VaultErrorCode.DESTRUCTIVE_AUTHORIZATION_REQUIRED,
          `Step-up authorization required (${stepDecision.reason})`,
          { auditType: 'POLICY_DENIED', correlationId: operation, actorId: session.userId, reasonCode: stepDecision.reason, nowMs }
        );
      }
    }

    this.#emitAudit('POLICY_ALLOWED', operation, session.userId, 'DOMAIN_POLICY_OK', nowMs);
    return Object.freeze({ userId: session.userId });
  }

  /**
   * Issues a single-use native authorization token via the bound NativeOperationAuthority.
   */
  async issueNativeAuthorization({ operation, ttlMs = 30_000, nowMs = Date.now(), signal = null } = {}) {
    return this.#authority.issue({
      accountId: this.#accountId,
      operation,
      ttlMs,
      nowMs,
      signal,
    });
  }

  async unlockAccount({ session, environment = null, auth, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: false,
      operation: VaultOperation.OVERVIEW,
      nowMs,
      signal,
    });
    const result = await this.#vaultAdapter.open(auth, { nowMs, signal });
    this.#sessionLocked = false;
    return result;
  }

  async lockSession() {
    this.#sessionLocked = true;
    return this.#vaultAdapter.lock();
  }

  async recordEntries({ session, environment = null, auth, entries, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: true,
      operation: VaultOperation.APPEND,
      nowMs,
      signal,
    });
    // Validate integer-cent entries at domain boundary before touching storage
    const validated = validateFinancialEntries(entries, this.#accountId);
    return this.#vaultAdapter.appendTransaction(auth, validated, { nowMs, signal });
  }

  async getAccountOverview({ session, environment = null, auth, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: true,
      operation: VaultOperation.OVERVIEW,
      nowMs,
      signal,
    });
    return this.#vaultAdapter.getOverview(auth, { nowMs, signal });
  }

  async listAccountEntries({ session, environment = null, auth, limit = 50, offset = 0, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: true,
      operation: VaultOperation.HISTORY,
      nowMs,
      signal,
    });
    const res = await this.#vaultAdapter.getHistory(auth, { limit, offset, nowMs, signal });
    const normalized = (res.entries || []).map(normalizePersistedEntry);
    return Object.freeze({
      accountId: this.#accountId,
      entries: Object.freeze(normalized),
    });
  }

  /**
   * Reconciles persisted integer-cent vault entries using FIN-01 reconcileFinancialState.
   */
  async reconcileAccountState({
    session,
    environment = null,
    auth,
    openingDate,
    asOf,
    openingCents = 0,
    reservations = [],
    limit = 500,
    nowMs = Date.now(),
    signal = null,
  } = {}) {
    const listed = await this.listAccountEntries({ session, environment, auth, limit, offset: 0, nowMs, signal });
    const finAccountId = toFin01Id(this.#accountId, 'acct');
    const finEntries = listed.entries
      .filter(e => e.amountCents !== 0)
      .map((e, idx) => ({
        id: toFin01Id(e.entryId, `ent${idx}`),
        accountId: finAccountId,
        date: toIsoDateUtc(e.occurredAtMs),
        kind: e.amountCents > 0 ? 'INCOME' : 'EXPENSE',
        amountCents: Math.abs(e.amountCents),
        categoryId: toFin01Id(e.category, 'cat'),
      }));

    const dates = finEntries.map(e => e.date).sort();
    const resolvedOpening = openingDate || dates[0] || toIsoDateUtc(nowMs);
    const resolvedAsOf = asOf || dates[dates.length - 1] || resolvedOpening;

    const reconciled = reconcileFinancialState({
      asOf: resolvedAsOf,
      openingDate: resolvedOpening,
      accounts: [{ id: finAccountId, openingCents }],
      entries: finEntries,
      reservations: reservations.map(r => ({ ...r, accountId: finAccountId })),
    });
    return Object.freeze({
      accountId: this.#accountId,
      entryCount: listed.entries.length,
      reconciled,
    });
  }

  async recoverOperationReceipt({ session, environment = null, auth, targetOperationId, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: true,
      operation: VaultOperation.RECOVER_RECEIPT,
      nowMs,
      signal,
    });
    return this.#vaultAdapter.recoverReceipt(auth, targetOperationId, { nowMs, signal });
  }

  async verifyVaultIntegrity({ session, environment = null, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireUnlocked: true,
      operation: 'verify_integrity',
      nowMs,
      signal,
    });
    return this.#vaultAdapter.verifyIntegrity({ signal });
  }

  async exportBackup({ session, environment = null, stepUp = null, auth, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireStepUp: true,
      stepUp,
      requireUnlocked: true,
      operation: VaultOperation.EXPORT,
      nowMs,
      signal,
    });
    return this.#vaultAdapter.exportEncryptedBackup(auth, { nowMs, signal });
  }

  async restoreBackup({ session, environment = null, stepUp = null, auth, backupBytes, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireStepUp: true,
      stepUp,
      requireUnlocked: false,
      operation: VaultOperation.RESTORE,
      nowMs,
      signal,
    });
    const res = await this.#vaultAdapter.restoreEncryptedBackup(auth, backupBytes, { nowMs, signal });
    this.#sessionLocked = false;
    return res;
  }

  async wipeAccountVault({ session, environment = null, stepUp = null, auth, nowMs = Date.now(), signal = null } = {}) {
    await this.#enforceDomainPolicy({
      session,
      environment,
      requireStepUp: true,
      stepUp,
      requireUnlocked: false,
      operation: VaultOperation.WIPE,
      nowMs,
      signal,
    });
    const res = await this.#vaultAdapter.wipe(auth, { nowMs, signal });
    this.#sessionLocked = true;
    return res;
  }
}
