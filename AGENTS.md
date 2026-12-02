# AGENTS.md — Governança obrigatória do Negresco Finance

## Ordem de trabalho vinculante
Ordem aprovada pelo proprietário em 02/12/2026. Esta instrução vale para todos os agentes de desenvolvimento, colaboradores e ferramentas de automação no repositório. Antes de qualquer trabalho, ler:
1. [Política de execução](docs/DEVELOPMENT_ORDER.md).
2. [Estado atual e fila canônica](docs/DEVELOPMENT_STATE.json).
3. [Auditoria mestre e critérios de aceite](docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md).

A fila única é R00 → R01 → R02 → R03 → R04 → R05 → R06 → R07 → R08 → R09 → R10 → R11 → R12 → R13 → R14 → R15 → R16.
Somente o gate ativo pode receber implementação. O pedido "continua", "vai" ou equivalente significa retomar o próximo item não concluído do gate ativo, não iniciar nova fase.

Não alterar ordem, remover requisitos, antecipar funcionalidades ou declarar gates concluídos sem critérios comprovados. Somente solicitação explícita do proprietário autoriza revisão da ordem, documentada e versionada. Ideias novas ficam em backlog. Dependência técnica indispensável deve ser registrada com escopo mínimo e retorno ao gate original; nunca abrir uma segunda trilha de produto.

Preservar a main e branches anteriores. Produção em HOLD: sem merge, distribuição de APK, OTA, assinatura de release, instalação, migração ou uso de dados reais sem autorização específica e gates aplicáveis. Não executar workflow de publicação para validar documentação.

Ao terminar cada sessão: registrar SHA, escopo, alterações, evidências, falhas, bloqueios e próxima ação; atualizar DEVELOPMENT_STATE.json somente com fatos verificados. Testes de laboratório não são homologação física nem prova de integração. Não inventar resultados.
