# R01.1 — Evidências de Implementação do Cofre Multiplataforma (`NativeVaultStorageContractV1`)

- **Data:** 09/12/2026 | **Gate ativo:** **R01 (`IN_PROGRESS`)** | **Base:** `5ccdaa621f9897c7b0ac048b96fcae7cb169d760`
- **Governança preservada:** `R00 DONE` (`904770a0`), `R02–R16 LOCKED`, `main` protegida (`Ruleset 29075727`), produção em **HOLD**, **0** dependências npm novas adicionadas, **0** uso de `sudo`.

## 1. Código integrado ao produto (4 plataformas em paralelo)

| Camada / Plataforma | Arquivo integrado | Responsabilidade e invariantes |
|---|---|---|
| Núcleo compartilhado (portável puro) | `packages/security-core/src/native-vault-storage-contract-v1.mjs` | `NativeVaultStorageContractV1`: 4 perfis de plataforma (`android`, `linux`, `windows`, `macos`), 7 operações alinhadas a `NativeFinancialBridgeCapabilities`, autorização `singleUse` por operação (`OperationAuthorizationGuard`), isolamento por `accountId`, recusa de campos secretos e proibição absoluta de fallback plaintext; reaproveita `KeyPurpose`/`KeyState`/`validateKeyManifest` de `key-lifecycle.mjs` |
| Provedores nativos de chave (4 OS) | `packages/security-core/src/adapters/vault-key-providers-v1.mjs` | **Linux:** `LinuxSecretServiceKeyProvider` (`/usr/bin/secret-tool` `libsecret` via stdin, fail-closed sem D-Bus); **Windows:** `WindowsDpapiCredentialProvider` (DPAPI `ProtectedData CurrentUser` + `Advapi32` `CredWriteW`/`CredReadW`/`CredDeleteW` via stdin, fail-closed fora de `win32`); **macOS:** `MacOsKeychainKeyProvider` (`/usr/bin/security -i` stdin batch, fail-closed fora de `darwin`); **Android:** `AndroidKeystoreBridgeDescriptor` (custódia exclusivamente nativa em Kotlin, proibindo chave raw no JS) |
| Adaptadores de cofre cifrado (Linux/Win/macOS) | `packages/security-core/src/adapters/sqlcipher-vault-adapter-v1.mjs` | **`SqlCipherNativeVaultAdapter`** (SQLCipher 4 oficial, `PRAGMA key` via stdin, `WAL`, `synchronous=FULL`, `cipher_integrity_check`, falha fechado `VAULT_SQLCIPHER_BINARY_UNAVAILABLE` sem fallback para `sqlite3` plaintext) + **`AuthenticatedAeadVaultStore`** (padrão NIST AES-256-GCM + HKDF-SHA256 via OpenSSL 4.1.1 / `node:crypto`, `0700`/`0600`, lock `O_EXCL`, escrita atômica + `fsync` arquivo/diretório, rollback em `AbortSignal`, recuperação pós-crash) |
| Promoção incremental Android (Kotlin) | `apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeVaultStorageContractV1.kt` e `.../src/debug/.../AndroidSqlCipherVaultAdapterV1.kt` | Contrato Kotlin puro em `src/main` (0 deps novas em `implementation`, preservando `M164`/`M170`/`M209`) + promoção do adaptador SQLCipher 4.19.1 em `src/debug` (`WAL`, `synchronous=FULL`, `PRAGMA cipher_integrity_check`, transações atômicas, cancelamento, recibo idempotente, `keyBytes.fill(0)`) |
| Suíte de testes R01.1 | `tests/r01-native-vault-storage-contract-v1.test.mjs` | Positivos, negativos, concorrência, corrupção de 1 bit, cancelamento, crash `.tmp` recovery, isolamento de conta e verificação estrutural das 4 plataformas com dados financeiros sintéticos |

## 2. Verificação de dependência oficial no CachyOS (antes de instalar)

- **Pacote oficial verificado (`pacman -Si sqlcipher`):** `cachyos-extra-v3/sqlcipher` **versão `4.18.0-2.1`** (`x86_64_v3`), upstream `https://www.zetetic.net/sqlcipher`, licença **`BSD-3-Clause`**, dependências apenas `glibc`, `openssl`, `readline`, `tcl`, `zlib` (`2,29 MiB` download, assinado PGP + SHA-256). Compatível com o formato SQLCipher 4 de `net.zetetic:sqlcipher-android:4.19.1`.
- **Estado atual no CachyOS:** `sqlcipher` **não instalado** (`sqlcipher: NONE` — nenhuma instalação feita sem autorização); `/usr/bin/secret-tool` e `libsecret-1.so.0` presentes, porém `DBUS_SESSION_BUS_ADDRESS=UNSET` no shell não-gráfico (comportamento fail-closed comprovado).

## 3. Evidências reais (distinção estrita de níveis de teste)

1. **Testes de contrato multiplataforma (Node `v24.22.3`):**
   - `tests/r01-native-vault-storage-contract-v1.test.mjs` + `tests/financial_integration_readiness_m209.test.mjs` + `tests/native-finance-expo-module-contract.test.mjs`: **17/17 PASS** (`94,8ms`).
   - **Regressão consolidada completa (`node --test tests/*.test.mjs`, 466 arquivos):** **`2.870 / 2.870 PASS` (100,00%, `0` fail, `0` skipped, `37,5s`)**.
2. **Execução nativa real no Linux/CachyOS (`kernel 7.3.7-2-cachyos`, OpenSSL `4.1.1`, UID `1000`, sem `sudo`):**
   - `SqlCipherNativeVaultAdapter`: fail-closed real (`VAULT_SQLCIPHER_BINARY_UNAVAILABLE`) sem fallback `sqlite3` plaintext.
   - `LinuxSecretServiceKeyProvider`: fail-closed real (`VAULT_KEY_CUSTODY_UNAVAILABLE`) sem sessão D-Bus.
   - `AuthenticatedAeadVaultStore` sobre disco real Linux com dados financeiros sintéticos: permissões `0700`/`0600` verificadas via `stat()`, **zero plaintext** nos bytes em disco, **corrupção de 1 bit** rejeitada (`VAULT_INTEGRITY_CORRUPTION_DETECTED`), permissão `0644` rejeitada, cancelamento via `AbortSignal` com rollback atômico, concorrência `O_EXCL` rejeitada (`VAULT_CONCURRENCY_LOCK_CONFLICT`), recuperação de `.tmp` órfão pós-crash e recibo idempotente pós-restart, e isolamento entre `acct-synth-alpha-01` e `acct-synth-beta-02` comprovados.
3. **Homologação física / OS nativo AINDA PENDENTE (explicitamente não declarada):**
   - **Linux/CachyOS:** execução do `SqlCipherNativeVaultAdapter` contra `sqlcipher 4.18.0` real (depende de instalação autorizada de `cachyos-extra-v3/sqlcipher`) e teste de `LinuxSecretServiceKeyProvider` em sessão gráfica D-Bus real do proprietário;
   - **Android:** compilação Kotlin de `NativeVaultStorageContractV1.kt` + `AndroidSqlCipherVaultAdapterV1.kt` na CI controlada `expo-native-diagnostic-compile` e QA físico em aparelho Android real (`#1`, `#3`, `#4`, `#5`, `#18`, `#120`, `#126`, `#146`, `#148`);
   - **Windows e macOS:** execução nativa em hosts reais Windows (DPAPI + Credential Manager) e macOS (Keychain + `F_FULLFSYNC`).

## 4. Próximo passo concreto em R01 (`R01.2`)
1. Validar na CI controlada (`expo-native-diagnostic-compile`) a compilação Kotlin dos arquivos promovidos `NativeVaultStorageContractV1.kt` e `AndroidSqlCipherVaultAdapterV1.kt` + adicionar testes instrumentados/unitários Kotlin cobrindo `AndroidSqlCipherVaultAdapterV1` (reaproveitando `M203`/`M207`/`M211`/`M212`);
2. No Linux/CachyOS, se o proprietário autorizar instalar `cachyos-extra-v3/sqlcipher` (`4.18.0-2.1`, BSD-3-Clause) ou executá-lo em sua sessão gráfica com D-Bus ativo, executar a homologação nativa real do `SqlCipherNativeVaultAdapter` + `LinuxSecretServiceKeyProvider` no CachyOS;
3. Avançar na integração do fluxo de biometria por operação (`StrongBiometricPrompt` + `KeystoreFinancialAuthorizationBridgeM207`) e preparação do QA físico Android (`#120`, `#126`, `#146`, `#148`).
