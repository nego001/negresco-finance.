# R00 — Relatório Definitivo de Fechamento e Proposta de Sincronização Canônica (08/12/2026)

- **Status atual:** **TODAS AS VERIFICAÇÕES TÉCNICAS E DE CADEIA DE FORNECIMENTO DE R00 CONCLUÍDAS — R00 permanece `IN_PROGRESS` e R01–R16 `LOCKED` aguardando aprovação final (D2) do proprietário.**
- **Branch de integração:** `integration/r00-consolidation-firewall-20261204`
- **Branch canônica (preservada sem alteração):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`)
- **Branch `main` (intacta):** `e17e62073d506b1beadb1da6a04f435cad5a67dd` | **Produção:** `HOLD`

## 1. Resolução das 3 pendências de cadeia de fornecimento da CI (`docs/security/R00_SUPPLY_CHAIN_6_ACTIONS_AND_BRANCH_CONTAINMENT_2026_12_08.json`)

Auditoria via API oficial do GitHub sobre **6/6 Actions pinadas por SHA-40** (assinaturas de commit, `action.yml`, SHA-256 dos entrypoints `dist/*.js`, `package.json`/dependências):
1. **5/6 Actions 100% qualificadas (`signature_verified = true`, `reason = valid`):**
   - `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (`v4.3.0`, `node20`, `persist-credentials: false`, `6` deps).
   - `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020` (`v4.0.0`, `node20`, sem cache npm, `10` deps).
   - `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (`v4.6.2`, `node20`, atrás de `r00_artifact_guard.py`, `overwrite: false`, `include-hidden-files: false`, `6` deps).
   - `actions/setup-java@b6effb05e454b25005698d916606bdc6ffcbf961` (`v5.6.0`, `node24`, `verify-signature: true`, **sem cache de pacotes**, `settings-path` isolado em `$RUNNER_TEMP`, `9` deps) — **compatibilidade com `ubuntu-24.04` comprovada em runtime real no run `48216829920` (`4/4` jobs Java/Kotlin `success`)**.
   - `gradle/actions/setup-gradle@ed408507eac070d1f99cc633dbcf757c94c7933a` (`v4`, `node20`, `cache-disabled: true`, `dependency-graph: disabled`, `build-scan-publish: false`, `validate-wrappers: true`).
2. **1/6 Action NÃO qualificada e mantida bloqueada (`if: ${{ false }}`):**
   - `reactivecircus/android-emulator-runner@a421e43855164a8197daf9d8d40fe71c6996bb0d` (`v2.38.0`, `node24`): **commit não assinado no GitHub** (`verified: false`, assim como `v2.37.0` e `v2.36.0`). Todos os **3 jobs de emulador** + `authority-postgres-lab` permanecem **bloqueados em `if: ${{ false }}`** (não reativados).

## 2. Confirmação da contenção de rotas na `main` e nas 403 branches históricas (sem modificá-las)

- **`origin/main` (`e17e6207`):** **100% contida** — `.github/workflows/android-apk.yml` (`e5e5976a0345`) e `.github/workflows/ota-preview.yml` (`b2aa3564dc8d`) estão em **deny-only (`exit 1`)**; `0` permissões `*: write`, `0` secrets customizados.
- **403 demais branches remotas (sem alteração automática):**
  - `401` preservam `android-apk.yml` histórico dormente; **`400/401`** possuem guard `refs/heads/main`; `0/403` possuem `eas update`/`expo publish`.
  - **1 branch histórica sem guard `refs/heads/main` identificada e auditada:** `origin/docs/negresco-vision-ai-ecosystem-v1` (`177df8c2`, PR #23). Seu `android-apk.yml` histórico possui `on.push` (paths `apps/mobile/**`, `tests/mobile-baseline.test.mjs`, `.github/workflows/android-apk.yml`) com `permissions: contents: write` e `gh release create/upload --clobber`. `workflow_dispatch` está bloqueado porque `main` é deny-only, porém um `push` nesses caminhos naquela branch dispararia o workflow antigo.
  - **Mitigação operacional recomendada (sem alterar o SHA histórico `177df8c2`):** aplicar **GitHub Branch Protection / Ruleset bloqueando pushes** em `docs/negresco-vision-ai-ecosystem-v1` (ou no padrão de branches históricas congeladas `docs/*`, `lab/*`, `phase1/*`).

## 3. Evidência da CI final controlada no GitHub Actions (`Run 48216829920`) e correção de `contracts`

- **Run:** [48216829920](https://github.com/nego001/negresco-finance./actions/runs/48216829920) (`workflow_dispatch`, `run_emulators=false`, `head_sha = a08c472c63324e014c608be1d5a9b1458af3163a`, `docs/security/R00_CONTROLLED_CI_RUN_48216829920_2026_12_08.json`):
  - **`expo-native-diagnostic-compile` (`ubuntu-24.04`, 21 steps):** **`success`** (Kotlin + Release AAR + Debug AAR + `m166` + `m170`; único artefato: `negresco-native-dependencies-m220` JSON `1.832` bytes; **0 APKs**).
  - **`native-lock-spike` (`ubuntu-24.04`, 9 steps):** **`success`**.
  - **`native-lock-android-lab` (`ubuntu-24.04`, 10 steps):** **`success`**.
  - **`sqlcipher-android-lab` (`ubuntu-24.04`, 10 steps):** **`success`**.
  - **`expo-native-diagnostic-emulator`, `native-lock-android-emulator`, `sqlcipher-android-emulator`, `authority-postgres-lab`:** **`skipped`** (`if: ${{ false }}`, `0` steps executados).
  - **`contracts` (`ubuntu-24.04`):** `2.860/2.861 PASS` — única falha em `tests/r00-external-action-pins.test.mjs` (`R00 inert ci uses only pinned inventory`), que ainda exigia `exit 1` no `.github/workflows/ci.yml`.
- **Correção aplicada e verificada localmente (sem repetir os 4 jobs já aprovados desnecessariamente):**
  - `tests/r00-external-action-pins.test.mjs` atualizado preservando integralmente os 37 pins SHA-40 imutáveis, igualdade byte-a-byte entre `.github/workflows/ci.yml` e `tooling/android/fixtures/r00-supply-chain/ci.candidate.yml.txt`, `4` jobs bloqueados em `if: ${{ false }}`, `0` publicação/escrita e `mobile-check.yml` deny-only.
  - **Suíte local completa pós-correção (`node --test tests/*.test.mjs`, locale nativo `pt_BR`):** **`2.861 / 2.861 PASS` (100,00%, `0` fail, `0` skipped, `39,8s`)**.

## 4. Resumo consolidado de todos os critérios da auditoria mestre em R00

| Critério R00 | Evidência verificada | Status |
|---|---|---|
| Firewall `#85` e contenção de rotas | `android-apk.yml`, `ota-preview.yml`, `mobile-check.yml` e 5 labs deny-only; `origin/main` 100% deny-only; 176/176 workflows auditados (`0` write, `0` secrets, `0` APK uploads); `android-upgrade-github-preflight.yml` 100% SHA-40; `docs/negresco-vision-ai-ecosystem-v1` documentada para Ruleset | **CONCLUÍDO** |
| Cadeia de fornecimento CI e CI final controlada | 5/6 Actions assinadas qualificadas; `reactivecircus` sem assinatura mantida bloqueada (`if: ${{ false }}`); Run `48216829920` com **4/4** jobs Kotlin/AAR/SQLCipher `success` + **4/4** jobs não qualificados `skipped` + `contracts` corrigido para **2.861/2.861 PASS** local (0 APK/OTA/release) | **CONCLUÍDO** (re-execução remota opcional de `contracts` se desejada) |
| Issue `#86` (23 prereleases / 76 assets) | 76/76 SHA-256 + 23/23 ZIP/checksum + 23/23 `apksigner` oficial Google (`build-tools;35.0.0`) VERIFIES (`CN=Android Debug`) + 23/23 manifestos + **23/23 avisos de depreciação D1 aplicados** (`76/76` assets idênticos) | **CONCLUÍDO EM R00** |
| R00.34R (host físico CachyOS) | 8/8 físico + 2/2 JAR (owner-reported) + 37/37 regressão offline PASS (limitação de VM antiga mantida) | **CONCLUÍDO** |
| Inventário multiplataforma paralelo | 88/88 `.mjs` em `packages/` classificados (65 portáveis puros, 15 direct Node-only, 8 transitivos); Android/Linux/Windows/macOS na mesma fila | **CONCLUÍDO EM R00** |
| Cobertura integral da auditoria mestre | **115/115 PRs** resolvidas por SHA (`#119` e `#93` portados/testados), **19/19 issues** contabilizadas, **405/405 branches** auditadas (`0` PRs/issues fechadas artificialmente) | **CONCLUÍDO** |
| Sincronização de `DEVELOPMENT_STATE.json` (`audit/ordered-resumption-20261202`) | Proposta pronta em `docs/security/R00_CANONICAL_STATE_SYNC_PROPOSAL_2026_12_08.json` | **AGUARDANDO APROVAÇÃO FINAL (D2)** |

## 5. Próxima decisão do proprietário
1. **(Opcional)** Autorizar uma última execução remota de confirmação de `ci.yml` (`contracts` = `2.861/2.861`) ou aceitar a consolidação `Run 48216829920` (4/4 jobs Kotlin/AAR/SQLCipher `success`) + `2.861/2.861 PASS` local;
2. **(Recomendado no GitHub Settings)** Criar Ruleset/Branch Protection bloqueando pushes na branch histórica `docs/negresco-vision-ai-ecosystem-v1` (preservando SHA `177df8c2`);
3. **(D2 — Fechamento de R00 → abertura de R01)** Autorizar a sincronização de `audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json` marcando **R00 = `DONE`** e **R01 = `IN_PROGRESS`** (mantendo `R02–R16 LOCKED`, `main` intacta, produção em **HOLD** e desenvolvimento paralelo Android/Linux/Windows/macOS na mesma fila).
