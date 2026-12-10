# R01.3 — Integração do Cofre Endurecido aos Serviços de Domínio

- **Data:** 10/12/2026
- **Gate ativo:** `R01 IN_PROGRESS` (`R00 DONE`, `R02–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `5bf5d7ee42a21e9a800a8dd6749371e88ef2ec1b`
- **Ambiente verificado:** `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3`, `/usr/bin/sqlcipher` (`3.53.4` / `SQLCipher 4.18.0 community`), `/usr/bin/secret-tool` + `gnome-keyring-daemon` (`dbus-run-session`).

## 1. Inventário e reaproveitamento dos serviços de domínio (`packages/`)
Sem criar laboratórios novos e preservando integralmente `M164`, `M170`, `M209`, `orchestrator.mjs` e o isolamento Release/Debug Android, a integração reaproveitou diretamente:
- `packages/auth-core/src/session.mjs` (`AuthState`, `SensitiveAction`, `evaluateSession`, `authorizeSensitiveAction`)
- `packages/app-core/src/orchestrator.mjs` (`Capability`, `evaluateCapability` + `assessDeviceRisk`/`authorizeRiskyOperation`)
- `packages/audit-core/src/events.mjs` (`createAuditEvent` — trilha apenas de metadados, zero segredos/valores)
- `packages/contracts/src/financial-state-v1.mjs` (`reconcileFinancialState` — reconciliação FIN-01 em centavos inteiros)
- `packages/security-core/src/native-vault-storage-contract-v1.mjs` (`NativeOperationAuthority`, `VaultOperation`, `VaultErrorCode`, `VaultStorageError`, `assertValidVaultAdapter`, `assertVaultAuthority`, `validateFinancialEntries`)

## 2. Integração implementada
- **Novo serviço portátil multiplataforma:** `packages/app-core/src/vault-domain-service-v1.mjs` (`FinancialVaultDomainService`, `normalizePersistedEntry`)
  - **Portabilidade pura ESM:** zero imports `node:*` — compartilhável entre Android, Linux, Windows e macOS via qualquer adaptador validado por `assertValidVaultAdapter`.
  - **Fail-closed sem fallback plaintext/memória:** rejeita no construtor qualquer adaptador com `plaintextFallbackAllowed !== false`; propaga explicitamente `VaultStorageError` sem engolir exceções.
  - **Fronteira dupla obrigatória:** toda leitura, escrita atômica em centavos inteiros, listagem, reconciliação FIN-01, recuperação de recibo ou operação destrutiva exige (1) sessão desbloqueada e política de domínio/risco aprovada (`evaluateSession` + `evaluateCapability`, mais `authorizeSensitiveAction` step-up para `exportBackup`, `restoreBackup` e `wipeAccountVault`) e (2) concessão single-use verificada pela `NativeOperationAuthority`.
  - **Auto-lock automático:** sessão travada, expirada, cancelada (`AbortSignal`), sem escopo `finance.read`, com risco crítico (`appIntegrity: 'FAILED'`) ou sem step-up bloqueia imediatamente o adaptador (`vaultAdapter.lock()`) e emite evento de auditoria somente metadados.

## 3. Resultados reais verificados
- **Suíte direcionada R01.3 + R01.2 + app-core + M209 + Expo module:**
  - Comando: `node --test tests/r01-3-vault-domain-service-integration.test.mjs tests/r01-native-vault-storage-contract-v1.test.mjs tests/app-core.test.mjs tests/financial_integration_readiness_m209.test.mjs tests/native-finance-expo-module-contract.test.mjs`
  - Resultado literal: **`34 / 34 PASS`** (`0` fail, `0` skipped, `932,96 ms`), incluindo:
    - Fluxo ponta a ponta do `FinancialVaultDomainService` sobre `SqlCipherNativeVaultAdapter` real (`sqlcipher 4.18.0`), reconciliação FIN-01 (`balanceCents=424950`, `unreservedCents=374950`), `0700`/`0600`, zero plaintext em disco, auditoria somente metadados, `exportBackup`/`restoreBackup`/`wipeAccountVault` com step-up.
    - Casos negativos/adversariais (sessão travada, expirada, risco crítico `appIntegrity: 'FAILED'`, `AbortSignal`, falta de step-up, `amountCents` float, prova autodeclarada `nativeProofDigest`, adaptador plaintext) com auto-lock verificado.
    - Portabilidade com `AuthenticatedAeadVaultStore` e execução ponta a ponta com `SqlCipherNativeVaultAdapter` + `LinuxSecretServiceKeyProvider` real (`dbus-run-session` + `gnome-keyring-daemon` + `/usr/bin/secret-tool`).
- **Regressão completa do repositório (`467` arquivos `tests/*.test.mjs`):**
  - Comando: `PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`
  - Resultado literal: **`2.874 / 2.874 PASS`** (`0` fail, `0` skipped, `0` cancelled, `40,29 s`).
- **Limpeza de temporários:** confirmado zero diretórios remanescentes em `/tmp/negresco-r01-*` e `/tmp/ngf-*`.

## 4. Limitações e pendências restantes da R01 (não declaradas concluídas)
- **Android QA física:** execução real em aparelho físico com Android Keystore + `BiometricPrompt.CryptoObject` + `AndroidSqlCipherVaultAdapterV1` (além de reexecução futura de `sqlcipher-android-lab` que teve `HTTP 429` transiente na Run `48313993061`).
- **Windows e macOS nativos:** execução nativa em hosts reais `win32` (DPAPI + Credential Manager) e `darwin` (Keychain Services) — adaptadores atualmente cobertos por testes de contrato/simulação explicitamente rotulados (`INJECTED_SIMULATION`).
- **Desktop framework:** não decidido nem instalado nesta etapa (preservando `HOLD` e escopo R01).
