# R01 — Relatório de Fechamento Técnico e Bloqueios Abertos

- **Data:** 12/12/2026
- **Gate:** `R01 IN_PROGRESS` (`R00 DONE`, `R02–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Branch de integração:** `integration/r00-consolidation-firewall-20261204`
- **Commit avaliado na CI controlada:** `c430017fc9656f64bba7fa72076ead7a9e59b43f`

## 1. Concluído e verificado nativamente no CachyOS
- **R01.1 (`5425018f` — `docs/R01_1_VAULT_IMPLEMENTATION_EVIDENCE_2026_12_09.md`):** contrato canônico `NativeVaultStorageContractV1`, provedores de custódia de chave para 4 plataformas (Linux, Windows, macOS, Android), adaptadores `SqlCipherNativeVaultAdapter` + `AuthenticatedAeadVaultStore` e promoção incremental Android preservando `M164`/`M170`/`M209`.
- **R01.2 (`5bf5d7ee` — `docs/R01_2_VAULT_HARDENING_AND_BIOMETRIC_EVIDENCE_2026_12_09.md`):** correção integral dos 7 achados da revisão independente (`NativeOperationAuthority` / `NativeOperationAuthorityV1`, eliminação de provas autodeclaradas `nativeProofDigest`/`hardwareCryptoAuthenticated`, staging restore com rollback e isolamento dual-table, `WIPE` autorizado, backup WAL `sqlcipher_export`, permissões `0700`/`0600` estritas incluindo `-wal`/`-shm`, epoch pós-reinício, chaves em `Buffer`), promoção de `AndroidKeystoreOperationAuthorizerV1.kt` (`src/debug`) e `AndroidSqlCipherVaultAdapterV1Test.kt` (`src/androidTest`), e **QA nativa real no CachyOS** contra `/usr/bin/sqlcipher` (`4.18.0 community`) + `/usr/bin/secret-tool` + `gnome-keyring-daemon`: **`17 / 17 PASS`** (`0` fail, `0` skipped, `903,43 ms`).
- **R01.3 (`c430017f` — `docs/R01_3_DOMAIN_VAULT_INTEGRATION_EVIDENCE_2026_12_10.md`):** serviço portátil `FinancialVaultDomainService` (`packages/app-core/src/vault-domain-service-v1.mjs`, ESM puro sem `node:*`) integrando `auth-core/session.mjs`, `app-core/orchestrator.mjs`, `audit-core/events.mjs`, `contracts/financial-state-v1.mjs` (FIN-01) e `NativeVaultStorageContractV1` + `NativeOperationAuthority` com auto-lock fail-closed; suíte direcionada **`34 / 34 PASS`** (com `sqlcipher 4.18.0` + Secret Service reais no CachyOS) e regressão completa local **`2.874 / 2.874 PASS`** (`0` fail, `0` skipped, `40,29 s`).

## 2. Resultado literal da CI controlada (R01.4 — Run `48926691893`)
- **Run:** `48926691893` — `https://github.com/nego001/negresco-finance./actions/runs/48926691893`
- **Commit:** `c430017fc9656f64bba7fa72076ead7a9e59b43f` (`workflow_dispatch`, `run_emulators=false`, 0 APK/OTA/release)
- **Jobs qualificados (4/5 `SUCCESS`, 1/5 `FAILURE`):**
  - `sqlcipher-android-lab` (ID `150478816276`): **`SUCCESS`** (`1m34s`) — pendência transiente `HTTP 429` da Run `48313993061` **eliminada**.
  - `expo-native-diagnostic-compile` (ID `150478816278`): **`SUCCESS`** (`6m48s`) — compilação Kotlin e auditoria de isolamento da Release AAR aprovadas.
  - `native-lock-spike` (ID `150478816045`): **`SUCCESS`** (`1m54s`).
  - `native-lock-android-lab` (ID `150478816413`): **`SUCCESS`** (`1m29s`).
  - `contracts` (ID `150478816319`): **`FAILURE`** (`59s`, `2.870 pass / 2 fail / 2 skipped`).
    - **Causa-raiz exata das 2 falhas:** ambos os testes falhos pertencem a `tests/r01-3-vault-domain-service-integration.test.mjs` (`not ok 2692` na linha 117 com `AssertionError: Official sqlcipher 4.x must be installed for R01.3 native CachyOS verification`; `not ok 2693` na linha 253 com `VAULT_SQLCIPHER_BINARY_UNAVAILABLE`), pois o runner padrão `ubuntu-24.04` do GitHub Actions não possui o binário `sqlcipher` pré-instalado.
    - **Ação corretiva mínima pendente (para 5/5 `SUCCESS` em CI):** ajustar `tests/r01-3-vault-domain-service-integration.test.mjs` para seguir o padrão já usado em `tests/r01-native-vault-storage-contract-v1.test.mjs` — executar os testes negativos/domínio sobre o adaptador portátil (`AuthenticatedAeadVaultStore`) quando `sqlcipher` não estiver no `PATH` do runner (validando fail-closed `SQLCIPHER_BINARY_UNAVAILABLE` no `SqlCipherNativeVaultAdapter`), mantendo a execução obrigatória do motor nativo `SqlCipherNativeVaultAdapter` quando `sqlcipher` estiver disponível (como no CachyOS).
- **Jobs não qualificados mantidos inertes (`SKIPPED`):** `authority-postgres-lab`, `native-lock-android-emulator`, `sqlcipher-android-emulator`, `expo-native-diagnostic-emulator`.

## 3. Bloqueios externos mantidos abertos (não pulados nem maquiados)
1. **QA física em dispositivo Android real:** validação em hardware físico de `AndroidKeystoreOperationAuthorizerV1` (`BiometricPrompt.CryptoObject` + `AndroidKeyStore`) + `AndroidSqlCipherVaultAdapterV1` + pendências físicas `#120`/`#126`.
2. **Execução nativa em host Windows real (`win32`):** DPAPI (`ProtectedData CurrentUser`) + Windows Credential Manager (`Advapi32 CredWriteW/CredReadW/CredDeleteW`) + `sqlcipher.exe` (atualmente coberto apenas por testes de contrato/simulação rotulados `INJECTED_SIMULATION`).
3. **Execução nativa em host macOS real (`darwin`):** Keychain Services (`/usr/bin/security -i`) + `sqlcipher` (atualmente coberto apenas por testes de contrato/simulação rotulados `INJECTED_SIMULATION`).
4. **Limpeza do job `contracts` no runner `ubuntu-24.04`:** corrigir a portabilidade dos 2 casos em `tests/r01-3-vault-domain-service-integration.test.mjs` para obter **5/5 `SUCCESS`** em uma única Run da CI controlada.

## 4. Parecer objetivo sobre o status da R01
- **Status recomendado:** manter **`R01 IN_PROGRESS`** e **`R02–R16 LOCKED`** até:
  1. Corrigir os 2 testes de `tests/r01-3-vault-domain-service-integration.test.mjs` no runner `ubuntu-24.04` e confirmar **5/5 jobs qualificados `SUCCESS`** na CI controlada; e
  2. Decisão formal do proprietário sobre os 3 bloqueios externos de hardware/OS (QA física Android real + hosts reais Windows e macOS — se serão executados antes do encerramento da R01 ou formalmente diferidos como bloqueios de homologação física sob produção `HOLD`).
