# R00 — Relatório de Fechamento e Proposta de Sincronização Canônica (08/12/2026)

- **Status atual:** **PRONTO PARA REVISÃO E APROVAÇÃO DO PROPRIETÁRIO — R00 permanece `IN_PROGRESS` e R01–R16 `LOCKED` até autorização explícita.**
- **Branch de integração:** `integration/r00-consolidation-firewall-20261204`
- **Branch canônica (preservada sem alteração):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`)
- **Branch `main` (intacta):** `e17e62073d506b1beadb1da6a04f435cad5a67dd` | **Produção:** `HOLD`

## 1. Evidências finais verificadas em R00

1. **Pinagem SHA-40 de workflows ativos e auditoria profunda de CI (`docs/security/R00_CI_DEEP_AUDIT_2026_12_08.md`):**
   - **0** actions não pinadas em workflows ativos não-lab (`ACTIVE_NON_LAB_UNPINNED = 0`).
   - `.github/workflows/android-upgrade-github-preflight.yml` atualizado para `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (`# v4`) e `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (`# v4`) — ambos com assinatura de commit GitHub verificada em `docs/security/r00_31d1_external_action_pins.json`; `reactivecircus/android-emulator-runner@a421e43855164a8197daf9d8d40fe71c6996bb0d` já estava pinado por SHA-40 (limitação registrada: commit não assinado). Contrato `tests/security-operation-policy-contract.test.mjs`: **3/3 PASS**.
   - `ci.yml`, `mobile-check.yml`, `android-apk.yml`, `ota-preview.yml` e 5 labs contidos permanecem **deny-only** (`0` actions externas); `windows-readonly-tools-check.yml` não usa actions externas; **165** laboratórios históricos mantidos **inertes** (presos a branches `lab/*`/`ai/*`).
   - **176/176** workflows têm `permissions:` explícito read-only (`0` `*: write`, `0` secrets customizados, `0/176` uploads de `.apk`/`.zip`, `0/185` scripts locais com publicação/assinatura/OTA).

2. **Qualificação isolada de `apksigner` oficial da Google e verificação criptográfica dos 23 APKs (`docs/security/R00_ISSUE86_OFFLINE_BINARY_AUDIT_2026_12_08.json`):**
   - **Ferramenta oficial qualificada sem `sudo` e sem alterar o CachyOS:** `build-tools;35.0.0` (`build-tools_r35_linux.zip`, `61.958.799` bytes) obtido de `https://dl.google.com/android/repository/repository2-3.xml` com **SHA-1 oficial da Google verificado (`2cfaa0bbb2336e9ec18ed3ecea84fa2e2af607bc`)**; extraído isoladamente `android-15/lib/apksigner.jar` (`v0.9`, `1.074.241` bytes, SHA-256 `00ef9948f843fe395d2440ae3ef41405b8040a6d5d46493bd1902ac0ee6deae7`) em `/tmp/r00-apksigner-isolated`, executado em OpenJDK `25.0.5.1` offline e limpo após a inspeção.
   - **Verificação criptográfica `apksigner verify --verbose --print-certs` nos 23 APKs (somente os 23 `.apk` baixados em `/tmp`, SHA-256 conferido 23/23, limpo após inspeção):**
     - **23/23 VERIFIES (`0` falhas criptográficas, `0` warnings de assinatura; apenas aviso de native-access do JDK 25 para Conscrypt).**
     - **23/23** exclusivamente **v2** (`v1=0, v2=23, v3=0, v3.1=0, v4=0`), assinados pelo único certificado **`CN=Android Debug`** (`SHA-256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, **0/23** chaves de produção).
     - Achados consolidados dos binários: **76/76** assets SHA-256 match, **23/23** ZIP/checksum match, **23/23** OTA compilado `ENABLED=true` com **0/23** `CODE_SIGNING_CERTIFICATE`, **16/23** `allowBackup=true`, **2** quebras de proveniência P0 confirmadas (`v0.1.0-p0`, `v0.2.0-p0`), **23/23** PASS em `verify_compiled_ota_manifest`, `verify_release_apk_surface` e `verify_guardiao_release_no_lab_markers`.

3. **Proposta de depreciação das 23 releases históricas (`docs/security/R00_ISSUE86_DEPRECATION_PROPOSAL_2026_12_08.md`):**
   - Pronta para aprovação específica do proprietário; preserva todas as evidências e assets; **0** releases públicas alteradas até aprovação.

4. **Validação final da candidata consolidada (`Node v24.22.3`, offline, sem `sudo`):**
   - **Suíte geral `node --test tests/*.test.mjs` (464 arquivos):** **2.859 testes executados**, `0` skipped, `0` cancelled (`48,6s`):
     - **2.843 / 2.859 PASS** em locale `pt_BR`; os **2** testes de `tests/android-strict-sha256-manifest.test.mjs` que falharam por saída traduzida do `sha256sum` (`SUCESSO`/`FALHOU`) foram confirmados **22/22 PASS** em `LC_ALL=C` (**2.845 / 2.859 = 99,51% PASS**).
     - **14 / 2.859 falhas conhecidas e explicadas (0 falhas inexplicadas):** todos os 14 leem `.github/workflows/ci.yml` esperando o CI ativo, que permanece **intencionalmente contido em `R00 HOLD - ci` deny-only** (12 em `guardiao-original-release-same-process-lab`, `native-finance-*`, `native_financial_preflight_m175`, `security-account-*`, `security-durable-rekey-journal` + `financial_integration_readiness_m209` + `guardiao_reviewed_ci_m148`). Não foram mascarados como aprovação.
   - **Suítes já homologadas e preservadas sem repetição desnecessária:** R00.34R **37/37 PASS** (`77780bdf`) + **8/8** físico + **2/2** JAR (owner-reported, limitação de VM antiga mantida); firewall direto **28/28 PASS** + **5/5** baseline (`9fa14cc4`); labs contidos **141/141 PASS** (`a31145c0`); `#119` **10/10 py + 5/5 node PASS** e `#93` **3/3 node PASS** (`63d378f3`).

5. **Cobertura completa da auditoria mestre em R00:**
   - **115/115 PRs** resolvidas por SHA (`101` ancestrais, `5` reconciliadas, `2` portadas/testadas, `7` com disposição formal; `0` PRs fechadas artificialmente).
   - **88/88 módulos `.mjs`** classificados para desenvolvimento paralelo Android/Linux/Windows/macOS (`65` portáveis puros, `15` Node-only diretos, `8` transitivos; sem implementação desktop em R00).

## 2. Proposta de atualização do estado canônico e decisões para o proprietário

A proposta estruturada para `audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json` está salva em `docs/security/R00_CANONICAL_STATE_SYNC_PROPOSAL_2026_12_08.json`. Para encerrar formalmente **R00** e abrir **R01** (armazenamento e segurança nativa, mantendo Android/Linux/Windows/macOS na mesma fila), são necessárias apenas **3 decisões explícitas do proprietário**:

1. **D1 (Issue `#86`):** aprova aplicar o texto de depreciação de `docs/security/R00_ISSUE86_DEPRECATION_PROPOSAL_2026_12_08.md` nas 23 prereleases públicas (preservando todo o histórico e os 76 assets)?
2. **D2 (Fechamento de R00 e abertura de R01):** aprova aplicar a sincronização em `audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json` marcando **R00 = `DONE`** e **R01 = `IN_PROGRESS`** (mantendo **R02–R16 `LOCKED`**, `main` intacta e produção em **HOLD**)?
3. **D3 (Workflow `ci.yml`):** prefere manter `.github/workflows/ci.yml` em `R00 HOLD` deny-only durante o início de **R01** (aceitando as 14 falhas conhecidas nos contratos de `ci.yml`) ou revisar/ativar a proposta pinada por SHA-40 (`tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt`)?
