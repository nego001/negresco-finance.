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
    - **Correção aplicada (12/12/2026):** `tests/r01-3-vault-domain-service-integration.test.mjs` atualizado para executar o fluxo nativo completo em `SqlCipherNativeVaultAdapter` quando `sqlcipher 4.x` está presente (CachyOS: `13/13 PASS` direcionados + `2.874/2.874 PASS` regressão completa), e quando `sqlcipher` está ausente no runner (`PATH=/nonexistent`: `4/4 PASS`), validar explicitamente o erro fail-closed `VAULT_SQLCIPHER_BINARY_UNAVAILABLE` no `SqlCipherNativeVaultAdapter` (zero fallback plaintext) e exercitar todas as regras de domínio/negação sobre `AuthenticatedAeadVaultStore`.
- **Jobs não qualificados mantidos inertes (`SKIPPED`):** `authority-postgres-lab`, `native-lock-android-emulator`, `sqlcipher-android-emulator`, `expo-native-diagnostic-emulator`.

## 3. Bloqueios externos mantidos abertos (não pulados nem maquiados)
1. **QA física em dispositivo Android real:** validação em hardware físico de `AndroidKeystoreOperationAuthorizerV1` (`BiometricPrompt.CryptoObject` + `AndroidKeyStore`) + `AndroidSqlCipherVaultAdapterV1` + pendências físicas `#120`/`#126`.
2. **Execução nativa em host Windows real (`win32`):** DPAPI (`ProtectedData CurrentUser`) + Windows Credential Manager (`Advapi32 CredWriteW/CredReadW/CredDeleteW`) + `sqlcipher.exe` (atualmente coberto apenas por testes de contrato/simulação rotulados `INJECTED_SIMULATION`).
3. **Execução nativa em host macOS real (`darwin`):** Keychain Services (`/usr/bin/security -i`) + `sqlcipher` (atualmente coberto apenas por testes de contrato/simulação rotulados `INJECTED_SIMULATION`).

## 4. Decisão do proprietário e transição formal `R01 → R02` (12/12/2026)
- **Decisão registrada (Paulo Vitor, 12/12/2026):**
  - **R01 — Escopo técnico executável encerrado (`TECH_COMPLETE_EXTERNAL_QA_BLOCKED`):** validado no commit `b049330e4d355918c0c980ad26a846e24da41a7f` com **CI controlada Run `48929059232` `5/5` jobs qualificados `SUCCESS`** (`contracts`, `expo-native-diagnostic-compile`, `sqlcipher-android-lab`, `native-lock-spike`, `native-lock-android-lab`; `4/4` não qualificados `SKIPPED`; 0 APK/OTA/release), **`2.874 / 2.874` testes locais PASS**, e execução nativa real no CachyOS (`sqlcipher 4.18.0 community` + Linux Secret Service).
  - **Bloqueios externos mantidos abertos (obrigatórios pré-release, NÃO declarados resolvidos):** (1) QA física em dispositivo Android real (`AndroidKeystoreOperationAuthorizerV1` + `AndroidSqlCipherVaultAdapterV1` + `#120`/`#126`), (2) execução nativa em host Windows real (DPAPI + Credential Manager) e (3) execução nativa em host macOS real (Keychain Services).
  - **R02 aberta (`IN_PROGRESS`):** iniciada pela `R02.1` (`docs/R02_1_INVENTORY_GAPS_AND_GUT_PLAN_2026_12_12.md`). `R03–R16` permanecem `LOCKED`, `main` protegida e produção em `HOLD`.
