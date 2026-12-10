# R01.2 — Endurecimento do Cofre Multiplataforma, Secret Service Nativo e Promoção Biométrica Android

- **Data:** 09/12/2026
- **Gate ativo:** `R01 IN_PROGRESS` (`R00 DONE`, `R02–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `5425018f59efe8ad9ae4ae0b8180503b2ddf3b73`

## 1. Correções aplicadas aos 7 achados da revisão independente

1. **Autorização verificada na fronteira nativa (sem prova autodeclarada):**
   - `packages/security-core/src/native-vault-storage-contract-v1.mjs` e `apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeVaultStorageContractV1.kt` rejeitam explicitamente `nativeProofDigest`, `hardwareCryptoAuthenticated`, `verified`, `biometricVerified` (`VAULT_SELF_DECLARED_PROOF_FORBIDDEN`).
   - Introduzidas `NativeOperationAuthority` (JS/Node) e `NativeOperationAuthorityV1` (Kotlin): epoch aleatório por processo, tag HMAC-SHA256 sobre todos os campos com chave privada da autoridade, registro single-use em memória e deadline monotônico (`performance.now()` / `System.nanoTime()`).
2. **Validação de backup em staging isolado com recuperação segura (rollback):**
   - `AuthenticatedAeadVaultStore.restoreEncryptedBackup`, `SqlCipherNativeVaultAdapter.restoreEncryptedBackup` e `AndroidSqlCipherVaultAdapterV1.restoreEncryptedBackup` validam descriptografia, integridade, schema e isolamento de `accountId` em diretório/arquivo temporário privado (`0700`/`0600`) **antes** de tocar no cofre ativo.
   - Em caso de falha na troca ou verificação pós-troca, preservam/restauram a cópia de rollback automaticamente sem corromper o banco existente.
3. **Autorização nativa dedicada para operações destrutivas (`WIPE`, `RESTORE`, `MIGRATE`):**
   - `VaultOperation.WIPE` / `VaultAction.WIPE` exige concessão específica de escopo `wipe`.
   - Em modo produção, operações destrutivas exigem `HARDWARE_BIOMETRIC_CRYPTO_OBJECT` ou `OS_USER_PRESENCE_VERIFIED` (`VAULT_DESTRUCTIVE_AUTHORIZATION_REQUIRED`), impedindo que sessão desktop passiva autorize `wipe` em produção.
4. **Backup consistente de SQLCipher considerando WAL e concorrência:**
   - `exportEncryptedBackup` (JS e Android Kotlin) executa sob lock exclusivo por conta (`O_EXCL` / `synchronized(dbLock)`), realiza `PRAGMA wal_checkpoint(TRUNCATE);` e exporta via `ATTACH DATABASE ... KEY ...` + `SELECT sqlcipher_export('backup');` + `DETACH DATABASE backup;` em arquivo de staging privado, validando integridade antes de retornar os bytes.
5. **Falhas de permissões, propriedade, integridade e durabilidade nunca ignoradas:**
   - `assertSecurePosixPath` verifica `uid === process.getuid()`, permissões exatas `0700` (dir) e `0600` (arquivo), sem `.catch(() => {})` em `chmod`, falhando fechado com `VAULT_INSECURE_FILESYSTEM_STATE`.
   - `fsync` de arquivo e diretório (`fsyncDirectoryStrict`) falha fechado com `VAULT_DURABILITY_FAILURE`.
6. **Proteção contra replay após reinício (sem antecipar autoridade externa da R02):**
   - Cada inicialização cria um `epochId` aleatório de 128 bits e chave HMAC efêmera; tokens emitidos antes de um reinício falham com `VAULT_AUTHORIZATION_STALE_EPOCH`. Recibos idempotentes permanecem persistidos no banco cifrado.
7. **Minimização da exposição de chaves em memória, logs e IPC:**
   - `vault-key-providers-v1.mjs` e `sqlcipher-vault-adapter-v1.mjs` usam codificação/decodificação hex byte-a-byte em `Buffer` (`hexEncodeToBuffer`/`hexDecodeKeyStrict`), `stdin`/`stdout` em `Buffer`, zeragem imediata em `finally` e drenagem de `stderr` sem log.
   - Script PowerShell Windows atualizado para `[Console]::OpenStandardInput()` / `[Console]::OpenStandardOutput()` com `byte[]` e `[Array]::Clear`.

## 2. Correções específicas de SQLCipher
- **`PRAGMA cipher_integrity_check` e `PRAGMA integrity_check`:** `evaluateSqlCipherIntegrityResults` (JS) e `verifyDbIntegrity` (Kotlin) exigem estritamente **0 linhas** em `cipher_integrity_check` **E** **1 linha `"ok"`** em `integrity_check`.
- **Cancelamento durante execução SQLCipher:** `SqlCipherNativeVaultAdapter` usa `spawn` assíncrono com `AbortSignal` (`SIGKILL` ao cancelar) e timeout.
- **Consistência JSON:** `parseMarkedSqlCipherJson` isola estritamente o payload entre marcadores `.print __NGF_SQLCIPHER_JSON_BEGIN__` / `__NGF_SQLCIPHER_JSON_END__`, evitando corrupção por linhas de `PRAGMA` anteriores (como `wal`).

## 3. Promoção incremental Android e distinção Windows/macOS
- **Android (`src/main`):** [NativeVaultStorageContractV1.kt](file:///home/negresco-os/Projetos/negresco-finance/apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeVaultStorageContractV1.kt) (Kotlin puro, `NativeOperationAuthorityV1`, `VerifiedOperationGrant`, zero SQLCipher/Biometric em `implementation`).
- **Android (`src/debug`):** [AndroidSqlCipherVaultAdapterV1.kt](file:///home/negresco-os/Projetos/negresco-finance/apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/AndroidSqlCipherVaultAdapterV1.kt) e [AndroidKeystoreOperationAuthorizerV1.kt](file:///home/negresco-os/Projetos/negresco-finance/apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/AndroidKeystoreOperationAuthorizerV1.kt) (`BIOMETRIC_STRONG` + `CryptoObject` + `doFinal` obrigatório antes de emitir `VerifiedOperationGrant`).
- **Android (`src/androidTest`):** [AndroidSqlCipherVaultAdapterV1Test.kt](file:///home/negresco-os/Projetos/negresco-finance/apps/mobile/modules/negresco-finance-security/android/src/androidTest/java/com/negresco/finance/security/AndroidSqlCipherVaultAdapterV1Test.kt).
- **Windows e macOS:** provedores rotulam explicitamente `executionMode` (`native-os-process` vs `injected-simulation`); `KeyCustodyPresenceAttestor` rejeita provedores simulados por padrão. Execução nativa em hosts Windows e macOS permanece pendente.

## 4. Pacote oficial SQLCipher no CachyOS (instalado e verificado)
- **Pacote:** `cachyos-extra-v3/sqlcipher` versão `4.18.0-2.1` (`x86_64_v3`)
- **Origem:** `https://www.zetetic.net/sqlcipher` — **Licença:** `BSD-3-Clause`
- **Empacotador / PGP:** `CachyOS <admin@cachyos.org>` — chave `882DCFE48E2051D48E2562ABF3B607488DB35A47` (`[ completa ]` no keyring local, validado por SHA-256 + assinatura PGP)
- **Dependências:** `glibc`, `openssl`, `readline`, `tcl`, `zlib` (`2,29 MiB` download / `7,96 MiB` instalado, sem conflitos)
- **Binário verificado no host (10/12/2026):**
  - `which sqlcipher` → `/usr/bin/sqlcipher`
  - `sqlcipher --version` → `3.53.4 2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e0945alt1 (64-bit) (SQLCipher 4.18.0 community)`
  - `sqlcipher :memory: "PRAGMA cipher_version;"` → `4.18.0 community`
  - Ambiente: `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3`.

## 5. Resultados reais verificados
- **Execução nativa real no CachyOS (`sqlcipher 4.18.0 community` + `/usr/bin/secret-tool` + `gnome-keyring-daemon`):**
  - Comando: `node --test tests/r01-native-vault-storage-contract-v1.test.mjs tests/financial_integration_readiness_m209.test.mjs tests/native-finance-expo-module-contract.test.mjs`
  - Resultado literal: **`17 / 17 PASS`** (`0` fail, `0` skipped, `903,43 ms`), incluindo:
    - `R01.2 native SQLCipher 4 execution` (`396,45 ms` — abertura/escrita/leitura criptografada real, zero plaintext `SQLite format 3` / descrições / valores no banco e `-wal`, permissões `0700`/`0600` em banco e sidecars `-wal`/`-shm` + rejeição de `0644`, `exportEncryptedBackup` com `wal_checkpoint(TRUNCATE)` + `sqlcipher_export`, `restoreEncryptedBackup` em staging com rejeição de backup corrompido/outra conta + rollback em cancelamento + restore positivo exato, conflito de lock `O_EXCL`, cancelamento `AbortSignal`, recuperação pós-reinício com `AUTHORIZATION_STALE_EPOCH` + `recoverReceipt`, e `wipe` autorizado).
    - `R01.2 native SQLCipher 4 + Linux Secret Service integration` (`227,01 ms` — `SqlCipherNativeVaultAdapter` + `LinuxSecretServiceKeyProvider` + `KeyCustodyPresenceAttestor` em `dbus-run-session` + `gnome-keyring-daemon` isolado com credencial sintética, zero plaintext em disco e limpeza verificada dos diretórios temporários).
- **Regressão completa do repositório (`466` arquivos `tests/*.test.mjs`, executada em `f0852130`):** **`2.869 / 2.869 PASS`** (`0` fail, `0` skipped).
- **CI controlada GitHub Actions (Run `48313993061` em `f0852130`, `run_emulators=false`, 0 APK/OTA/release):**
  - `expo-native-diagnostic-compile`: **SUCCESS** (`7m48s`) — compilou os 4 arquivos Kotlin promovidos (`:compileDebugKotlin`, `:compileDebugAndroidTestKotlin`, `:bundleReleaseAar`) e aprovou a auditoria de isolamento da Release AAR.
  - `contracts`: **SUCCESS** (`1m8s`), `native-lock-spike`: **SUCCESS** (`1m44s`), `native-lock-android-lab`: **SUCCESS** (`1m38s`).
  - `sqlcipher-android-lab`: **FAILURE** transiente por `HTTP 429 Too Many Requests` do Maven Central (`repo.maven.apache.org`, não relacionado às alterações da R01.2).
  - 4 jobs de emulador/postgres não qualificados permaneceram `SKIPPED`.
- **Pendente de QA física/nativa (não declarado concluído):** QA física Android em aparelho real; execução nativa em hosts reais Windows (`win32` DPAPI/CredMan) e macOS (`darwin` Keychain).
