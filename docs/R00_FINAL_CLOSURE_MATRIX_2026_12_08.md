# R00 — Matriz Final de Pendências, Disposição das 115 PRs e Auditoria Transitiva (08/12/2026)

- **Branch de integração:** `integration/r00-consolidation-firewall-20261204` (atualizada após `63d378f39002563a877dbbcf63c20ba5df40b456`)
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
| 5 | Auditoria profunda de CI (176 workflows, 19 uploads, 6 actions `@v4`, 167 triggers `push`, dependências indiretas) | `docs/security/R00_CI_DEEP_AUDIT_2026_12_08.md`: **176/176** `permissions:` explícito read-only (`0` write, `0` secrets); **0/176** sobem `.apk`/`.zip`; **0/167** `push` irrestritos (`165` presos a `lab/*`/`ai/*`, `2` `path_only` read-only); mapeadas **6** actions `@v4` e deps indiretas (`96` npm, `87` gradle, `62` apt, `6` curl) | Este commit | **AUDITORIA CONCLUÍDA — PINNING DE WORKFLOWS ATIVOS PENDENTE** | R00 (workflows ativos) / R03 (supply chain completa) | Pinning SHA-40 nos workflows ativos não-lab (`ci.yml`, `mobile-check.yml`, `windows-readonly-tools-check.yml`) e manutenção dos labs históricos inertes |
| 6 | Issue `#86` (23 prereleases / 76 assets / 2 quebras P0 `v0.1.0-p0` e `v0.2.0-p0`) | `docs/security/R00_ISSUE86_OFFLINE_BINARY_AUDIT_2026_12_08.json`: **76/76** assets baixados em `/tmp` (limpo após inspeção) e validados (`76/76` SHA-256 match, `23/23` checksums e ZIPs exatos); **23/23** assinados em v2 com **Android Debug** (`fac61745dc09...`, `0` chaves de produção); **23/23** com OTA compilado `ENABLED=true` e `0/23` `CODE_SIGNING_CERTIFICATE`; **16/23** `allowBackup=true`; **23/23** PASS em `verify_compiled_ota_manifest`, `verify_release_apk_surface`, `verify_guardiao_release_no_lab_markers`; 2 quebras P0 confirmadas nos binários. Limitação: `apksigner` ausente no host; destinatários dos 10 downloads não inferíveis | Este commit | **INSPEÇÃO BINÁRIA 23/23 CONCLUÍDA — DISPOSIÇÃO DO PROPRIETÁRIO PENDENTE** | R00 (disposição) / R03 (`apksigner verify` + release permanente) | Proprietário registrar disposição formal de aviso/depreciação das 23 prereleases públicas (sem apagar evidências) e confirmar se `apksigner verify` fica para R03 |
| 7 | Validação final da candidata + sincronização de `DEVELOPMENT_STATE.json` na branch canônica `audit/ordered-resumption-20261202` | `DEVELOPMENT_STATE.json` canônico ainda em `R00.30A` (`402bcdcd`); consolidação R00 pendente de sincronização formal | `ae21e75c` | **PENDENTE OBRIGATÓRIO EM R00** | R00 | Após pinning dos workflows ativos (item 5) e registro da disposição do proprietário em `#86` (item 6), executar validação local final da candidata e sincronizar `DEVELOPMENT_STATE.json` na branch canônica para fechamento formal de R00 |
| 8 | Cofre SQLCipher nativo, biometria por operação, Guardião `#120`/`#126`, QA físico `#146`/`#148`, adaptadores multiplataforma | Módulos/contratos existentes na base; QA físico na candidata exata pendente | `9fa14cc4` | **DESTINADO A GATE FUTURO** | **R01** (e R05 para fluxo PDF) | Iniciar somente após fechamento formal de R00 |
| 9 | Autoridade independente SEC-05K, anti-rollback, recuperação entre aparelhos | Contratos offline parciais na base | `9fa14cc4` | **DESTINADO A GATE FUTURO** | **R02** | Iniciar somente após fechamento de R01 |
| 10 | Certificado permanente, OTA/atualização segura, QA-01..40, `#83` (`node-forge 1.4.4` / `#98`), SBOM, encerramento final `#86` | Scanner `#93` portado; lockfile/contratos preservados | Este commit | **DESTINADO A GATE FUTURO** | **R03** | Iniciar somente após fechamento de R02 |
| 11 | Identidade (`#23`), ecossistema financeiro, inteligência, agentes (`#17`: `Leonardo` vs `Otávio`), NCIF, Guardião IAs, IA real, Docs, Academy, Homologação, Integrações, Lançamento | Requisitos documentais reconciliados (`#17`, `#23`) | `9fa14cc4` | **DESTINADO A GATES FUTUROS** | **R04–R16** | Executar estritamente na ordem da fila |

## 4. Conclusão de gate e próximo passo concreto

- **R00 NÃO está encerrado** e **R01 permanece `LOCKED`** enquanto os itens **5** (pinning SHA-40 dos workflows ativos não-lab), **6** (disposição formal do proprietário sobre as 23 prereleases `#86` já auditadas) e **7** (validação final da candidata + sincronização de `DEVELOPMENT_STATE.json` na branch canônica `audit/ordered-resumption-20261202`) não forem concluídos.
- **Próxima ação concreta em R00:**
  1. Aplicar pin SHA-40 imutável nas actions dos workflows ativos não-lab (`ci.yml`, `mobile-check.yml`, `windows-readonly-tools-check.yml`) verificando compatibilidade com todos os contratos de CI;
  2. Registrar a disposição formal do proprietário sobre os achados comprovados de `#86` (23/23 Android Debug + OTA preview sem code signing + 2 quebras P0; aviso/depreciação sem apagar evidências);
  3. Executar validação final da candidata e sincronizar `DEVELOPMENT_STATE.json` em `audit/ordered-resumption-20261202` sob aprovação explícita para encerrar **R00** e abrir **R01**.
