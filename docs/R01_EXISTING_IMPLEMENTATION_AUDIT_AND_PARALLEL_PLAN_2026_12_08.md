# R01 — Auditoria de Implementações Existentes e Plano Paralelo (Android, Linux, Windows, macOS)

- **Data de abertura do gate:** 09/12/2026 | **Gate ativo:** **R01 (`IN_PROGRESS`)** | **Gate encerrado:** **R00 (`DONE` em `audit/ordered-resumption-20261202` SHA `904770a0`)**
- **Governança preservada:** `R02–R16 LOCKED`, `main` (`e17e6207`) protegida por Ruleset `29075727`, `docs/negresco-vision-ai-ecosystem-v1` (`177df8c2`) congelada por Ruleset `29075725`, `integration/r00-consolidation-firewall-20261204` protegida contra force push/exclusão por Ruleset `29075728`, produção em **HOLD**.
- **Escopo R01 na auditoria mestre (`R00_MASTER_OPEN_ITEMS_2026_12_02.md`):** P0-1/2 — bridge nativa, cofre SQLCipher, biometria por operação, chaves/Keystore e WAL, backup/restore/migração, cancelamento, kill/restart, privacidade de tela, Guardião `#120`/`#126`, QA físico `#146`/`#148` e issues `#1`, `#3`, `#4`, `#5`, `#9`, `#10`, `#15`, `#18`.

## 1. Implementações existentes recuperadas (reaproveitar antes de criar código novo)

| Componente | Caminho no repositório | Volume real | Estado atual |
|---|---|---:|---|
| Bridge TS + módulo nativo Android (main) | `apps/mobile/modules/negresco-finance-security/{src,android/src/main}` | 2 TS + 14 Kotlin | Preflights, diagnostics, lifecycle/migration fences (`NegrescoFinanceSecurityV1Module.kt`); **ainda não integra o cofre SQLCipher nem `BiometricPrompt` real no `src/main`** |
| Testes/harnesses Android (debug + androidTest) | `apps/mobile/modules/negresco-finance-security/android/src/{debug,androidTest}` | 94 Kotlin | Harnesses sintéticos de persistência, cancelamento, processo remoto, `CryptoObject`, limpeza de resíduos (compilando na CI controlada `expo-native-diagnostic-compile` `success`) |
| Segurança TS mobile | `apps/mobile/security/` | 4 TS | `keystoreProbe.ts`, `localLockPolicy.ts`, `nativeFinanceReadiness.ts`, `useLocalAppLock.ts` |
| Guardião mobile (`#120`/`#126`) | `apps/mobile/guardiao/` | 11 arquivos | Validação e exportação PDF; falta repetição na candidata exata + QA físico |
| Núcleo de segurança portável | `packages/security-core/src/` | 2 `.mjs` | `key-lifecycle.mjs`, `risk.mjs` (100% portáveis puros, sem deps Node) |
| Cofre SQLCipher & biometria (lab pronto para promoção) | `tooling/sqlcipher-android-lab/src/` | 36 Kotlin | `NativeSqlCipherTransactionAdapterM203`, `KeystoreFinancialAuthorizationBridgeM207`, `NativeEncryptedStorageCandidateM211`, `SecureFinancialMigrationM212`, `BiometricOperationGate`, `BiometricKeyHealthLab`, `BiometricEnvelopeFrameLab` (compilando na CI `sqlcipher-android-lab` `success`) |
| Keystore & StrongBiometricPrompt (lab pronto para promoção) | `tooling/native-lock-android-lab/src/` | 7 Kotlin | `AndroidKeystoreFinancialEnvelopeLab`, `AndroidKeystoreLockIntegrity`, `NativeLockAndroidStore`, `StrongBiometricPrompt` (compilando na CI `native-lock-android-lab` `success`) |
| Política de lock & envelopes (JVM) | `tooling/native-lock-spike/src/` | 98 Kotlin | `DataStoreLockRecordRepository`, `FinancialRecordEnvelopeV1`, `NativeLockCoordinator`, `SuspendingNativeLockCoordinator`, `SecurityOperationPolicyLab`, `SqlCipherLabGuard` (compilando na CI `native-lock-spike` `success`) |
| Contratos automatizados R01 | `tests/*.test.mjs` | 60 arquivos | 100% passando na suíte `2.861/2.861 PASS` (Run `48218580196`) |

## 2. Plano de execução paralelo dentro de R01 (Android, Linux, Windows, macOS)

Nenhuma feature de `R02–R16` será antecipada; nenhum framework UI desktop (Tauri vs. Electron) será instalado ainda. Todo armazenamento falha fechado (**fail-closed**, **zero fallback plaintext**):

1. **R01.1 — Contrato unificado de armazenamento e chaves multiplataforma (`packages/security-core/`):**
   - Definir a interface e os invariantes fail-closed do `NativeVaultStorageContractV1` (abertura autenticada por operação, proteção de chave nativa, atomicidade/WAL/durabilidade, cancelamento, recuperação pós-kill/restart, bloqueio de backup não autorizado e recusa absoluta de fallback plaintext) reaproveitando `packages/security-core/src/key-lifecycle.mjs` e `FinancialRecordEnvelopeV1`.
2. **R01.2 — Adaptação nativa Linux (CachyOS — homologação física prioritária no host do proprietário):**
   - Implementar e homologar nativamente no CachyOS (sem `sudo`) o adaptador Linux de cofre cifrado + proteção de chave (`Secret Service` / derivação explícita com passphrase fail-closed, permissões `0600`/`0700`, `fsync` de arquivo e diretório, testes reais de corrupção, cancelamento e kill/restart).
3. **R01.3 — Promoção e integração Android (`apps/mobile/modules/negresco-finance-security/`):**
   - Promover de forma incremental e auditada os componentes já compilados de `tooling/sqlcipher-android-lab` (`M203`/`M207`/`M211`/`M212`) e `tooling/native-lock-android-lab` (`StrongBiometricPrompt`, `AndroidKeystoreLockIntegrity`) para a bridge nativa `negresco-finance-security`, preservando isolamento Release vs. Debug e preparando QA físico sintético (`#1`, `#3`, `#4`, `#5`, `#18`, `#120`, `#126`, `#146`, `#148`).
4. **R01.4 — Contratos e adaptadores paralelos Windows e macOS:**
   - Especificar e testar os contratos/adaptadores de fronteira para **Windows** (DPAPI / Credential Manager + durabilidade explícita compensando ausência de `fsync` em diretório `win32`) e **macOS** (Keychain Services + `F_FULLFSYNC`), marcando explicitamente QA físico pendente por OS até execução em host real de cada plataforma.

## 3. Próxima ação concreta (R01.1)
Iniciar **R01.1**: auditar `packages/security-core/src/key-lifecycle.mjs`, `apps/mobile/modules/negresco-finance-security/src/NegrescoFinanceSecurityV1.ts` e `tooling/sqlcipher-android-lab/src/main/kotlin/.../NativeSqlCipherTransactionAdapterM203.kt` para consolidar o contrato unificado multiplataforma `NativeVaultStorageContractV1` e o primeiro adaptador nativo testável no CachyOS (Linux) em paralelo com o plano de promoção da bridge Android.
