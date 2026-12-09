# Proposta de Depreciação — 23 Releases Históricas (Issue #86)

- **Status:** **AUTORIZADO PELO PROPRIETÁRIO (D1 em 08/12/2026) — APLICADO EXCLUSIVAMENTE NAS NOTAS DAS 23 PRERELEASES, PRESERVANDO TODOS OS 76 ASSETS, TAGS E EVIDÊNCIAS.**
- **Data:** 08/12/2026 | **Gate:** R00 | **Referência técnica:** `docs/security/R00_ISSUE86_OFFLINE_BINARY_AUDIT_2026_12_08.json`
- **Princípio de governança:** preservar integralmente todas as 23 tags, 76 assets, checksums, relatórios e evidências históricas; **não apagar nem substituir binários**, apenas adicionar aviso claro e padronizado no topo do corpo de cada prerelease.

## 1. Justificativa factual (evidência offline verificada em 23/23 APKs)
1. **Assinatura exclusivamente de desenvolvimento:** **23/23** APKs são assinados exclusivamente com o certificado `Android Debug` (`CN=Android Debug`, SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, esquema v2). **0/23** usam chave permanente de produção. Não permitem upgrade in-place para uma release futura assinada com chave de produção.
2. **OTA compilado habilitado sem assinatura de código:** **23/23** têm `expo.modules.updates.ENABLED = true` e **0/23** possuem `CODE_SIGNING_CERTIFICATE` (`22/23` apontam para o canal `"preview"` em `u.expo.dev`).
3. **Política de backup e permissões antigas:** **16/23** têm `android:allowBackup = true`; **23/23** incluem permissões amplas antigas (`SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`).
4. **Quebra de proveniência de tag em 2 prereleases P0:** `v0.1.0-p0` (`caf5771d...5c`) e `v0.2.0-p0` (`2b5cc6fa...f2`) tiveram assets substituídos em 18/10/2026 (divergentes do run original da tag).

## 2. Escopo das 23 prereleases históricas (todas mantidas como `prerelease: true`, sem exclusão de assets)

- **2 prereleases P0 (com aviso adicional de quebra de proveniência):** `v0.1.0-p0`, `v0.2.0-p0`
- **21 candidatos V3.1:** `v3.1-candidate-06ae036`, `v3.1-candidate-11866ce`, `v3.1-candidate-1370ab6`, `v3.1-candidate-38e1589`, `v3.1-candidate-3a4456e`, `v3.1-candidate-4595103`, `v3.1-candidate-49d7632`, `v3.1-candidate-b7d1d56`, `v3.1-candidate-b8961e8`, `v3.1-candidate-c2e3f88`, `v3.1-candidate-eac7f57`, `v3.1-candidate-f935198`, `v3.1-candidate-fe59d31`, `v3.1-candidate-0469e8f`, `v3.1-candidate-091eb44`, `v3.1-candidate-2743b36`, `v3.1-candidate-763591f`, `v3.1-candidate-96e60fe`, `v3.1-candidate-a229880`, `v3.1-candidate-c8c6153`, `v3.1-candidate-ead111a`

## 3. Texto padrão proposto para o topo das notas de release (preservando o texto histórico original abaixo)

> **[DESCONTINUADA / EXPERIMENTAL — NÃO USAR EM PRODUÇÃO]**
>
> Esta prerelease histórica é preservada exclusivamente como evidência de auditoria (Issue #86 / Gate R00).
> - **Inadequada para produção e dados reais:** APK assinado apenas com certificado `Android Debug` (`fac61745dc09...`), com OTA compilado em modo preview sem assinatura de código (`CODE_SIGNING_CERTIFICATE` ausente) e controles de produção pendentes.
> - **Preservação de dados antes de desinstalar:** antes de desinstalar qualquer build experimental deste histórico, **preserve e exporte/registre separadamente quaisquer dados locais que deseje manter**, pois a desinstalação remove o armazenamento interno do aplicativo no dispositivo.
> - **Sem atualização direta:** dispositivos que eventualmente instalaram esta build experimental deverão desinstalá-la (somente após preservar os dados locais) antes de usar uma futura versão homologada assinada com chave permanente de produção (Gate R03+).
> - **Evidência preservada:** nenhum arquivo, tag ou hash histórico foi removido ou substituído.

### Adendo exclusivo para `v0.1.0-p0` e `v0.2.0-p0`
> - **Nota de proveniência:** os binários atualmente anexados a esta tag substituíram o build inicial em 18/10/2026 (`versionName 0.2.0`, `versionCode 2`), fato documentado em `docs/security/R00_ISSUE86_OFFLINE_BINARY_AUDIT_2026_12_08.json`.

## 4. Execução condicionada à aprovação explícita do proprietário
- Somente após aprovação explícita do proprietário ("aplico a depreciação da #86"), atualizar o corpo das 23 prereleases via API GitHub preservando o texto original, `prerelease: true` e todos os 76 assets.
- Recomendação adicional de acompanhamento: caso qualquer aparelho físico de teste do proprietário ainda tenha alguma dessas 23 builds instalada, desinstalar após concluir testes históricos.
