# R00 — Auditoria Profunda de CI (176 Workflows, 19 Uploads, 6 Actions sem SHA-40, 167 Triggers `push`)

- **Data:** 08/12/2026 | **Branch:** `integration/r00-consolidation-firewall-20261204` | **Base:** `63d378f39002563a877dbbcf63c20ba5df40b456`
- **Método:** análise estrutural de permissões efetivas, blocos `uses: actions/upload-artifact` + destinos escritos pelos scripts, triggers `on.push` (branches/paths), actions sem pin SHA-40 e dependências indiretas em tempo de execução (sem depender apenas de busca por palavras-chave).

## 1. Permissões efetivas (176/176 workflows)
- **176/176** workflows declaram bloco `permissions:` explícito no nível superior (`0` omissões que herdariam permissão de escrita padrão do repositório).
- **0/176** possuem permissão `*: write` (`contents`, `packages`, `id-token`, `deployments`, `actions`, `issues`, `pull-requests`, `security-events`).
- **0/176** referenciam secrets customizados além de `GITHUB_TOKEN`.
- **0/185** scripts locais referenciados contêm comandos de publicação/release/OTA/assinatura (`gh release`, `eas update`, `npm publish`, `assembleRelease`, `bundleRelease`, `apksigner sign`, `jarsigner`).

## 2. Auditoria dos 19 workflows com `upload-artifact` + menção a `apk` (e 26 `upload-artifact` no total)
- **0/176** workflows fazem upload de `.apk`, `.zip` ou `outputs/apk/`.
- Verificação dos caminhos reais de artefato nos **19** workflows:
  - `android-upgrade-github-preflight.yml`: apenas `upgrade-preflight-report.md`, `previous-verified-signature.txt`, `candidate-verified-signature.txt` (14 dias); usa `gh release download` (somente-leitura).
  - `forge-141-provenance-lab.yml`: apenas `source-package.json`, `candidate-lock.json`, `audit.json`, `FORGE_141_PROVENANCE.json` (3 dias).
  - `guardiao-locked-dependencies-m119.yml`: apenas `apps/mobile/package-lock.json` (7 dias).
  - 7 labs `m124/m126/m127/m128/m133/m134/m135` (`${{ runner.temp }}/m*-eligible/`): inspecionadas as linhas de escrita — copiam exclusivamente `package.json`, `package-lock.json`, `summary.json` (e `metro-assets.sha256` em `m127`/`m128`), retenção de 7 dias.
  - 9 labs de emulador PDF/Guardião: sobem exclusivamente `*-receipt.json`, `*-report.json` ou diretórios `*-receipts/` (JSON de emulador), retenção de 2 dias.

## 3. Seis referências de Actions sem SHA imutável (40 hex) e dependências indiretas
Mesmo com `contents: read`, tags mutáveis `@v4` e downloads de pacotes em tempo de execução representam risco real de supply chain se executados:

| Action sem SHA-40 | Workflows afetados | Risco real |
|---|---:|---|
| `actions/setup-node@v4` | 124 | Tag mutável em runtime Node |
| `actions/upload-artifact@v4` | 20 | Tag mutável em upload de artefatos |
| `actions/checkout@v4` | 14 | Tag mutável em checkout de código |
| `actions/download-artifact@v4` | 7 | Tag mutável em download de artefatos |
| `actions/setup-java@v4` | 4 | Tag mutável em setup JVM |
| `gradle/actions/setup-gradle@v4` | 1 | Tag mutável em setup Gradle |

- **Dependências indiretas detectadas nos 176 workflows:** `npm ci/install` (**96** wfs), `gradlew`/`gradle` (**87**), `apt-get install` (**62**), `curl`/`wget` (**6**), `gh` (**1**, somente `gh release download`), `pip install` (**0**).

## 4. Auditoria dos 167 triggers `push` (e 9 workflows não-push)
- **0/167** são `push` irrestritos (`unscoped = 0`).
- **165/167** possuem filtro explícito de branch histórica (`156` `branch_only` + `9` `branches+paths`, presos a `lab/*` ou `ai/*`) — **não disparam** em `main` nem em `integration/*`.
- **2/167** são `path_only` sem filtro de branch (somente-leitura):
  1. `.github/workflows/android-upgrade-github-preflight.yml` (dispara apenas se o próprio arquivo for alterado).
  2. `.github/workflows/windows-readonly-tools-check.yml` (dispara se `tooling/windows/**` ou o próprio arquivo forem alterados).
- **9/176** workflows não-push são todos `workflow_dispatch:` manuais (`android-apk.yml` deny-only, `ota-preview.yml` deny-only, `ci.yml`, `mobile-check.yml` e as 5 rotas de lab contidas).

## 5. Limitações e pendência remanescente de CI antes de encerrar R00 / R03
- **Não foi feita alteração nos 176 YAMLs nesta etapa** (preservando os 141/141 contratos de labs históricos).
- **Pendência residual objetiva:** fixar pin SHA-40 nas actions usadas pelos workflows ativos/não-lab (`ci.yml`, `mobile-check.yml`, `windows-readonly-tools-check.yml`) ou formalizar política de congelamento/remoção dos labs históricos na qualificação de CI/supply chain (**R00/R03**), nunca reabilitando execução automática sem revisão.
