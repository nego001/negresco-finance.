# R02.1 — Inventário, Lacunas Reais e Plano GUT (Integridade e Recuperação — `P0-3 SEC-05K`)

- **Data:** 12/12/2026
- **Gate ativo:** `R02 IN_PROGRESS` (`R00 DONE`, `R01 TECH_COMPLETE_EXTERNAL_QA_BLOCKED`, `R03–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `b049330e4d355918c0c980ad26a846e24da41a7f` (CI Run `48929059232` `5/5 SUCCESS`)

## 1. Critério canônico da R02 (auditoria mestre `docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md`)
- **Escopo:** `P0-3 SEC-05K: autoridade independente, anti-rollback, recibos, recuperação entre aparelhos`
- **Critério de aceite:** `Autoridade externa demonstrada ou decisão explícita de escopo local limitado`

## 2. Inventário do que já existe no repositório (reaproveitamento primeiro)
1. **Base integrada de R01 (real e verificada no CachyOS + CI `5/5`):**
   - `packages/security-core/src/native-vault-storage-contract-v1.mjs` (`NativeOperationAuthority` com epoch por processo + HMAC-SHA256 + single-use)
   - `packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs` (`SqlCipherNativeVaultAdapter` com `sqlcipher 4.18.0`, backup WAL `sqlcipher_export`, staging restore com rollback; `AuthenticatedAeadVaultStore`)
   - `packages/app-core/src/vault-domain-service-v1.mjs` (`FinancialVaultDomainService`, ESM puro multiplataforma)
2. **Artefatos de laboratório Android / JVM já existentes (isolados, NÃO integrados ao produto):**
   - `apps/mobile/modules/negresco-finance-security/android/src/androidTest/.../SyntheticAtomicMigrationJournal.kt` e `SyntheticJournalIndependentWitness.kt`: harness `AtomicFile` de 2 arquivos locais para detectar rollback unilateral (SHA-256 sem chave; explicitamente **não** resiste a restauração conjunta dos dois arquivos).
   - `docs/security/P0_FINANCIAL_AUTHORITY_M213.md` (`M213`): snapshot auditado somente leitura + assinador Ed25519 local de diagnóstico (`HOLD`-only; explicitamente *"local test inputs, not a deployed authority, secure pin distribution, durable monotonic revision store, online freshness protocol or hardware attestation"*).
   - `tooling/native-lock-spike/` (`SEC-05K`, `docs/security/SEC_05K_DURABLE_REKEY_JOURNAL_LAB.md`): laboratórios JVM descartáveis cobrindo journal 2-fases (`PREPARED`/`COMMITTED`), kit de recuperação offline, envelope portável, recuperação após perda total de dispositivos, CAS de geração, desafios assinados e provas Merkle RFC 9162 (`tests/security-*-contract.test.mjs`, `tests/sqlcipher_financial_checkpoint_m193.test.mjs`, `tests/sqlcipher_financial_checkpoint_cas_m194.test.mjs`, `tests/sqlcipher_financial_recovery_m187.test.mjs`).
   - `docs/SECURITY_AI_RECOVERY_ARCHITECTURE_V1.md`: diretrizes de recuperação multicaminho (chave de alta entropia, segredo mestre, FIDO2/WebAuthn, contêiner cifrado, revogação e rekey).

## 3. Lacunas reais identificadas para fechar a R02
1. **Autoridade externa/independente (`P0-3 SEC-05K`) vs. assinador local de diagnóstico:** `M213` e `SEC-05K` vivem apenas em laboratórios isolados (`src/androidTest`, `tooling/native-lock-spike`) e `authority-postgres-lab` está inerte. Falta o contrato integrado em `packages/security-core/` (`IndependentRecoveryAuthorityV1`) com Ed25519 por domínio, nonce 32 bytes, CAS monotônico linearizável de `(accountId, vaultGeneration, checkpointSeq)` e distinção criptográfica explícita entre **autoridade externa independente** e **modo local limitado**.
2. **Proteção anti-rollback durável no cofre real:** `SqlCipherNativeVaultAdapter` e `AuthenticatedAeadVaultStore` validam integridade e `accountId` no restore, mas ainda não persistem nem impõem `vaultGeneration` / `checkpointSeq` monotônicos vinculados a recibos assinados e testemunha/autoridade independente — permitindo replay de um backup antigo válido do mesmo `accountId`.
3. **Formato portável criptografado e recibos auditáveis (Android/Linux/Windows/macOS):** os backups atuais da R01 são ligados à chave local do dispositivo (DB SQLCipher bruto ou `NGFV1` local). Falta `PortableRecoveryEnvelopeV1` desacoplado da chave do aparelho (chave de recuperação de alta entropia + AES-256-GCM + HKDF-SHA256 + manifesto assinado Ed25519 + recibos auditáveis encadeados).
4. **Fluxo real de recuperação entre aparelhos e pós-crash no `FinancialVaultDomainService` + `SqlCipherNativeVaultAdapter`:** falta integrar o journal 2-fases (`PREPARED` → `COMMITTED`, idempotente em crash/reinício, fail-closed em divergência), rekey/rotação de DEK e importação cross-device anti-rollback no serviço de domínio real, testado ponta a ponta com `sqlcipher 4.18.0` no CachyOS.

## 4. Plano enxuto de execução ordenado por Matriz GUT ($G \times U \times T$)

| Subetapa | Escopo | G | U | T | GUT | Entregável principal |
|---|---|---|---|---|---|---|
| **R02.2** | Autoridade Independente (`IndependentRecoveryAuthorityV1`) + Anti-Rollback Monotônico CAS + Recibos Assinados Ed25519 | 5 | 5 | 5 | **125** | `packages/security-core/src/recovery-authority-contract-v1.mjs` + provas encadeadas/CAS + testes negativos (replay, rollback, fork, relógio regressivo, chave errada) |
| **R02.3** | Formato Portável Criptografado Multiplataforma (`PortableRecoveryEnvelopeV1`) + Kit de Alta Entropia | 5 | 5 | 4 | **100** | `packages/security-core/src/portable-recovery-envelope-v1.mjs` (AES-256-GCM + HKDF-SHA256 + AAD + Ed25519, zero plaintext, interoperável 4 OS) |
| **R02.4** | Integração no `FinancialVaultDomainService` + `SqlCipherNativeVaultAdapter` com Journal 2-Fases (`PREPARED`/`COMMITTED`) e Recuperação Cross-Device + Crash | 5 | 4 | 4 | **80** | Persistência de geração/recibos em `vault_meta`, journal 2-fases crash-safe, rejeição real de backup obsoleto e testes ponta a ponta com `sqlcipher 4.18.0` |
| **R02.5** | Demonstração de Fronteira Externa (processo/serviço independente ou decisão formal de escopo local limitado) + Espelho Kotlin `src/main` + CI `5/5` | 4 | 4 | 4 | **64** | Evidência de fronteira externa/decisão documentada, espelho Kotlin puro preservando `M164`/`M170`/`M209`, regressão completa, CI `5/5` e relatório de fechamento R02 |
