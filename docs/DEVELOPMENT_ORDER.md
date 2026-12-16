# Política permanente de execução — Negresco Finance

Aprovada pelo proprietário em 02/12/2026: auditar todas as pontas soltas e seguir a ordem, sem desviar. A fila de retomada é a referência operacional única. Os roadmaps originais continuam fontes dos requisitos de produto; seus marcadores de progresso históricos não prevalecem sobre evidência atual. Consultar a [auditoria mestre](R00_MASTER_OPEN_ITEMS_2026_12_02.md) para critérios, PRs e issues.

## Fila obrigatória

| Ordem | Etapa |
|---|---|
| R00 | Auditoria e consolidação |
| R01 | Armazenamento e segurança nativa |
| R02 | Integridade e recuperação |
| R03 | Assinatura e homologação física |
| R04 | Negresco Identity & Account |
| R05 | Ecossistema financeiro |
| R06 | Inteligência financeira |
| R07 | Fundamentos dos agentes |
| R08 | NCIF Ultimate |
| R09 | Guardião das IAs |
| R10 | Inteligência artificial real |
| R11 | Documentos e pesquisas |
| R12 | Experiência avançada das IAs |
| R13 | Negresco Academy Ultimate |
| R14 | Homologação inteligente |
| R15 | Integrações externas |
| R16 | Experiência Ultimate e lançamento |

## Protocolo antes e depois de trabalhar

1. Ler AGENTS.md, DEVELOPMENT_STATE.json e a auditoria mestre; confirmar branch, SHA, gate ativo e próximo item; não presumir estado a partir do chat.
2. Conferir implementação existente, PRs, testes e dependências antes de criar código. Reutilizar o que já foi aprovado; não repetir fases por marcador de roadmap desatualizado.
3. Trabalhar exclusivamente no próximo item pendente do gate ativo, em branch isolada apropriada. Não alterar produção.
4. Registrar novas ideias em backlog vinculado ao gate futuro, sem iniciar implementação. Não transformar pedido genérico de continuação em autorização de expansão.
5. Se existir dependência futura indispensável, registrar gate fornecedor, motivo, escopo mínimo, teste e retorno ao gate ativo. Não promover o gate futuro nem abrir nova frente. Se não puder resolver, manter bloqueado.
6. Executar critérios e registrar evidência por SHA, plataforma, ambiente e escopo. Distinguir planejado, implementado isoladamente, CI aprovada, integrado, QA físico aprovado, bloqueado e concluído. Skip, falha, timeout, indisponibilidade e ausência de evidência nunca são sucesso.
7. Só fechar um gate quando todos os critérios aplicáveis da auditoria mestre estiverem satisfeitos, sem regressões inexplicadas, com evidências reais e bloqueios resolvidos. Quando depender de aparelho, credencial, provedor ou aprovação do proprietário, marcar bloqueio, não pular. CI verde não basta para produção.
8. Antes de mudar o gate ativo, registrar relatório de fechamento, critérios, links de CI/QA, SHA e decisão; só então promover exatamente o sucessor na fila. Atualizar o estado e o checkpoint de continuidade. Revisão da ordem somente por solicitação explícita do proprietário, com justificativa e histórico versionado.

## Estado e contenção

A referência de estado é DEVELOPMENT_STATE.json na branch de auditoria aprovada. Se trabalhar em outra branch, consultar a versão mais recente dessa referência; não criar filas paralelas. Qualquer divergência de estado deve ser reconciliada antes de implementação. Nenhuma alteração nesta política autoriza merge, publicação, OTA, instalação, uso de credenciais ou dados reais. Não apagar PRs, branches, releases ou evidências para maquiar conclusão.

Esta política é um controle documental e operacional; não substitui futura validação automatizada de gates, revisão humana ou controles de proteção do GitHub. Não adicionar workflow novo nesta etapa sem revisar R00 e riscos de publicação.

## Retomada registrada

- **R00 (`DONE`):** encerrada em `audit/ordered-resumption-20261202` (`904770a0`, Rulesets `29075725`/`29075727`/`29075728`, Run `48218580196` `5/5 SUCCESS`, D1 `#86` 23/23 depreciadas + `apksigner` 23/23 VERIFIES).
- **R01 (`TECH_COMPLETE_EXTERNAL_QA_BLOCKED`):** escopo técnico executável no CachyOS/CI encerrado por decisão explícita do proprietário em 12/12/2026 (`b049330e4d355918c0c980ad26a846e24da41a7f`, Run `48929059232` `5/5 SUCCESS`, `2.874/2.874` testes locais, SQLCipher `4.18.0` + Secret Service nativos). Mantidos abertos e obrigatórios pré-release os 3 bloqueios externos de hardware/OS: QA física Android real (`#120`/`#126`), host Windows real (DPAPI/CredMan) e host macOS real (Keychain).
- **R02 (`TECH_COMPLETE_EXTERNAL_BOUNDARY_PENDING` — `P0-3 SEC-05K`):** escopo técnico executável concluído em 12/12/2026 (`c56a8ea6`, `docs/R02_GATE_CLOSURE_AND_EVIDENCE_2026_12_12.md`, `2.887/2.887` testes locais PASS; CI Run `48989221348` `4/5 SUCCESS` + `native-lock-spike` `FAILURE` por `HTTP 429` externo do Maven Central — NÃO declarado `5/5`, revalidação obrigatória preservada). Fronteira de serviço externo independente mantida bloqueada fail-closed até provisionamento.
- **R03 (`IN_PROGRESS` — `P0-4/5/6`):** transição formal autorizada pelo proprietário em 16/12/2026 e reconciliada na branch canônica `audit/ordered-resumption-20261202`. `R03.1` (`b9866b52`) entregou o gate inicial + SBOM CycloneDX 1.6 (`2.890/2.890 PASS`). `R03.2` (`docs/R03_2_RELEASE_HARDENING_AND_AUDIT_83_2026_12_16.md`) endureceu `release-signing-and-qa-gate-v1.mjs` (separação estrutural vs. autêntica, bloqueio de booleanos/hashes fictícios/fixtures sintéticas, vínculo de candidata, validação individual dos 5 jobs CI, evidências estruturadas `QA-01..40`, separação prontidão técnica vs. aprovação do proprietário vs. `HOLD`, endurecimento temporal/algoritmos/segredos recursivos), criou a ponte `r03-evidence-verifiers-v1.mjs`, qualificou `configure-release-signing.cjs`/`verify_ota_release_signing.cjs`/`verify_release_apk_surface.py` com material sintético, executou a auditoria real `#83` (`1 critical` `cross-spawn`, `1 high` `tar` — `#83` mantida ABERTA/BLOQUEADA), preparou o pacote operacional `docs/R03_PHYSICAL_ANDROID_QA_PACKET_QA01_QA40_2026_12_16.md` (`#120`/`#126`) e aprovou **`2.891/2.891`** testes locais. `R04–R16` permanecem `LOCKED`, `main` protegida e produção em `HOLD`.
