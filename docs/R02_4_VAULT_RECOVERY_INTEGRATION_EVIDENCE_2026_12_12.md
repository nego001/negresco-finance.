# R02.4 — Integração de `vault_meta`, Journal 2-Fases (`PREPARED`/`COMMITTED`) e Recuperação Cross-Device + Pós-Crash

- **Data:** 12/12/2026
- **Projeto & Workspace:** Negresco Finance — `/home/negresco-os/Projetos/negresco-finance`
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `6d3a3ceaf50406b8cac5da37371d8f7ad6cdba45`
- **Gate ativo:** `R02 IN_PROGRESS` (`R00 DONE`, `R01 TECH_COMPLETE_EXTERNAL_QA_BLOCKED`, `R03–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Ambiente verificado:** `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3`, `/usr/bin/sqlcipher` (`3.53.4` / `SQLCipher 4.18.0 community`).

## 1. Implementação entregue
- **Adaptadores de cofre (`packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs`):**
  - Persistência durável de `vault_meta` (`account_id`, `vault_generation`, `checkpoint_seq`, `state_hash`, `last_receipt_hash`, `authority_mode`, `updated_at_ms`) e `recovery_journal` (`journal_id`, `phase` em `PREPARED`/`COMMITTED`/`ABORTED`, `operation`, `target_generation`, `target_checkpoint_seq`, `target_state_hash`, `envelope_id`, `receipt_hash`) tanto no `SqlCipherNativeVaultAdapter` (tabelas criptografadas no SQLCipher 4) quanto no `AuthenticatedAeadVaultStore` (estado cifrado AEAD `vault.enc`).
  - Novos métodos em ambos os adaptadores com anti-rollback estrito (`assertMonotonicVaultMeta`) e lock exclusivo: `getVaultMeta`, `getPendingJournal`, `updateVaultMeta`, `prepareRecoveryJournal`, `commitRecoveryState`, `abortPendingJournal`.
- **Serviço de domínio portátil (`packages/app-core/src/vault-domain-service-v1.mjs` — ESM puro, zero `node:*`):**
  - Detecção fail-closed na reabertura (`unlockAccount`): se existir journal `PREPARED` pendente, bloqueia qualquer leitura/escrita financeira (`VAULT_TRANSACTION_ABORTED`) até `reconcileInterruptedRecovery()` reverter idempotentemente sem perder nem corromper dados já comitados.
  - `commitRecoveryCheckpoint`: calcula `stateHash`, obtém desafio e recibo encadeado Ed25519 na `IndependentRecoveryAuthorityV1` e persiste `vault_meta`.
  - `exportPortableRecoveryEnvelope`: exige sessão desbloqueada + step-up (`EXPORT_DATA`), commita checkpoint e sela `PortableRecoveryEnvelopeV1` com kit de alta entropia (zerando `payloadBytes` em `finally`).
  - `importPortableRecoveryEnvelope`: exige step-up + `EXTERNAL_INDEPENDENT_AUTHORITY` (rejeitando `LOCAL_SCOPED_AUTHORITY`), valida Ed25519/AAD/kit/AES-GCM, impõe anti-rollback contra `vault_meta` local, grava `PREPARED` no journal, obtém recibo `CROSS_DEVICE_RECOVERY` (`vaultGeneration + 1`, `checkpointSeq + 1`) e executa commit atômico `COMMITTED` no cofre.

## 2. Resultados reais verificados
- **Suíte direcionada R02.4 com `sqlcipher 4.18.0` nativo (`node --test tests/r02-4-vault-recovery-integration.test.mjs`):**
  - **`3 passed / 0 failed / 0 skipped`** (`787,08 ms`):
    - Portabilidade ESM pura zero `node:*` (`0,92 ms`);
    - E2E portátil `AuthenticatedAeadVaultStore` (`65,83 ms`);
    - E2E nativo real `SqlCipherNativeVaultAdapter` (`sqlcipher 4.18.0`, `650,84 ms`): escrita + exportação portável → recuperação em dispositivo limpo com chave local diferente → bloqueio de rollback/replay → bloqueio de `LOCAL_SCOPED_AUTHORITY` → crash injetado entre `PREPARED` e `COMMITTED` → reabertura fail-closed + reconciliação idempotente + retry com cadeia de 4 recibos Ed25519 verificada.
- **Suíte direcionada R02.4 sem `sqlcipher` no `PATH` (`PATH=/nonexistent /usr/bin/node --test tests/r02-4-vault-recovery-integration.test.mjs`, simulando runner `ubuntu-24.04` da CI):**
  - **`3 passed / 0 failed / 0 skipped`** (`135,12 ms`, asserção fail-closed `VAULT_SQLCIPHER_BINARY_UNAVAILABLE` + E2E portátil).
- **Regressão completa do repositório (`470` arquivos `tests/*.test.mjs`):**
  - Comando: `PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`
  - Resultado literal: **`2.885 passed / 0 failed / 0 skipped / 0 cancelled`** (`38,81 s`).
- **Limpeza:** zero diretórios temporários remanescentes em `/tmp`.

## 3. Bloqueios e limitações mantidos ativos
- **R02 pendente (`R02.5`, GUT = 64):** demonstração de fronteira externa independente (serviço/processo isolado ou decisão explícita de escopo local limitado) + espelho Kotlin `src/main` preservando `M164`/`M170`/`M209` + CI controlada `5/5` + fechamento R02.
- **Bloqueios externos obrigatórios pré-release da R01 (mantidos abertos):** QA física em dispositivo Android real (`#120`/`#126`), execução nativa em host Windows real (DPAPI/CredMan) e execução nativa em host macOS real (Keychain).
