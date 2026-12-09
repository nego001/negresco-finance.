# R00 — Reconciliação de Evidências com a Auditoria Canônica (08/12/2026)

- **Branch de integração:** `integration/r00-consolidation-firewall-20261204` (reconciliada sobre `a31145c04430e3fd8274b63ad8aa51e929c2ec34`)
- **Fonte canônica consultada (sem troca de branch):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`: `docs/DEVELOPMENT_ORDER.md`, `docs/DEVELOPMENT_STATE.json`, `docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md`)
- **Proteções preservadas:** `main` (`e17e62073d506b1beadb1da6a04f435cad5a67dd`) intacta; gate ativo **R00** (`IN_PROGRESS`); **R01–R16** `LOCKED`; produção em **HOLD**; sem merges automáticos, sem alteração de releases históricas, sem OTA, sem assinatura e sem Gradle.

## 1. Delta entre o estado canônico (`R00.30A`) e a branch de integração

Na branch canônica `audit/ordered-resumption-20261202`, `DEVELOPMENT_STATE.json` ainda registra o checkpoint `R00.30A` (`402bcdcd50e55d0ca232b0ccc815bb0a99953f23`). Desde então, a branch de integração acumulou as seguintes evidências verificadas:

| Frente dentro de R00 | Estado na auditoria (`R00.30A`) | Estado atual na branch de integração | Classificação |
|---|---|---|---|
| Firewall ativo `android-apk.yml` e `ota-preview.yml` (deny-only + fixtures históricos) | 10/10 estáticos; 4 contratos novos não executados | `tests/r00-publication-firewall-hold.test.mjs` executado (`Node v24.22.3`): **4/4 PASS** | **Executado / PASS** |
| Triagem dos 176 workflows e contenção das 5 rotas de upload APK | 174 workflows pendentes | 176/176 triados (`R00_30I4_WORKFLOW_INVENTORY_CLOSURE.md`); 5 rotas contidas (`71e3092a`); **18 arquivos / 141 testes** executados: **141/141 PASS** | **Executado / PASS** (triagem textual; auditoria transitiva pendente) |
| Migração de contratos históricos de firewall | Pendente | **45** arquivos usando `r00_historical_android_workflow.mjs` (incluindo `guardiao-release-no-lab-markers.test.mjs` e `guardiao_tracked_integration_m149.test.mjs`); lote direto **28/28 PASS** (`candidate`) + **5/5 PASS** (`baseline`) | **Executado / PASS** |
| Qualificação física R00.34R (host CachyOS, rootless) | Não iniciado | Sequência física **8/8** e transferência JAR **2/2** (`df515bd7`, reportados pelo proprietário); regressão offline **37/37 PASS** em `68f36522` (`77780bdf`, não repetida) | **Qualificado no escopo local** (perfil antigo de VM não revalidado) |
| Inventário multiplataforma paralelo (Android/Linux/Windows/macOS) em R00 | Não iniciado | **88/88** módulos `.mjs` em `packages/` classificados com fechamento transitivo (**65** portáveis puros, **15** Node-only diretos, **8** Node-only transitivos) | **Classificação estrutural concluída** (sem QA de runtime) |
| Reconciliação por conteúdo e SHA de `#146`, `#148`, `#17` e `#23` | Pendente de verificação na integração | Verificada blob a blob contra `a31145c0` (ver Seção 3); sem merges automáticos | **Reconciliado por SHA/disposição** (execução/QA nos gates aplicáveis) |
| Revisão histórica `#86` (23 prereleases / 76 assets) | Logs correlacionados; binários/disposição pendentes | Contenção `#85` portada e validada (28/28 + 141/141); verificação independente de binários (`0/23`), 16 certificados desconhecidos e disposição das 2 quebras P0 permanecem **bloqueados** (ver Seção 4) | **Bloqueado / Pendente de autorização e verificação independente** |
| Mapa final de integração por SHA (demais PRs/branches) e sincronização de `DEVELOPMENT_STATE.json` | Pendente | Pendente (não alterar branch de auditoria sem revisão explícita) | **Pendente para fechar R00** |

## 2. Evidência dos contratos de firewall (Node `v24.22.3`, offline)

- Os 2 contratos históricos pendentes (`tests/guardiao-release-no-lab-markers.test.mjs` e `tests/guardiao_tracked_integration_m149.test.mjs`) foram migrados para `readHistoricalAndroidWorkflow()` de `tests/helpers/r00_historical_android_workflow.mjs`, preservando **100%** das asserções existentes e mantendo `.github/workflows/android-apk.yml` e `.github/workflows/ota-preview.yml` deny-only intactos.
- **Lote direto de contratos do firewall e M149/M159/M161 (8 arquivos, 28 testes):** **28/28 PASS** (`0` falhas, `2159ms`).
- **Verificação adicional em `R00_HISTORICAL_ANDROID_MODE=baseline` (2 arquivos migrados, 5 testes):** **5/5 PASS** (`0` falhas, `1048ms`).
- **Lote dos 5 workflows de laboratório de upload APK contidos (18 arquivos, 141 testes, executados em `a31145c0`):** **141/141 PASS** (`0` falhas).

## 3. Reconciliação por conteúdo e SHA das PRs divergentes (`#146`, `#148`, `#17`, `#23`)

Comparação direta no banco de objetos Git contra `a31145c0` cruzada com `origin/audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json` (sem merges automáticos):

| PR | Head SHA | Merge-base | Delta vs. `a31145c0` (por blob) | Disposição em R00 |
|---|---|---|---|---|
| **#148** | `3dd1231a75647e5292c6fc9293cf04f94385ad54` | `be538bdf` | **2/2** arquivos desde merge-base **IDENTICAL** (`SyntheticHistoryResultsPanelTest.kt` `1238b11171`, `SyntheticFormInputDisplay.kt` `ae55175c68`); confirma `10/10 identical_blobs` na auditoria | **Conteúdo integralmente presente na integração.** Sem merge; QA físico pendente em **R01**. |
| **#146** | `c6378c68db74c4f138bc5f838e4295df69a35769` | `bcce4af3` | **1/6** **IDENTICAL** (`docs/security/P0_PHASE1_PHYSICAL_QA_2026-11-30.md` `820aee436e`, evidência histórica preservada sem atribuir a outro SHA); **5/6** **ABSENT_IN_HEAD** (`.github/workflows/phase1-physical-qa-apk.yml` + 4 scripts `tooling/android/phase1_*`) | **Reconciliada por disposição.** Não reintroduzir workflow de APK durante o HOLD de R00; scripts de QA físico adiados para revisão nos gates aplicáveis (**R01/R03**). |
| **#17** | `6361a3f95eae06b5a9e4388679f2df721f18d9d0` | `c11ecb55` | **3/5** **IDENTICAL** (`docs/ai-social/{ARQUITETURA,CATALOGO-17-IAS,PLANO}-*.md`); **2/5** **DIVERGENT** (`docs/AI_MULTIAGENT_FUTURE_VISION.md`, `docs/ROADMAP.md` — versões atuais preservadas) | **Requisitos documentais reconciliados.** Conflito de catálogo (`Leonardo` histórico vs. `Otávio` atual; 17 visíveis) preservado para decisão em **R07/R12**. Sem merge. |
| **#23** | `177df8c2a89b0a5c762de54e51a43b8dd81d8757` | `0b751fdd` | **2/3** **IDENTICAL** (`docs/PRODUCT_VISION_INTELLIGENT_ECOSYSTEM_V1.md`, `docs/SECURITY_AI_RECOVERY_ARCHITECTURE_V1.md`); **1/3** **DIVERGENT** (`docs/ROADMAP.md` — versão atual `2078f625d0` preservada) | **Requisitos documentais reconciliados.** Implementação vinculada a **R04/R07/R15**. Sem merge. |

## 4. Revisão da Issue `#86` (23 prereleases históricas — nenhuma release alterada)

Inventário preservado em `docs/security/r00_historical_releases_86_inventory.json` e `origin/audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json`:
- **Escopo observado:** **23** prereleases públicas (21 candidatos V3.1 + 2 P0), **76** assets (`23` APKs, `23` ZIPs, `23` checksums, `7` relatórios de assinatura), **18** downloads totais (**10** downloads de APK).
- **Correlação de logs já registrada:** `23/23` digests de APK correlacionados; `21/23` coincidem com o run original; **2 quebras de proveniência de tag P0** (`v0.1.0-p0` e `v0.2.0-p0`, substituídos em 18/10/2026 com hashes divergentes dos runs originais); `7` certificados de debug logados, **16 identidades de certificado desconhecidas nos logs**; `22` manifestos com OTA preview gerado (`21` em source config).
- **Avanço concluído em R00:** contenção `#85` portada e verificada na integração (`android-apk.yml` e `ota-preview.yml` deny-only; 5 rotas de upload APK contidas; **28/28** + **141/141** contratos PASS).
- **Bloqueios abertos que impedem encerrar `#86` (exigem autorização do proprietário / R03):**
  1. **Verificação independente de binários (`0/23`):** requer download controlado e inspeção offline de SHA-256, assinatura/certificado e manifesto OTA compilado dos 23 APKs/ZIPs (não executada sem autorização explícita).
  2. **Disposição formal do proprietário** para `v0.1.0-p0`, `v0.2.0-p0` e as demais 21 prereleases (preservar evidências, definir aviso/depreciação sem apagar registros históricos).
  3. **Identificação dos 16 certificados desconhecidos** e **destinatários de teste** dos 10 downloads de APK (sem inferir a partir de contadores).

## 5. Mapa de integração das 115/115 PRs da auditoria mestre por SHA

Verificação direta no banco de objetos Git local contra `a31145c0` sobre todas as **115 PRs** listadas em `origin/audit/ordered-resumption-20261202:docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md`:
- **115/115** presentes no banco de objetos local (`0` ausentes).
- **101/115 (87,8%)** são **ancestrais diretas** do `HEAD` da integração (`git merge-base --is-ancestor` = verdadeiro).
- **5/115** divergentes já reconciliadas por SHA/disposição: `#85` (integrada na `main` e portada na integração), `#148`, `#146`, `#17`, `#23` (ver Seção 3).
- **9/115** divergentes restantes mapeadas blob a blob (nenhum merge automático; nenhum novo workflow de lab):
  - **2 sem arquivos ausentes (evoluídas na integração, revisadas em `ota_chain_57_68`):** `#59` (`bda05860`, R03, 2 `DIFF` em OTA manifest) e `#63` (`a9ef7b38`, R03, 2 `EQ` + 1 `DIFF` em OTA runtime).
  - **7 com artefatos de laboratório ausentes no `HEAD` (pendentes de disposição pontual — portar apenas verificadores puros se não cobertos, sem reabrir workflows de lab):**
    - `#93` (`19de8de7`, R03): 3 ausentes (`expo_cert_import_call_boundaries.cjs`, teste, doc) + 1 `DIFF`
    - `#98` (`55cccf49`, R03): 3 ausentes (`forge-142-provenance-lab.yml`, teste, doc) + 1 `EQ`
    - `#103` (`b3ef0172`, R01/R05) e `#105` (`3df4e019`, R01/R05): 1 doc de lab ausente cada + 3 `DIFF`
    - `#116` (`d23234b2`, R01/R05): 1 doc de lab ausente
    - `#117` (`9b0f78e8`, R01/R05): 4 ausentes (`audit_guardiao_pdf_receipt_zip.py`, testes e doc)
    - `#119` (`f7a84255`, R01/R05): 4 ausentes (`guardiao_pdf_synthetic_privacy_gate.py`, testes, doc, workflow de lab) + 2 `DIFF`

## 6. Diretriz permanente reforçada (02/12/2026, reiterada em 08/12/2026) e próximo passo único

- **Diretriz permanente:** prioridade absoluta é resolver todas as pendências da auditoria mestre na ordem rigorosa **R00–R16** para **terminar o software**, sem acumular experimentos indefinidamente. Não criar novas funcionalidades enquanto houver pendências obrigatórias do gate ativo; não confundir implementação isolada, testes sintéticos ou CI aprovada com funcionalidade integrada e homologada; reaproveitar tudo que já foi aprovado sem reiniciar etapas desnecessariamente; nunca apagar evidências nem fechar PRs/issues apenas para reduzir números; manter Android, Linux, Windows e macOS na mesma fila `R00–R16`.
- **Limitações mantidas:** perfil antigo de VM não revalidado; nenhuma execução acima equivale a QA físico de aplicativo, build Gradle ou autorização de release; `DEVELOPMENT_STATE.json` na branch `audit/ordered-resumption-20261202` continua como fonte canônica única.
- **Próximo passo único em R00:** concluir a **disposição pontual das 9 PRs divergentes restantes** (`#59`, `#63`, `#93`, `#98`, `#103`, `#105`, `#116`, `#117`, `#119` — verificando cobertura na base atual sem criar novos labs) e preparar o relatório final de fechamento de **R00** + proposta de atualização de `DEVELOPMENT_STATE.json` para aprovação do proprietário (mantendo `#86` explicitamente bloqueada para decisão do proprietário / gate **R03**).
