# R00 — Reconciliação de Evidências com a Auditoria Canônica (08/12/2026)

- **Branch de integração:** `integration/r00-consolidation-firewall-20261204` (base reconciliada: `77780bdfa70ef7a018bd88e3befcd175a922e170`)
- **Fonte canônica consultada (sem troca de branch):** `origin/audit/ordered-resumption-20261202` (`ae21e75c804e334afe53beb953375c1b3f832f7c`: `docs/DEVELOPMENT_ORDER.md`, `docs/DEVELOPMENT_STATE.json`, `docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md`)
- **Proteções preservadas:** `main` (`e17e62073d506b1beadb1da6a04f435cad5a67dd`) intacta; gate ativo **R00** (`IN_PROGRESS`); **R01–R16** `LOCKED`; produção em **HOLD**; sem merge, release, OTA, assinatura ou Gradle.

## 1. Delta entre o estado canônico (`R00.30A`) e a branch de integração (`R00.34R`)

Na branch canônica `audit/ordered-resumption-20261202`, `DEVELOPMENT_STATE.json` ainda registra o checkpoint `R00.30A` (`402bcdcd50e55d0ca232b0ccc815bb0a99953f23`), com `next_action = R00-MIGRATE-FIREWALL-CONTRACTS` e 4 contratos deny-only ainda não executados. Desde então, a branch de integração acumulou as seguintes evidências verificadas:

| Frente dentro de R00 | Estado na auditoria (`R00.30A`) | Estado atual na branch de integração (`77780bdf`) | Classificação |
|---|---|---|---|
| Firewall ativo `android-apk.yml` e `ota-preview.yml` (deny-only + fixtures históricos) | 10/10 estáticos; 4 contratos novos não executados | `tests/r00-publication-firewall-hold.test.mjs` executado localmente (`Node v24.22.3`): **4/4 PASS** | **Executado / PASS** |
| Triagem dos 176 workflows (2 deny-only + 174 demais) e contenção das 5 rotas de upload APK | 174 workflows pendentes de revisão | 176/176 triados (`R00_30I4_WORKFLOW_INVENTORY_CLOSURE.md`); 5 rotas de upload APK contidas (`71e3092a`); **18 arquivos / 141 testes** dependentes executados localmente: **141/141 PASS** | **Executado / PASS** (triagem textual; auditoria transitiva pendente) |
| Migração de contratos históricos que leem `android-apk.yml` diretamente | Pendente | **43** arquivos migrados para `tests/helpers/r00_historical_android_workflow.mjs`; **2 testes ainda falham** (ver Seção 2) | **Parcial — 2 contratos pendentes** |
| Qualificação física R00.34R (host CachyOS do proprietário, rootless) | Não iniciado | Sequência física **8/8** e transferência integrada JAR **2/2** (`df515bd7`, reportados pelo proprietário); regressão offline não privilegiada **37/37 PASS** em `68f36522` (`77780bdf`) | **Qualificado no escopo local** (perfil antigo de VM não revalidado) |
| Inventário multiplataforma paralelo (Android/Linux/Windows/macOS) dentro de R00 | Não iniciado | **88/88** módulos `.mjs` em `packages/` classificados com fechamento transitivo (**65** candidatos portáveis, **15** Node-only diretos, **8** Node-only transitivos). Sem framework desktop decidido nem código desktop | **Classificação estrutural concluída** (sem QA de runtime) |
| Revisão histórica `#86` (23 prereleases / 76 assets / verificação independente de binários) | Pendente | Pendente (evidências preservadas; nenhuma release alterada ou apagada) | **Pendente em R00** |
| Reconciliação de PRs divergentes (`#146`, `#148`, `#17`, `#23` e demais PRs por conteúdo) | Pendente | Pendente | **Pendente em R00** |
| Mapa final de integração por SHA e sincronização de `DEVELOPMENT_STATE.json` na branch de auditoria | Pendente | Pendente (não alterar branch de auditoria sem revisão explícita) | **Pendente para fechar R00** |

## 2. Evidência objetiva dos contratos de firewall (executados em `Node v24.22.3`)

Execução local offline (sem `sudo`, sem repetir os 37 testes aprovados da R00.34R):

1. **Lote direto de contratos do firewall e M149/M159/M161 (8 arquivos, 28 testes):** **26 PASS / 2 FAIL**.
   - Passaram: `tests/r00-publication-firewall-hold.test.mjs` (4/4), `tests/r00-m159-inert-rehearsal.test.mjs` (3/3), `tests/r00-historical-differential-pilot.test.mjs` (2/2), `tests/android-release-bundle-consistency.test.mjs`, `tests/guardiao_distribution_activation_m161.test.mjs`, `tests/guardiao_distribution_route_m159.test.mjs`, e os testes de scanner sintético de `tests/guardiao-release-no-lab-markers.test.mjs`.
   - **Exatamente 2 contratos históricos ainda pendentes de migração** (falham por lerem `.github/workflows/android-apk.yml` ativo deny-only em vez do fixture histórico via `tests/helpers/r00_historical_android_workflow.mjs`):
     - `tests/guardiao-release-no-lab-markers.test.mjs:59` — `build verifies actual assembled Release APK before artifact publication` (espera `/name: Audit Release APK for Guardiao debug-only UI labels/` no YAML ativo).
     - `tests/guardiao_tracked_integration_m149.test.mjs:6` — `M149 retains scanner push filters and blocks APK build only in isolated integration branch; manual main publication predicate remains unchanged` (espera `/push:\n    paths:/` no YAML ativo).
2. **Lote dos 5 workflows de laboratório de upload APK contidos (18 arquivos, 141 testes):** **141 PASS / 0 FAIL**.

## 3. Limitações e pendências preservadas (não removidas)

- **Perfil antigo de VM:** integração completa no perfil antigo de VM permanece **não revalidada**.
- **Não certificação:** nenhuma suíte executada aqui constitui QA físico de aplicativo Android/desktop, aprovação de build Gradle, liberação de OTA ou autorização de produção.
- **Sincronização canônica:** `audit/ordered-resumption-20261202:docs/DEVELOPMENT_STATE.json` continua como fonte canônica única e só deve ser atualizado em commit revisado naquela branch quando autorizado.

## 4. Próximo passo único em R00

Migrar os **2 contratos de firewall pendentes** (`tests/guardiao-release-no-lab-markers.test.mjs` e `tests/guardiao_tracked_integration_m149.test.mjs`) para o seletor histórico imutável (`tests/helpers/r00_historical_android_workflow.mjs`) sem enfraquecer nenhuma asserção de segurança (mantendo o workflow ativo deny-only intacto) e validar localmente com `node --test`. Após zerar esses 2 contratos, avançar na reconciliação das PRs divergentes (`#146/#148/#17/#23`) e revisão `#86` dentro de **R00**.
