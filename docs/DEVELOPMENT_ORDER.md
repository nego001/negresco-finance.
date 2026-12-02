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

R00 continua aberto. Primeiro: revisar proteção de publicação automática e OTA da PR #85, em contexto isolado, e risco de releases da issue #86; depois reconciliar divergências #146/#148/#17/#23 e demais PRs, critérios de integração e evidências. A CI AI-06.22 terminou com 6/6 jobs obrigatórios aprovados, três skipped; não confundir com liberação de produção.
