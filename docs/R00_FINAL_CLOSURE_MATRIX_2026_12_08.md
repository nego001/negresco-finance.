# R00 — Matriz Final de Pendências, Disposição das 115 PRs e Auditoria Transitiva (08/12/2026)

- **Branch de integração:** `integration/r00-consolidation-firewall-20261204` (atualizada após `5bde8076940f8379cddfebaa34c17a6e160045ba`)
- **Fonte canônica consultada (sem troca de branch):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`)
- **Status do gate:** **R00 permanece `IN_PROGRESS`** (não encerrado; **R01–R16 `LOCKED`**; `main` `e17e6207` intacta; produção em **HOLD**).

## 1. Disposição técnica das 9 PRs divergentes restantes (fechando 115/115 PRs por SHA)

Total da auditoria mestre: **115/115 PRs** presentes no banco de objetos Git local — **101** ancestrais diretas do `HEAD`, **5** reconciliadas anteriormente (`#85`, `#148`, `#146`, `#17`, `#23`) e **9** resolvidas tecnicamente abaixo (sem criar novos workflows de laboratório e sem descartar requisitos):

| PR | SHA | Gate | Ação técnica executada / Disposição | Evidência real |
|---|---|---|---|---|
| **#119** | `f7a84255` | R01/R05 | **PORTADO E INTEGRADO (código + testes, sem workflow de lab):** `tooling/android/guardiao_pdf_synthetic_privacy_gate.py`, `tooling/android/test_guardiao_pdf_synthetic_privacy_gate.py`, gancho fail-closed em `guardiao_android_export_pdf_text_emulator_smoke.py` e contrato em `tests/guardiao-android-invalid-arrecadacao48-contract.test.mjs` | **10/10** unittest PASS (`0.001s`) + **5/5** node tests PASS |
| **#93** | `19de8de7` | R03 | **PORTADO E INTEGRADO (scanner puro + testes, sem reativar workflow de lab):** `tooling/android/expo_cert_import_call_boundaries.cjs` e `tests/expo-cert-import-call-boundaries.test.mjs` (preserva `image-size-major-lab.yml` contido sob R00 HOLD) | **3/3** node tests PASS (`~80ms`) |
| **#117** | `9b0f78e8` | R01/R05 | **COBERTO POR VALIDADORES MAIS FORTES NA INTEGRAÇÃO:** `verify_collection48_receipt.py`, `verify_collection48_receipt_pair.py`, `verify_guardiao_api28_two_cycle_receipts.py`, `verify_original_release_repeat_receipts.py` já cobrem auditoria de recibos sem duplicar validador; evidência histórica preservada em `9b0f78e8` | Conferido em `tooling/android/` + nota `guardiao_semantic_privacy_113_119` |
| **#59** | `bda05860` | R03 | **SUPERADA PELA EVOLUÇÃO DA INTEGRAÇÃO:** 0 ausentes; `tests/android-compiled-ota-manifest.test.mjs` e `verify_compiled_ota_manifest.py` evoluíram (`+2..4` commits após merge-base `85642f46`). Não sobrescrever | Comparação git blob/log vs. `HEAD` |
| **#63** | `a9ef7b38` | R03 | **SUPERADA PELA EVOLUÇÃO DA INTEGRAÇÃO:** 0 ausentes; 2/3 blobs idênticos e `android-compiled-ota-runtime.test.mjs` evoluído (`+4` commits após `a78b46a4`). Não sobrescrever | Comparação git blob/log vs. `HEAD` |
| **#103** | `b3ef0172` | R01/R05 | **SUPERADA NA INTEGRAÇÃO / DOC HISTÓRICO NO SHA:** 3 arquivos evoluíram (`+7..13` commits após `99dfe44b`); apenas doc histórico de lab ausente. QA emulador/físico segue em R01/R05 | Comparação git blob/log vs. `HEAD` |
| **#105** | `3df4e019` | R01/R05 | **SUPERADA NA INTEGRAÇÃO / DOC HISTÓRICO NO SHA:** 3 arquivos evoluíram (`+7..13` commits após `cd08521a`); apenas doc histórico de lab ausente. Gate explícito de probe sintético segue em R01/R05 | Comparação git blob/log vs. `HEAD` |
| **#116** | `d23234b2` | R01/R05 | **CÓDIGO INTEGRADO / DOC HISTÓRICO NO SHA:** apenas 1 doc de lab ausente (`guardiao-p0-48-android-api28-stability-gate.md`); evidência preservada em `d23234b2` | Comparação git blob/log vs. `HEAD` |
| **#98** | `55cccf49` | R03 | **DESTINADA A R03 (SEM DOWNGRADE):** base atual usa `node-forge 1.4.4`; workflow `forge-142-provenance-lab.yml` era específico de `1.4.2`. Preservar contratos negativos em `55cccf49` e adaptar para versão atual na qualificação `#83` em **R03** | Comparação git blob + auditoria `#83` |

## 2. Auditoria transitiva dos 176 workflows e 185 scripts locais

Varredura automatizada sobre **176/176** arquivos `.github/workflows/*.yml` e **185** scripts locais referenciados:
- **Permissões de escrita (`contents/packages/id-token/deployments/actions: write`):** **0/176**.
- **Secrets não-padrão (`secrets.*` exceto `GITHUB_TOKEN`):** **0/176**.
- **Scripts locais com comandos de publicação/release/OTA/assinatura (`gh release`, `eas update`, `npm publish`, `assembleRelease`, `bundleRelease`, `apksigner sign`, `jarsigner`):** **0/185**.
- **Menção direta a `gh release` em workflow:** **1/176** (`android-upgrade-github-preflight.yml`, apenas `gh release download` somente-leitura).
- **Achados remanescentes de governança CI / supply chain (não são rotas de publicação, mas exigem tratamento antes de CI final / R03):**
  1. **6 actions externas sem pin de SHA completo (40 hex)** em workflows de laboratório (`actions/checkout@v4`, `actions/download-artifact@v4`, `actions/setup-java@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`, `gradle/actions/setup-gradle@v4`).
  2. **167 workflows com trigger `push`** (com filtros de path de labs históricos).
  3. **19 workflows de lab com `upload-artifact` + menção a `apk`** (logs/relatórios JSON de labs; exige verificação de escopo antes de reabilitar CI).

## 3. Matriz final de pendências e critérios de aceite da R00

| # | Pendência / Critério | Evidência verificada | SHA | Situação | Gate responsável | Próxima ação concreta |
|---|---|---|---|---|---|---|
| 1 | Contenção de publicação `#85` (`android-apk.yml`, `ota-preview.yml`) e 5 rotas de upload APK | Workflows ativos deny-only intactos; **28/28** firewall direto + **5/5** baseline + **141/141** labs contidos PASS (`Node v24.22.3`) | `9fa14cc4` | **RESOLVIDO EM R00** | R00 | Manter deny-only até R03 |
| 2 | Qualificação física local R00.34R + regressão offline 37 testes | **8/8** físico + **2/2** JAR (reportados pelo proprietário); **37/37** regressão offline PASS (`0.564s`, CachyOS, UID 1000) | `77780bdf` | **RESOLVIDO NO ESCOPO LOCAL** (perfil antigo de VM não revalidado) | R00 | Manter limitação de VM registrada; não repetir sem regressão |
| 3 | Inventário multiplataforma paralelo (Android/Linux/Windows/macOS) | **88/88** `.mjs` em `packages/` classificados com fechamento transitivo (**65** portáveis puros, **15** Node-only diretos, **8** transitivos) | `a31145c0` | **RESOLVIDO EM R00** (estático) | R00 (execução/adaptadores em R01–R16) | Usar fronteiras nos gates R01+ sem implementar desktop em R00 |
| 4 | Reconciliação das 115/115 PRs da auditoria mestre por SHA/conteúdo | **101** ancestrais + **5** reconciliadas (`#85/#148/#146/#17/#23`) + **2** portadas e testadas (`#119` 15/15 PASS, `#93` 3/3 PASS) + **7** com disposição técnica formal (`#59/#63/#98/#103/#105/#116/#117`) | Este commit | **RESOLVIDO EM R00** | R00 (QA/código de produto nos gates alvo) | Não fechar PRs artificialmente; manter rastreabilidade |
| 5 | Auditoria profunda de CI e pinagem SHA-40 de workflows ativos | `docs/security/R00_CI_DEEP_AUDIT_2026_12_08.md` + pin SHA-40 aplicado em `android-upgrade-github-preflight.yml` (`ACTIVE_NON_LAB_UNPINNED=0`, `security-operation-policy-contract.test.mjs` **3/3 PASS**); `ci.yml`/`mobile-check.yml`/`android-apk.yml`/`ota-preview.yml` deny-only; 165 labs históricos inertes | Este commit | **RESOLVIDO EM R00** (supply chain completa de labs/builds segue em R03) | R00 / R03 | Decisão D3 do proprietário sobre manter `ci.yml` em HOLD ou ativar proposta pinada |
| 6 | Issue `#86` (23 prereleases / 76 assets / 2 quebras P0 `v0.1.0-p0` e `v0.2.0-p0`) | `docs/security/R00_ISSUE86_OFFLINE_BINARY_AUDIT_2026_12_08.json` + **23/23 VERIFIES** com `apksigner.jar` oficial Google (`build-tools;35.0.0`, SHA-1 oficial conferido, isolado em `/tmp` e limpo): **23/23** v2 `CN=Android Debug` (`fac61745dc09...`), **23/23** OTA compilado `ENABLED=true` (`0/23` code signing), **16/23** `allowBackup=true`, **76/76** SHA-256 match, **23/23** ZIP/checksum/surface/lab-marker PASS; proposta de depreciação pronta em `docs/security/R00_ISSUE86_DEPRECATION_PROPOSAL_2026_12_08.md` (0 releases alteradas) | Este commit | **AUDITORIA TÉCNICA 23/23 CONCLUÍDA — AGUARDANDO APROVAÇÃO D1 DO PROPRIETÁRIO** | R00 (aprovação D1) / R03 (release permanente) | Proprietário aprovar D1 para aplicar aviso de depreciação preservando todas as evidências |
| 7 | Validação final da candidata + proposta de fechamento R00 e sincronização canônica | `node --test tests/*.test.mjs`: **2.843/2.859 PASS** (`pt_BR`) / **2.845/2.859 PASS** (`LC_ALL=C`, `android-strict-sha256-manifest` 22/22 PASS), **14/2.859** falhas explicadas exclusivamente por `ci.yml` em `R00 HOLD` deny-only (`0` inexplicadas); relatório e JSON de sincronização prontos (`docs/R00_CLOSURE_REPORT_AND_CANONICAL_SYNC_PROPOSAL_2026_12_08.md`, `docs/security/R00_CANONICAL_STATE_SYNC_PROPOSAL_2026_12_08.json`) | Este commit | **PRONTO PARA REVISÃO — AGUARDANDO APROVAÇÃO D2 DO PROPRIETÁRIO** | R00 | Proprietário revisar D1/D2/D3 e autorizar sincronização em `audit/ordered-resumption-20261202` para encerrar R00 e abrir R01 |
| 8 | Cofre SQLCipher nativo, biometria por operação, Guardião `#120`/`#126`, QA físico `#146`/`#148`, adaptadores multiplataforma | Módulos/contratos existentes na base; QA físico na candidata exata pendente | `9fa14cc4` | **DESTINADO A GATE FUTURO** | **R01** (e R05 para fluxo PDF) | Iniciar somente após fechamento formal de R00 |
| 9 | Autoridade independente SEC-05K, anti-rollback, recuperação entre aparelhos | Contratos offline parciais na base | `9fa14cc4` | **DESTINADO A GATE FUTURO** | **R02** | Iniciar somente após fechamento de R01 |
| 10 | Certificado permanente, OTA/atualização segura, QA-01..40, `#83` (`node-forge 1.4.4` / `#98`), SBOM, encerramento final `#86` | Scanner `#93` portado; lockfile/contratos preservados | Este commit | **DESTINADO A GATE FUTURO** | **R03** | Iniciar somente após fechamento de R02 |
| 11 | Identidade (`#23`), ecossistema financeiro, inteligência, agentes (`#17`: `Leonardo` vs `Otávio`), NCIF, Guardião IAs, IA real, Docs, Academy, Homologação, Integrações, Lançamento | Requisitos documentais reconciliados (`#17`, `#23`) | `9fa14cc4` | **DESTINADO A GATES FUTUROS** | **R04–R16** | Executar estritamente na ordem da fila |

## 4. Conclusão de gate e próximo passo concreto

- **Todas as verificações técnicas obrigatórias de R00 foram concluídas com evidência real.**
- **R00 permanece `IN_PROGRESS` e R01 permanece `LOCKED`** aguardando exclusivamente a revisão e aprovação explícita do proprietário sobre as decisões **D1** (depreciação das 23 releases `#86`), **D2** (sincronização canônica em `audit/ordered-resumption-20261202` encerrando R00 e abrindo R01) e **D3** (política de `ci.yml`) descritas em `docs/R00_CLOSURE_REPORT_AND_CANONICAL_SYNC_PROPOSAL_2026_12_08.md`.
