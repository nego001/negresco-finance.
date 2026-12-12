# R02.3 — Envelope Portável Criptografado Multiplataforma (`PortableRecoveryEnvelopeV1`) e Kit de Alta Entropia

- **Data:** 12/12/2026
- **Projeto & Workspace:** Negresco Finance — `/home/negresco-os/Projetos/negresco-finance`
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `cc438797ea90bbece8af91c7431a1aef7aa51097`
- **Gate ativo:** `R02 IN_PROGRESS` (`R00 DONE`, `R01 TECH_COMPLETE_EXTERNAL_QA_BLOCKED`, `R03–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Ambiente verificado:** `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3` (Web Crypto `AES-256-GCM`, `HKDF-SHA256`, `HMAC-SHA256`, `SHA-256`, `Ed25519`).

## 1. Implementação entregue (ESM puro multiplataforma)
- **Criado:** `packages/security-core/src/portable-recovery-envelope-v1.mjs`
  - **Portabilidade pura:** zero imports `node:*`; interoperável entre Android, Linux, Windows e macOS usando Web Crypto padrão e reutilizando `packages/security-core/src/recovery-authority-contract-v1.mjs` + `packages/audit-core/src/events.mjs`.
  - **Kit de recuperação de alta entropia:** `generateHighEntropyRecoveryKit()` (256 bits via `crypto.getRandomValues`, `kitId` não secreto e checksum SHA-256 de 8 hex `NGFRK1-kit-...`), validação estrita `parseAndValidateRecoveryKit()` rejeitando chaves fracas/baixa entropia (`R02_ENV_WEAK_RECOVERY_KIT`) e checksum inválido (`R02_ENV_INVALID_RECOVERY_KIT_CHECKSUM`) sem vazar segredo em erros, com zeragem imediata de `secretBytes` em `finally`.
  - **Derivação por propósito (`deriveEnvelopeKeys`):** `HKDF-SHA256` com salt aleatório de 32 bytes e `info` por domínio gerando chaves não extraíveis (`encryptionKey` AES-256-GCM + `contextMacKey` HMAC-SHA256 para comprometimento de chave).
  - **Selagem e abertura (`sealPortableRecoveryEnvelope`, `verifyPortableRecoveryEnvelopeManifest`, `openPortableRecoveryEnvelope`):** `AES-256-GCM` com AAD vinculando `schemaVersion`, `envelopeId`, `accountId`, `vaultGeneration`, `checkpointSeq`, `stateHash`, `kitId` e `originPlatform`; manifesto canônico assinado em `Ed25519` com separação de domínio `EXTERNAL_INDEPENDENT_AUTHORITY` vs. `LOCAL_SCOPED_AUTHORITY`, compatível com recibos assinados da `R02.2`, proteção anti-rollback (`minGeneration`, `minCheckpointSeq`) e eventos de auditoria somente metadados.

## 2. Resultados reais verificados
- **Suíte direcionada R02.3 + R02.2 (`tests/r02-3-portable-recovery-envelope.test.mjs` + `tests/r02-2-recovery-authority-contract.test.mjs`):**
  - Comando: `node --test tests/r02-3-portable-recovery-envelope.test.mjs tests/r02-2-recovery-authority-contract.test.mjs`
  - Resultado literal: **`8 / 8 PASS`** (`4/4` em `r02-3-portable-recovery-envelope.test.mjs`, `0` fail, `0` skipped, `180,64 ms`).
- **Regressão completa do repositório (`469` arquivos `tests/*.test.mjs`):**
  - Comando: `PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`
  - Resultado literal: **`2.882 / 2.882 PASS`** (`0` fail, `0` skipped, `0` cancelled, `39,75 s`).
- **Limpeza:** zero diretórios temporários remanescentes em `/tmp`.

## 3. Bloqueios e limitações mantidos ativos
- **R02 pendente (`R02.4`–`R02.5`):** integração no `FinancialVaultDomainService` + `SqlCipherNativeVaultAdapter` com `vault_meta`, journal 2-fases (`PREPARED`/`COMMITTED`) e recuperação cross-device + pós-crash no `sqlcipher 4.18.0`; seguida pela qualificação de fronteira externa + espelho Kotlin `src/main` + CI `5/5`.
- **Bloqueios externos obrigatórios pré-release da R01 (mantidos abertos):** QA física em dispositivo Android real (`#120`/`#126`), execução nativa em host Windows real (DPAPI/CredMan) e execução nativa em host macOS real (Keychain).
