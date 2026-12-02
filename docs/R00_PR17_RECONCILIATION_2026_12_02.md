# R00 — Reconciliação da PR #17 (02/12/2026)

R00 ativa; produção HOLD. PR #17 documental, Draft, aberta e não mesclada. HEAD 6361a3f95eae06b5a9e4388679f2df721f18d9d0; base histórica c11ecb5589bdcece67ab0b673498baa5c6c6d4c5; base técnica a9501d6431182e19513a24df141ff41cccababc5, 1924 à frente / 13 atrás. Árvores recursivas completas. Issue #16: [BACKLOG FUTURO] IAs sociais, personalidades, Sala das IAs e processo vivo do Negresco (open). Nenhuma implementação nova de agentes autorizada.

## Cinco caminhos
| Caminho | Blob PR | Blob base técnica | Disposição |
|---|---|---|---|
| docs/AI_MULTIAGENT_FUTURE_VISION.md | 227d3b585c5922b327b620dc45487c88ff43bddc | bb273c2a2bd1c443ae732ede55953463f9903bb0 | Preservar versão atual; não sobrescrever roadmap |
| docs/ROADMAP.md | 8311cf7a1a4f6221970265ec4bf178b6b392ff13 | 2078f625d061ccb073f096a00bf0e0e9afd95ca5 | Preservar versão atual; não sobrescrever roadmap |
| docs/ai-social/ARQUITETURA-IAS-SOCIAIS-NEGRESCO-V1.md | 7e1d1134563766518bdd99562061f6b759f66d75 | ausente | Arquivar original byte a byte na branch de auditoria |
| docs/ai-social/CATALOGO-17-IAS-IDENTIDADE-VISUAL-NOTIFICACOES-V1.md | 8d045a02a2a670f963062ec1645191f63a03007b | ausente | Arquivar original byte a byte na branch de auditoria |
| docs/ai-social/PLANO-IAS-SOCIAIS-NEGRESCO-V1.md | e47007189e8ed61aff6cdcca80a5fbbfafcb2168 | ausente | Arquivar original byte a byte na branch de auditoria |

Documentos históricos contêm marcadores SEC-05K e S0–S8 da época. Eles não são a fila operacional vigente. AGENTS.md, DEVELOPMENT_ORDER.md e DEVELOPMENT_STATE.json prevalecem. Não usar o status antigo para negar contratos posteriores nem para antecipar uma fase.

## Reconciliação dos requisitos S0–S8
| Gate histórico | Evidência na base congelada | Disposição / gate atual |
|---|---|---|
| S0 — visão, catálogo, fronteira entre projetos | Visão multiagente atual + três originais recuperados | R00: documentação preservada; escopo financeiro exclusivo |
| S1 — registro, persona, criticidade, aparência | agent-catalog-v1.mjs, agent-personality-v1.mjs, agent-identity-v1.mjs; contratos locais, não autorização nem provedor de voz | R07: validar catálogo, identidade, criticidade e traços; R12/R16: apresentação integrada |
| S2 — Policy Gate, bus e auditoria | agent-context, agent-communication e agent-delivery v1: sinalização/ACK lógico local, atores declarados, não autenticados; gateway e contratos financeiros existentes não provam integração | R04/R07/R08: autorização determinística, origem autenticada, consentimento, isolamento e persistência, sem reusar estado de outros projetos |
| S3 — chat individual/coletivo | especificação AI-10 e contratos de comunicação/conselho | R12: chat, atribuição verificável, REAL/DEMO, threads, objeções, acessibilidade; não declarar sala funcional |
| S4 — observador e preview vivo | contratos de orquestração/runtime e planejamento, não prova de stream real | R08/R10/R12: eventos causais, replay fiel, estados medidos, controle real quando suportado |
| S5 — grafo social e humor | DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md: P.2, P.3, P.4; grafo ficcional, reciprocidade e firewall narrativo especificados | R07/R12: implementar e testar continuidade, reset, isolamento, crítica e invariância financeira; não tratar documento como entrega |
| S6 — voz/legenda | agent-identity-v1 valida estilo/voz/avatar por referência; não é TTS | R10/R12: provedor, consentimento, legenda, fallback, acessibilidade e sincronização real |
| S7 — notificação com nome/avatar | AI-10.N/INT-14.N na visão atual; nome e avatar do emissor, fallback e privacidade explicitados | R12/R14/R15: origem real, dedupe, quiet hours, lockscreen privado, deep link autenticado, push somente com infraestrutura autorizada |
| S8 — homologação | critérios históricos + especificações atuais; nenhuma homologação física do produto social comprovada | R14/R16: testes adversariais, performance, TalkBack, dispositivos, rollout autorizado |

## Divergência de catálogo — não resolver silenciosamente
Catálogo histórico propõe Leonardo (Previsões Financeiras, agent.forecasting.analyst); base atual agent-catalog-v1 contém Otávio (auditor, AUDIT) e não contém Leonardo. Dezesseis nomes de exibição coincidem. IDs propostos no documento não equivalem aos IDs efetivos curtos. Operations é serviço interno não visível. A visão atual preserva aliases de apresentação (Negresco/Nilo, Negão/Dante, Flávio/Raul, Michelle/Cecília). O código tem 17 perfis visíveis e declara productionIntegrated:false e authorizationGranted:false. Manter identidade, capacidades e autorização atuais intactas. Registrar decisão de produto em R07 sobre como preservar previsão financeira e auditoria na equipe de 17, sem assumir troca de agente, migração de IDs ou 18º personagem. R06 mantém requisito de cenários/projeções; não perder atribuições de Leonardo. Preferências de nome/avatar não concedem permissões.

## CI histórica e limitações
- Runs 39646405390 e 39646399417 no HEAD da PR: failure. Ambos falharam no job contracts, etapa Run npm test. Primeiro: 6 success/1 failure; segundo: 4 success/1 failure/2 skipped. Causa do teste não determinada nesta revisão; não inferir que documentação causou falha, nem importar CI como aprovada.
- Base técnica possui evidência independente 46802644122 (6 obrigatórios success, 3 skipped). Não executamos novos testes, não homologamos voz, rede, chat, persistência ou notificações reais. Revisão de contratos e arquivos, não auditoria integral de implementação.
- Issue #16 e PR #17 permanecem abertas. Arquivos históricos preservados sem alterar seus bytes; os dois roadmaps atuais não substituídos. Requisitos remanescentes vinculados à ordem R00–R16, não criar trilha paralela S0–S8.
- Próxima reconciliação R00: PR #23; R01–R16 bloqueadas. Nenhuma alteração de main ou base experimental.
