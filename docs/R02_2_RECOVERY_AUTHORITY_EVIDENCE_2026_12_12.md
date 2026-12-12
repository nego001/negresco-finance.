# R02.2 — Autoridade de Recuperação Independente, Anti-Rollback CAS e Recibos Assinados Ed25519

- **Data:** 12/12/2026
- **Projeto & Workspace:** Negresco Finance — `/home/negresco-os/Projetos/negresco-finance`
- **Branch:** `integration/r00-consolidation-firewall-20261204`
- **Commit base:** `0ce647ec79e449e094b1cf7aac23d486a2036416`
- **Gate ativo:** `R02 IN_PROGRESS` (`R00 DONE`, `R01 TECH_COMPLETE_EXTERNAL_QA_BLOCKED`, `R03–R16 LOCKED`, `main` protegida por Ruleset `29075727`, produção em `HOLD`)
- **Ambiente verificado:** `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3` (Web Crypto Ed25519 + SHA-256).

## 1. Implementação entregue (ESM puro multiplataforma)
- **Criado:** `packages/security-core/src/recovery-authority-contract-v1.mjs`
  - **Portabilidade pura:** zero imports `node:*`; usa exclusivamente Web Crypto padrão (`crypto.subtle` Ed25519 + SHA-256, `crypto.getRandomValues`, `performance.now`), portável entre Android, Linux, Windows e macOS.
  - **Separação criptográfica de domínios e modos:** `EXTERNAL_INDEPENDENT_AUTHORITY` vs. `LOCAL_SCOPED_AUTHORITY` com domínios de assinatura separados (`NEGRESCO_R02_CHALLENGE_EXTERNAL_V1`, `NEGRESCO_R02_CHALLENGE_LOCAL_V1`, `NEGRESCO_R02_RECEIPT_EXTERNAL_V1`, `NEGRESCO_R02_RECEIPT_LOCAL_V1`) e âncoras de confiança pinadas por modo (`AuthorityTrustRegistry`). Recibos `LOCAL_SCOPED_AUTHORITY` são rejeitados fail-closed (`R02_AUTHORITY_MODE_VIOLATION`) para `CROSS_DEVICE_RECOVERY` ou quando `requireExternalAuthority=true`.
  - **Anti-rollback monotônico & CAS:** `IndependentRecoveryAuthorityV1` mantém estado monotônico por `(accountId, vaultGeneration, checkpointSeq, stateHash, lastReceiptHash)` com `exportMonotonicState()` / `initialState` para persistência durável, rejeitando rollback (`R02_ROLLBACK_DETECTED`), regressão de geração (`R02_GENERATION_REGRESSION`), saltos de sequência (`R02_SEQUENCE_GAP_DETECTED`), corridas CAS concorrentes e relógio regressivo (`R02_CLOCK_SKEW_DETECTED`).
  - **Desafios e Nonces:** desafios assinados Ed25519 com nonce fresco de 32 bytes (`64` hex), expiração monotônica (`performance.now()`) e consumo single-use (`R02_CHALLENGE_REPLAYED`, `R02_CHALLENGE_EXPIRED`).
  - **Recibos encadeados assinados (Ed25519):** recibos determinísticos vinculados por `previousReceiptHash` desde `GENESIS_RECEIPT_HASH`, verificáveis isoladamente (`verifySignedReceipt`) ou em cadeia completa (`verifyReceiptChain`), integrados a eventos de auditoria somente metadados (`packages/audit-core/src/events.mjs`).

## 2. Resultados reais verificados
- **Suíte direcionada R02.2 (`tests/r02-2-recovery-authority-contract.test.mjs`):**
  - Comando: `node --test tests/r02-2-recovery-authority-contract.test.mjs`
  - Resultado literal: **`4 / 4 PASS`** (`0` fail, `0` skipped, `161,53 ms`) — portabilidade zero `node:*`, ciclo completo Ed25519 + CAS + rekey + cross-device + reload durável, adversariais anti-rollback/replay/gap/CAS/expiração monotônica, e separação criptográfica `LOCAL` vs. `EXTERNAL` + adulteração/chave não ancorada/cadeia quebrada.
- **Regressão completa do repositório (`468` arquivos `tests/*.test.mjs`):**
  - Comando: `PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`
  - Resultado literal: **`2.878 / 2.878 PASS`** (`0` fail, `0` skipped, `0` cancelled, `43,05 s`).
- **Limpeza:** zero diretórios temporários remanescentes em `/tmp`.

## 3. Bloqueios e limitações mantidos ativos
- **R02 pendente (`R02.3`–`R02.5`):** envelope portável criptografado (`PortableRecoveryEnvelopeV1`), integração com journal 2-fases no `FinancialVaultDomainService` + `SqlCipherNativeVaultAdapter` e demonstração de fronteira externa (serviço/processo independente ou decisão de escopo local limitado) + espelho Kotlin `src/main`.
- **Bloqueios externos da R01 mantidos abertos pré-release:** QA física em aparelho Android real (`#120`/`#126`), execução nativa em host Windows real (DPAPI/CredMan) e execução nativa em host macOS real (Keychain).
