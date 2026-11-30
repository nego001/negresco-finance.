/**
 * Fase 1 — inspeção SOMENTE LEITURA do futuro módulo financeiro nativo.
 *
 * Não é um verificador de integridade, autenticidade ou autorização. O host
 * pode ser injetado ou falsificado pelo JavaScript. Mesmo uma resposta
 * aparentemente válida jamais libera banco, chave, biometria ou migração.
 */
export type NativeFinanceReadinessStatus =
  | 'unsupported-platform'
  | 'native-module-absent'
  | 'native-diagnostic-error'
  | 'native-lab-only';

export type NativeStorePresence = 'not-checked' | 'absent' | 'present-unverified' | 'unsafe-entry' | 'unavailable';

export type NativeRecordDiagnostic =
  | 'not-checked' | 'valid-untrusted' | 'migration-required'
  | 'invalid-locked' | 'version-locked' | 'pending-disable-locked'
  | 'lifecycle-revoked' | 'storage-error-locked';

export type NativeFinanceReadiness = Readonly<{
  status: NativeFinanceReadinessStatus;
  message: string;
  financialStorageAllowed: false;
  keyReleaseAllowed: false;
  migrationAllowed: false;
  storePresence: NativeStorePresence;
  recordDiagnostic: NativeRecordDiagnostic;
}>;

type NativeDiagnosticHost = Readonly<{
  getIntegrationInfo?: () => unknown | Promise<unknown>;
  inspectNativeLockStorePresence?: () => unknown | Promise<unknown>;
  inspectExistingNativeLockRecord?: () => unknown | Promise<unknown>;
}>;

function outcome(
  status: NativeFinanceReadinessStatus,
  message: string,
  storePresence: NativeStorePresence = 'not-checked',
  recordDiagnostic: NativeRecordDiagnostic = 'not-checked',
): NativeFinanceReadiness {
  return Object.freeze({
    status,
    message,
    financialStorageAllowed: false,
    keyReleaseAllowed: false,
    migrationAllowed: false,
    storePresence,
    recordDiagnostic,
  });
}

const integrationGateIds = Object.freeze([
  'key-custody', 'strong-authentication', 'encrypted-storage',
  'integrity-authority', 'transaction-recovery', 'physical-qa',
] as const);

// The bridge is untrusted. Recognize only a complete, fixed denial contract.
// No caller values are rendered, and even an exact match never grants access.
function reportsBlockedIntegration(info: unknown): boolean {
  if (info === null || typeof info !== 'object') return false;
  const candidate = info as {
    financialIntegrationRevision?: unknown;
    financialIntegrationMode?: unknown;
    financialIntegrationGates?: unknown;
    financialStorageAllowed?: unknown;
    keyReleaseAllowed?: unknown;
    migrationAllowed?: unknown;
  };
  if (candidate.financialIntegrationRevision !== 1 ||
      candidate.financialIntegrationMode !== 'HOLD_PRODUCTION_INTEGRATION' ||
      candidate.financialStorageAllowed !== false ||
      candidate.keyReleaseAllowed !== false ||
      candidate.migrationAllowed !== false) return false;
  const gates = candidate.financialIntegrationGates;
  if (gates === null || typeof gates !== 'object' || Array.isArray(gates)) return false;
  const keys = Object.keys(gates);
  return keys.length === integrationGateIds.length &&
    integrationGateIds.every(id =>
      Object.prototype.hasOwnProperty.call(gates, id) &&
      (gates as Record<string, unknown>)[id] === 'HOLD_NOT_PROVEN_IN_APP');
}

/**
 * Executar manualmente na tela Ajustes, nunca no boot ou em resposta
 * a uma solicitação de armazenamento. Não enviar dados financeiros ao host.
 *
 * O diagnóstico é apenas informativo: não tem como conceder autorização.
 */
export async function inspectNativeFinanceReadiness(
  platform: string,
  rawHost: unknown,
  diagnosticTimeoutMs = 5000,
): Promise<NativeFinanceReadiness> {
  if (platform !== 'android') {
    return outcome(
      'unsupported-platform',
      'Diagnóstico nativo Android indisponível nesta plataforma. Nenhuma proteção financeira foi habilitada.',
    );
  }

  if (rawHost === null || typeof rawHost !== 'object') {
    return outcome(
      'native-module-absent',
      'Proteção financeira nativa ainda não integrada ao aplicativo. SQLCipher e Keystore seguem em laboratório, fora deste APK.',
    );
  }

  // Reading a property on an untrusted native host may itself throw.
  // Keep this inside the fail-closed handler, including hostile JS proxies.
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const probe = (rawHost as NativeDiagnosticHost).getIntegrationInfo;
    if (typeof probe !== 'function') {
      return outcome(
        'native-module-absent',
        'Proteção financeira nativa ainda não integrada ao aplicativo. SQLCipher e Keystore seguem em laboratório, fora deste APK.',
      );
    }
    const duration = Number.isFinite(diagnosticTimeoutMs) && diagnosticTimeoutMs >= 1
      ? Math.min(diagnosticTimeoutMs, 5000) : 5000;

    // This is a manual, read-only probe. A lost reply must not keep Settings
    // busy indefinitely. The native request may still finish later, but its
    // result is ignored and NEVER becomes an authorization for JS/SQLCipher.
    const observations = await Promise.race([
      Promise.resolve().then(async () => {
        const info = await probe.call(rawHost);
        // Only reads optional metadata. The returned JS object is untrusted.
        const inspector = (rawHost as NativeDiagnosticHost).inspectNativeLockStorePresence;
        const file = typeof inspector === 'function' ? await inspector.call(rawHost) : null;
        let record: unknown = null;
        if (file && typeof file === 'object' &&
            (file as {status?: unknown}).status === 'PRESENT_UNVERIFIED') {
          const readRecord = (rawHost as NativeDiagnosticHost).inspectExistingNativeLockRecord;
          if (typeof readRecord === 'function') record = await readRecord.call(rawHost);
        }
        return {file, record, info};
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('diagnostic timeout')), duration);
      }),
    ]);
    // The only data projected to UI is a bounded set of UNVERIFIED labels.
    // A hostile JS/native host may forge all of these values.
    let presence: NativeStorePresence = 'not-checked';
    if (observations.file && typeof observations.file === 'object') {
      const status = (observations.file as {status?: unknown}).status;
      if (status === 'ABSENT') presence = 'absent';
      else if (status === 'PRESENT_UNVERIFIED') presence = 'present-unverified';
      else if (status === 'UNSAFE_ENTRY') presence = 'unsafe-entry';
      else if (status === 'UNAVAILABLE') presence = 'unavailable';
    }
    const labels: Record<NativeStorePresence, string> = {
      'not-checked': 'Arquivo DataStore não inspecionado.',
      absent: 'Nenhum arquivo nativo de bloqueio detectado nesta inspeção.',
      'present-unverified': 'Arquivo de bloqueio detectado, mas NÃO validado nem autenticado.',
      'unsafe-entry': 'Entrada de armazenamento potencialmente insegura. Não usar.',
      unavailable: 'Não foi possível verificar a presença do arquivo nativo.',
    };
    const recordLabels: Record<NativeRecordDiagnostic, string> = {
      'not-checked': '',
      'valid-untrusted': ' Registro tipado encontrado, mas NÃO autenticado e sem autorização.',
      'migration-required': ' Registro ausente: migração verificada ainda necessária.',
      'invalid-locked': ' Registro inválido: proteção permanece bloqueada.',
      'version-locked': ' Versão incompatível: proteção bloqueada.',
      'pending-disable-locked': ' Desativação pendente: proteção bloqueada.',
      'lifecycle-revoked': ' Leitura cancelada por saída da tela ou do aplicativo.',
      'storage-error-locked': ' Falha de leitura: proteção bloqueada.',
    };
    const allowedRecords: Record<string, NativeRecordDiagnostic> = {
      VALID_UNTRUSTED: 'valid-untrusted',
      MISSING_REQUIRES_VERIFIED_MIGRATION: 'migration-required',
      INVALID_LOCKED: 'invalid-locked',
      UNSUPPORTED_VERSION_LOCKED: 'version-locked',
      PENDING_DISABLE_LOCKED: 'pending-disable-locked',
      LIFECYCLE_REVOKED_LOCKED: 'lifecycle-revoked',
      STORAGE_ERROR_LOCKED: 'storage-error-locked',
    };
    const rawRecord = observations.record && typeof observations.record === 'object'
      ? (observations.record as {status?: unknown}).status : null;
    const recordDiagnostic: NativeRecordDiagnostic =
      typeof rawRecord === 'string' && Object.prototype.hasOwnProperty.call(allowedRecords, rawRecord)
        ? allowedRecords[rawRecord] : 'not-checked';
    // Capability claims are informational only. Never echo host-provided values
    // or use them as grants. Preserve the older three-method bridge.
    const info = observations.info;
    const bridge = info && typeof info === 'object' &&
      (info as {financialBridgeRevision?: unknown}).financialBridgeRevision === 1 &&
      (info as {financialBridgeMode?: unknown}).financialBridgeMode === 'BLOCKED_DIAGNOSTIC_ONLY'
      ? ' Contrato de operações financeiras nativas v1 anunciado; nenhuma operação liberada.'
      : '';
    const integration = reportsBlockedIntegration(info)
      ? ' Seis requisitos da integração financeira de produção permanecem não comprovados neste aplicativo: custódia de chaves, autenticação forte, armazenamento criptografado, autoridade de integridade, recuperação transacional e homologação física.'
      : '';
    return outcome(
      'native-lab-only',
      'Interface diagnóstica nativa encontrada. Integração financeira continua BLOQUEADA até testes de chaves, banco, recuperação e homologação física. ' +
        labels[presence] + recordLabels[recordDiagnostic] + bridge + integration,
      presence,
      recordDiagnostic,
    );
  } catch {
    return outcome(
      'native-diagnostic-error',
      'Falha ou tempo esgotado na consulta nativa. Nenhum dado financeiro foi acessado ou liberado.',
    );
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}
