# R00 — Relatório de Fechamento e Proposta de Sincronização Canônica (08/12/2026 — Revisão Final)

- **Status atual:** **R00 permanece `IN_PROGRESS` e R01–R16 `LOCKED` (conforme decisão D2 do proprietário).**
- **Branch de integração:** `integration/r00-consolidation-firewall-20261204`
- **Branch canônica (preservada sem alteração):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`)
- **Branch `main` (intacta):** `e17e62073d506b1beadb1da6a04f435cad5a67dd` | **Produção:** `HOLD`

## 1. Resumo das decisões do proprietário aplicadas nesta revisão

- **D1 — APLICADO E VERIFICADO (`docs/security/R00_ISSUE86_DEPRECATION_APPLIED_2026_12_08.json`):** avisos de depreciação (experimental / `Android Debug` / OTA preview sem code signing / orientação explícita de **preservação/exportação de dados antes de desinstalar** / adendo de proveniência em `v0.1.0-p0` e `v0.2.0-p0`) aplicados exclusivamente no corpo das **23/23 prereleases históricas** via GitHub API, preservando o texto original abaixo. Verificação pós-edição: `releases: 23 → 23`, `assets: 76 → 76`, **`all_76_assets_identical_id_name_size_digest = true`**, `all_23_prerelease_true = true`, `all_23_marked_deprecated = true` (`0` binários excluídos ou substituídos).
- **D2 — RESPEITADO:** R00 **não encerrado** e R01 **não aberto**; branch `audit/ordered-resumption-20261202` não modificada.
- **D3 — CI CANDIDATA QUALIFICADA E MANTIDA INATIVA SOB `R00 HOLD`:**
  - `tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt` (`b5c6cb08...`) revisada: `workflow_dispatch` manual (`run_emulators: false`), `permissions: contents: read`, `persist-credentials: false`, **6/6 actions pinadas por SHA-40**, zero `*: write`, zero secrets customizados, zero publicação/assinatura/OTA, lockfile obrigatório incondicional e upload de artefatos isolado com `r00_artifact_guard.py`.
  - **Motivos reais para manter `.github/workflows/ci.yml` em `R00 HOLD - ci` deny-only (não ativada ainda):** (1) `reactivecircus/android-emulator-runner@a421e438...` possui commit não assinado no GitHub; (2) `actions/setup-java@b6effb05...` (`v5`, `node24`) exige validação de runner `>=2.327.1` e auditoria do cache JDK; (3) auditoria de entrypoints/bundles das demais actions segue `PENDING` em `docs/security/r00_31d1_external_action_pins.json`.

## 2. Separação dos contratos de CI em 3 camadas e correção definitiva de locale

- **Correção de locale (`tests/android-strict-sha256-manifest.test.mjs`):** definido `env: {...process.env, LC_ALL: 'C', LANG: 'C'}` no `spawnSync` de `sha256sum`, preservando 100% das asserções `/OK/` e `/FAILED/` em qualquer idioma do host (`22/22 PASS` em locale nativo `pt_BR`).
- **Seletor criptográfico de CI por SHA-1 Git blob (`tests/helpers/r00_ci_workflow_selector.mjs` + `tests/r00-ci-firewall-separation.test.mjs`):**
  1. **Firewall ativo (`active` = `.github/workflows/ci.yml`, blob `4b5f7799...`):** validado estritamente como deny-only (`R00 HOLD - ci`, `contents: read`, `exit 1`, zero `uses:`, zero `upload-artifact`).
  2. **Contratos da CI candidata pinada (`candidate` = `r00-supply-chain/ci.candidate.yml.txt`, blob `b5c6cb08...`):** **11 arquivos / 12 testes** validam diretamente a candidata pinada + `r00-ci-firewall-separation.test.mjs` comprova controles endurecidos (`git ls-files --error-unmatch package-lock.json` incondicional e `actions/upload-artifact@ea165f8d...` SHA-40).
  3. **Contratos históricos pré-hardening (`historical` = `r00-ci-hardening/ci.original.yml.txt`, blob `a8bff6b0...`):** os **2 arquivos** com asserções específicas do layout histórico (`tests/guardiao_reviewed_ci_m148.test.mjs` e `tests/native-finance-process-death-journal-contract.test.mjs`) preservam **100%** de suas asserções originais contra o fixture histórico imutável.

## 3. Resultado real da suíte consolidada completa (`Node v24.22.3`, locale nativo `pt_BR`)

- **Comando:** `node --test tests/*.test.mjs` (**465 arquivos de teste**)
- **Resultado real:** **`2.861 / 2.861 PASS` (100,00%)**, **`0` fail**, **`0` skipped**, **`0` cancelled**, **`0` todo**, duração `37,7s`, exit `0`.
- **Demais suítes já homologadas e preservadas:** R00.34R **8/8** físico + **2/2** JAR (owner-reported) + **37/37** regressão offline PASS (`77780bdf`); `#86` **76/76** assets SHA-256 + **23/23** `apksigner.jar` oficial Google (`build-tools;35.0.0`) VERIFIES (`f6834d83`); `#119` **10/10** Python unittest PASS (`63d378f3`).

## 4. Conferência integral dos critérios originais da auditoria mestre (`R00_MASTER_OPEN_ITEMS_2026_12_02.md`)

| Critério original da auditoria mestre | Cobertura real verificada | Situação |
|---|---|---|
| Firewall `#85` e contenção de rotas de publicação | `android-apk.yml`, `ota-preview.yml`, `ci.yml`, `mobile-check.yml` e 5 labs contidos deny-only; `android-upgrade-github-preflight.yml` 100% SHA-40 (`ACTIVE_NON_LAB_UNPINNED=0`); 176/176 workflows com `permissions:` explícito read-only (`0` write, `0` secrets, `0/176` uploads APK/ZIP) | **CONCLUÍDO EM R00** |
| Issue `#86` (23 prereleases / 76 assets) | 76/76 SHA-256 + 23/23 ZIP/checksum + 23/23 `apksigner` oficial VERIFIES (v2 `Android Debug`) + 23/23 manifestos auditados + **23/23 avisos de depreciação aplicados (D1)** preservando 76/76 assets | **CONCLUÍDO EM R00** (assinatura permanente e encerramento final em R03) |
| **115/115 PRs** abertas por conteúdo e SHA | **101** ancestrais + **5** reconciliadas (`#85/#148/#146/#17/#23`) + **2** portadas e testadas (`#119`, `#93`) + **7** com disposição técnica formal (`#59/#63/#98/#103/#105/#116/#117`); `0` PRs fechadas artificialmente | **CONCLUÍDO EM R00** |
| **19/19 issues** abertas da auditoria | `#86` tratada em R00 (ver acima); **18/19** formalmente mapeadas aos gates futuros (`#1,#3,#4,#5,#9,#10,#15,#18,#120,#126` em R01/R03/R05; `#2,#83` em R03; `#7,#8,#11,#12,#13,#16` em R04–R16); `0` issues fechadas artificialmente | **CONCLUÍDO EM R00** |
| **405 branches remotas** (`403` da auditoria + `2` de auditoria/integração) | **373/405 (92,1%)** ancestrais diretas do `HEAD`; das **32** restantes: `main`, `audit/ordered-resumption-20261202`, `lab/r00-34n-artifact-qualification` (não mesclar), **14** correspondentes às 14 PRs divergentes já resolvidas, e **15** branches de lab auditadas blob a blob (**12/15** com `0` arquivos ausentes no `HEAD`; **3/15** apenas labs obsoletos `m180`/`role-button-probe`/`node-forge-141`) | **CONCLUÍDO EM R00** |
| Inventário multiplataforma paralelo (Android/Linux/Windows/macOS) | **88/88** `.mjs` em `packages/` classificados (**65** portáveis puros, **15** Node-only diretos, **8** transitivos); sem implementação desktop antecipada | **CONCLUÍDO EM R00** |
| Suíte consolidada de contratos | **2.861 / 2.861 PASS** (`node --test tests/*.test.mjs`, locale nativo, `0` falhas, `0` skipped) | **CONCLUÍDO EM R00** |
| Sincronização de `DEVELOPMENT_STATE.json` em `audit/ordered-resumption-20261202` | Proposta pronta em `docs/security/R00_CANONICAL_STATE_SYNC_PROPOSAL_2026_12_08.json` — **não aplicada por diretriz D2** | **AGUARDANDO APROVAÇÃO EXPLÍCITA DO PROPRIETÁRIO** |

## 5. Limitações remanescentes registradas explicitamente
1. **Perfil antigo de VM (R00.34R):** integração completa no perfil antigo de VM permanece não revalidada.
2. **Destinatários históricos `#86`:** destinatários dos 10 downloads de APK não são inferíveis por binários nem contadores.
3. **Ativação da CI em GitHub Actions (`D3`):** `.github/workflows/ci.yml` permanece deny-only (`R00 HOLD`) até resolução de `reactivecircus` sem assinatura, qualificação `setup-java` v5/runner e auditoria de entrypoints das actions pinadas (sem impedir testes locais `node --test` nem avanço para R01 quando autorizado).
4. **QA físico e multiplataforma:** nenhum teste automatizado de R00 substitui QA físico Android nem validação de runtime Linux/Windows/macOS (escopo de **R01–R16**).
