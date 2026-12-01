# Negresco Finance Ultimate — inteligência de decisão e autonomia financeira

**Escopo de produto aprovado pelo usuário. Backlog, não implementação nem autorização de release.** Preserva a ordem de entrega e todos os gates de [segurança e prontidão](APP_RELEASE_READINESS_GATES.md). A M185 é a consolidação por categoria no laboratório SQLCipher; este documento não muda seu escopo técnico. O objetivo principal é ajudar pessoas de qualquer renda a aprender a administrar dinheiro, comparar decisões antes de gastar, realizar metas e evitar dívidas incompatíveis com a renda futura. Não usar dados pessoais reais como fixtures.

## Princípios e critérios transversais

- Núcleo determinístico, verificável, offline-first, centavos inteiros e regras versionadas; IA explica evidências, não inventa valores, não altera cálculos nem autoriza movimentação. Aplicar arredondamento e reconciliação explícitos. Separar saldo, saldo livre, reserva comprometida, patrimônio, limite bancário e capacidade financeira. Sem dupla contagem de compras no cartão e pagamento da fatura.
- Cada previsão informa data de referência, origem, período, premissas, qualidade e lacunas dos dados. Distinguir confirmado, estimado, desconhecido e simulado; ausência de informação não equivale a zero. Não presumir renda posterior ao fim do contrato, rescisão, promoção, limite futuro ou juros zero. Sem prometer resultados.
- Respeitar prioridades, necessidades, urgência, utilidade de estudo/trabalho, preferências e autonomia do usuário; recomendar alternativas, não impor decisões nem julgar renda. Dados de emprego e comportamento voluntários, editáveis e revogáveis. Não criar pontuação opaca de crédito nem inferir caráter ou empregabilidade.
- Recomendação traz dados, valores, datas, motivos, alternativas e efeitos sobre objetivos; explicitar conflitos e incerteza, pedir dados essenciais em vez de inventar. Não recomendar automaticamente o menor preço, o menor valor da parcela ou o maior prazo. Evitar dívida rotativa e preservar essenciais. Nunca movimentar dinheiro, contratar empréstimos ou comprar sem autorização explícita.
- Privacidade por padrão: consentimento específico, minimização, armazenamento cifrado, expurgo/controle de memória, processamento local sempre que possível; sem envio de segredos a modelos, logs ou telemetria. IA paga não é requisito do núcleo. Integrações externas podem ter custos e dependem de revisão técnica/legal, consentimento e provedor autorizado.
- Aceite por comportamento, testes de regressão e cenários reais anonimizados/sintéticos, não quantidade de motores. Medir qualidade de previsão, explicabilidade, consistência, redução de risco e compreensão em QA consentida, sem prometer melhora financeira. Sem dados reais até fechar gates de produção.

## Fase 1 — Base confiável (corrente)

Preservar Guardião, SQLCipher, Android Keystore, biometria, lifecycle, backups cifrados, integridade, recuperação, proteção contra adulteração, auditoria, controle de privacidade, assinatura e QA físico. M184: 1980/1980 contratos, 6/6 CI obrigatória, 26/26 JNI no emulador, sem prova de integração ao app. M185: consolidação por categoria preparada; homologação pendente. Próximos trabalhos previstos: concorrência, recuperação e integridade, autorização criptográfica ponta a ponta. Não relaxar P0-1–P0-6; nenhum merge, APK de distribuição, instalação, migração ou uso de dados reais autorizado por este roadmap.

### Trilha transversal AUTH — Negresco Identity & Account

[Especificação de cadastro, login, sessão e recuperação](IDENTITY_ACCOUNT_ULTIMATE_SPEC.md): AUTH-01 a AUTH-10 cobrem identidade local/conectada, cadastro e verificação, credenciais e fatores, sessão e dispositivos, cofre e biometria, recuperação, perfil, isolamento de titulares, consentimentos, backend opcional e QA. Preservar P0-1–P0-6; autenticação de conta não substitui recuperação criptográfica do cofre. Contratos sintéticos podem evoluir em isolamento; nenhuma conta real antes dos gates, e nenhuma integração remota sem provedor revisado e Fase 4. A próxima implementação permanece AI-01; identidade visual definitiva na Fase 5.V.

**Identity Security Fabric — AUTH avançado:** a especificação inclui AUTH-01.A, AUTH-02.A, AUTH-03.A/R, AUTH-04.A/T, AUTH-05.A, AUTH-06.A, AUTH-07.A, AUTH-08.A, AUTH-09.A e AUTH-10.A. Cadastro transacional, passkeys e fatores revisados, acesso adaptativo determinístico, sessões e dispositivos revogáveis, autorização vinculada ao conteúdo de cada operação, cofre e ciclo de chaves, recuperação independente, isolamento por titular, resiliência de backend e auditoria adversarial. Não usar IA como autoridade de autenticação. A complexidade interna deve reduzir risco e manter a experiência simples. Tecnologias e provedores dependem de revisão e evidência, não de promessa de segurança. Preservar AI-01 como próxima implementação.

## Fase 2 — Ecossistema financeiro manual/offline

| ID | Entrega | Aceite mínimo |
| --- | --- | --- |
| FIN-01 | Dashboard, contas, receitas, despesas, categorias, saldo real/livre, patrimônio | Reconciliação em centavos; reservas não duplicam saldo; transferências internas não são renda/despesa |
| FIN-02 | Contas a pagar/receber, vencimentos, recorrências, assinaturas, fechamento mensal | Calendário com datas efetivas; pagamentos parciais, estornos, atrasos, estados e correções auditáveis |
| FIN-03 | Cartões múltiplos, limites, datas de fechamento e vencimento, faturas abertas/fechadas/futuras, parcelas, juros, atrasos, antecipação | Reconciliação entre fatura, parcelas e caixa; cada compromisso vence uma vez; custo total e saldo devedor corretos |
| FIN-04 | Metas simultâneas, reservas por objetivo, prioridade, prazo, compras e replanejamento | Reservas separadas sem dupla alocação; conflito de metas explícito; estimativa de conclusão com premissas |
| FIN-05 | Histórico, filtros, gráficos, consolidação, relatórios PDF/Excel | Resultados consistentes com extrato e saldo; exportação consentida e segura |
| FIN-06 | Perfil financeiro voluntário, renda líquida, recorrente/variável, extraordinária, data final de contrato, gastos essenciais, preferências | Edição e exclusão; renda futura incerta não conta como garantida; datas e valores faltantes explícitos |

### FIN-02.S — Negresco Subscriptions (escopo dedicado)

Cadastro de assinaturas com ciclos mensal, trimestral, semestral e anual; primeira cobrança explícita após teste gratuito; reajustes com vigência, pausa e cancelamento por data efetiva; alertas configuráveis antes da renovação; projeção de 12 meses, simulação de cancelamento e revisão de assinaturas possivelmente esquecidas. Vincular conta ou cartão conforme o cadastro financeiro disponível. Uma ocorrência tem identidade estável, não gera pagamento automático; reconciliar cobrança, compromisso, fatura e pagamento sem duplicar despesa. Alertas, persistência cifrada e integração com cartões exigem etapas próprias. Nenhum dado real ou APK de instalação autorizado.

## Fase 3 — Negresco Financial Intelligence

Implementar primeiro um modelo temporal de caixa compartilhado, depois análise de crédito e comparação de decisões; os demais motores reutilizam o mesmo estado, não 14 cálculos inconsistentes.

| ID | Motor / capacidade | Aceite mínimo |
| --- | --- | --- |
| INT-01 | Cash Flow Engine | Projeção diária com vencimentos, datas de recebimento, saldo mínimo, reservas e todos os compromissos até sua última parcela; janela de 12 meses extensível |
| INT-02 | Credit Intelligence | Comparar Pix/débito/à vista, crédito 1x, parcelas com/sem juros, desconto à vista, diferentes cartões, antecipação e adiamento; custo total, juros/CET quando informado, datas, limite disponível e capacidade real |
| INT-03 | Debt Firewall | Detectar insuficiência de caixa, atraso, risco de rotativo, parcelas após renda confirmada; sugerir reorganização/quitação, sem presumir pagamento mínimo como solução |
| INT-04 | Career Risk Engine | Renda com prazo final, CLT/aprendiz/estágio/autônomo/desemprego, cenário de renda interrompida, nova renda apenas quando confirmada; objetivo de encerrar contrato sem dívida |
| INT-05 | Goal Optimizer | Prioridades declaradas, prazos, fundos reservados, custo de oportunidade, previsão de conclusão, conflitos e alternativas para atingir metas |
| INT-06 | Decision / Purchase Intelligence | Simular comprar agora, parcelar, reduzir valor, adiar, poupar; considerar urgência, utilidade para estudo/trabalho, impacto financeiro e datas; ranking explicável, não proibição |
| INT-07 | Scenario / Stress Testing | Base e adverso: renda reduzida/interrompida, emergência, atraso salarial, inflação de despesas, receita extraordinária confirmada; sem probabilidade fictícia |
| INT-08 | Emergency Engine | Reserva ajustável à realidade, cobertura de essenciais e horizonte sem renda; diferenciar reserva comprometida de livre |
| INT-09 | Behavioral Engine | Tendências e recorrências, comparação de períodos equivalentes, categorias responsáveis por variações, aprendizado voluntário sem julgamento |
| INT-10 | Financial Audit | Duplicidade, inconsistência, cobrança/assinatura possivelmente esquecida; pedir confirmação, não alegar fraude sem evidência |
| INT-11 | Financial Memory | Preferências, metas e decisões consentidas, editáveis, auditáveis, apagáveis; evitar informação desatualizada |
| INT-12 | Explainable AI / consultor | Perguntas naturais, resultados calculados pelo núcleo, origem e data dos dados, alternativas, limitações, sem recomendação categórica com dados insuficientes; compatível com CTO/Negresco/Guardião |
| INT-13 | Financial Coach / Academy | Aulas práticas tipo Duolingo: orçamento, cartão, juros, metas, reserva, dívidas, patrimônio, introdução a investimentos, autonomia; exercícios e feedback sem premiar gastos ou crédito |
| INT-14 | Alertas inteligentes | Fatura alta por capacidade real e tendência, vencimento antes de receita, meta ameaçada, risco após contrato, economia possível; evidências e ações, deduplicação, preferência e frequência controláveis |
| INT-14.N | Notificações individuais dos agentes | Nome e foto/avatar do emissor quando suportado, vínculo com conversa/evento, preferências e privacidade na tela bloqueada; entrega local/push conforme infraestrutura autorizada |
| INT-15 | Modos personalizados | Jovem Aprendiz, estudante, CLT, autônomo, desempregado, endividado, familiar, sobrevivência, conquista, personalizado; regras configuráveis, não estereótipos |
| INT-16 | Simulação contrafactual e saúde financeira | Simular decisão passada sem culpa, comparar projeções, mostrar métricas transparentes e componentes de saúde financeira; não substituir análise individual por nota ou corte universal |

### Fase 3.AI — Negresco Multi-Agent Intelligence System (NMAIS)

**Expansão solicitada pelo usuário: equipe de IAs e chatbot avançado, com Academy integrada.** Executar após INT-12.2/INT-13.2 e antes de INT-14, preservando os gates transversais. A especificação detalhada, nomes documentados e alternativas, catálogo de especialistas, personalidades, governança, permissões e critérios de aceite estão em [AI_MULTIAGENT_FUTURE_VISION.md](AI_MULTIAGENT_FUTURE_VISION.md#fase-3ai--negresco-multi-agent-intelligence-system-nmais). Catálogo planejado de 17 especialistas completo e registrado a pedido do usuário: Nilo, Dante, Helena, Lívia, Raul, Caio, Valentina, Yasmin, Isabela, Beatriz, Enzo, Cecília, Arthur, Gabriel, Clara, Bianca e Otávio (auditoria financeira). Preservar IDs e permissões legados; nomes históricos permanecem documentados. Identidades e retratos são referências de apresentação, personalizáveis, sem homologação de assets de produção. Nenhuma funcionalidade é considerada entregue por estar no roadmap.

| ID | Entrega planejada |
| --- | --- |
| AI-01 | Registro de agentes, personalidades, hierarquia e permissões |
| AI-01.P | Negresco Personality Studio: identidade, traços, comunicação, preferências por agente e políticas de precedência |
| AI-01.P.1 | Identidade feminina/masculina/neutra/customizada, expressão coerente, voz compatível e preservação dos traços personalizados |
| AI-01.P.2A–C | [Dynamic Personality & Expression Engine — Ultimate](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md): estado expressivo transitório, evolução temporal e política contextual; trilha transversal após pré-requisitos, sem interromper a sequência NCIF |
| AI-01.P.3A–D | [Virtual Character Life Simulation](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#7-virtual-character-life-simulation--vida-cotidiana-ficcional): perfis ficcionais, rotina, calendário causal, relações entre NPCs, efeitos expressivos e memória narrativa opcional, separada de dados reais |
| AI-01.P.4A–E | [Virtual Social World](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#8-virtual-social-world--relações-e-dificuldades-humanas-ficcionais): grafo social, escolhas recíprocas, relações entre agentes adultos fictícios, dificuldades, memória multipersonagem e firewall narrativo |
| AI-02 | Contexto de conversa, memória individual/coletiva e privacidade |
| AI-03 | Roteador, planejamento, múltiplas intenções e esclarecimento |
| AI-04 | Ferramentas financeiras tipadas, evidências e autorização |
| AI-05 | **NCIF Ultimate** — propostas de colaboração e inteligência estratégica consolidadas em [24 gates ordenados](AI_COLLABORATIVE_INTELLIGENCE_FABRIC.md); AI-05.1A/B/C, AI-05.2A/B/C, AI-05.3A/B/C e AI-05.4A/B/C/D implementados em laboratório, próximo AI-05.4E. Inclui investigação, negociação, conselhos, pareceres independentes, grafo argumentativo, estratégias concorrentes, contrafactuais, revisão e governança. |
| AI-05 — evolução institucional | [Institutional Evolution Council](AI_COLLABORATIVE_INTELLIGENCE_FABRIC.md#16-institutional-evolution-council--objetivos-competências-e-melhoria-contínua): objetivos verificáveis de reunião, ações rastreáveis, propostas versionadas de regras, competências e avaliações; entregas internas AI-05.3C/5A, 6B, 7/7B e 8. Sem autoelevação ou alterações autônomas; próximo AI-05.4E. |
| AI-06 | Guardião, validação de resultados e proteção adversarial |
| AI-07 | Modelos de linguagem substituíveis, local/remoto autorizado, streaming e fallback |
| AI-08 | Documentos, imagens, comprovantes e faturas |
| AI-09 | Pesquisa com fontes, ofertas, compras, jogos e assinaturas |
| AI-10 | Chat individual/coletivo avançado, voz, modos de esforço e apresentação |
| AI-10.P | Central de personalização: presets, controles graduais, prévia, voz suportada, aparência e restauração |
| AI-10.P.1 | Integração da identidade, voz e expressão escolhidas nas conversas individuais e coletivas |
| AI-10.P.2A–C | Integração de humor dinâmico, controles, texto, voz/expressão suportadas e QA longitudinal; design final Fase 5.V |
| AI-10.P.3A–B | Modo Vida Ficcional opcional, controles, transparência, continuidade, integração multimodal e QA |
| AI-10.P.4A–B | Social World Studio, cenas opcionais e QA longitudinal multipersonagem |
| AI-10.N | Nome, foto/avatar e cargo do agente emissor em cada mensagem e notificação; autoria verificável e navegação autenticada |
| AI-11 | Professor financeiro, Academy adaptativa, provas e projetos |
| AI-11.A01–A12 | [Financial Academy Ultimate](FINANCIAL_ACADEMY_ULTIMATE_SPEC.md): currículo de 6 níveis e 24 módulos propostos, competências, banco de questões, gerador validado, tutoria adaptativa, revisão espaçada, provas, projetos, laboratório financeiro, equipe de professores, gamificação, persistência e homologação pedagógica |
| AI-11.A06.R / A08.R | Reality-Adaptive Learning: ensino baseado na situação financeira consentida, mudanças repentinas de renda/despesas/metas, replanejamento pedagógico, snapshots e simulações isoladas; modo genérico sempre disponível |
| AI-12 | Homologação de precisão, segurança, privacidade, qualidade, custo e desempenho |

A Academy deve adaptar o aprendizado à realidade atual do usuário, detectar alterações materiais em dados autorizados e recalcular cenários sem penalizar notas ou XP por imprevistos financeiros. Contexto real somente após gates de produção, com consentimento, proveniência e validade; não alterar registros reais por atividades educacionais.

A expansão AI-11.A01–A12 deve ocorrer dentro de AI-11, antes de AI-12, sem antecipar integração de dados reais. A Academy reutiliza INT-13.1/13.2 e os motores INT, separa XP de domínio e não recompensa gastos, crédito ou riqueza. Quantidades de currículo são metas de planejamento, não conteúdo já produzido.

Os agentes podem discordar inclusive do CTO, mas não contornar controles de segurança. Proatividade, alertas e monitoramento exigem consentimento, infraestrutura disponível, frequência controlada e deduplicação. Nenhum modelo recebe autoridade sobre dinheiro, permissões ou credenciais. A Fase 5.V permanece responsável pela identidade visual definitiva, incluindo avatares e layout do chat. Não confundir os módulos experimentais com um produto integrado. Não gerar APK de instalação sem pedido explícito.

### Critérios específicos — fatura alta e utilização de crédito

- Fatura alta significa incompatibilidade com renda líquida disponível, essenciais, dívidas, metas, reservas e datas, não apenas um valor absoluto ou percentual fixo. Mostrar comprometimento da renda quando conhecido, margem restante, histórico comparável (incluindo meses incompletos), causas da variação, menor saldo projetado e risco de cada vencimento. Sem contar despesas já incluídas na fatura novamente. Não classificar como seguro se faltarem dados materiais.
- Limite recomendado não é limite bancário. Calcular capacidade marginal pela trajetória de caixa e obrigações futuras, com margem configurável e horizonte que cobre todas as parcelas. Separar valor total, pagamento inicial, parcelas futuras e custo efetivo; considerar todos os cartões e faturas.
- Para encerramento contratual: informar dívidas/parcelas ainda em aberto na data final, total a vencer após o fim, reserva separada e falta para cobri-las. Distinguir dívida quitada de dívida futura integralmente provisionada. A meta estrita "sem dívidas ao encerrar" não é satisfeita apenas por provisionamento. Simular quitação/antecipação somente se viável, sem sacrificar essenciais. Considerar data exata, pagamento final confirmado e cenário sem emprego novo.
- Caso sintético de aceite: saldo aproximado 28000 centavos (32200 - 5000 = 27200 se valores exatos; não confundir), compra de RAM 24000, meta CNH 100000 em duas parcelas de 50000 se sem juros, contrato terminando em abril de 2027 (dia e renda futura desconhecidos). À vista restam 4000; adiando ficam 28000; crédito 3x sem juros são 8000 por parcela e preserva caixa imediato se não há entrada. Não recomendar crédito sem datas de fatura, limite, renda, essenciais e parcelas já assumidas. Comparar a primeira parcela da meta: lacunas 46000 e 22000 sem renda adicional. Mostrar que a compra pode ser prioritária se indispensável para trabalho/estudo. Testar também cenário em que crédito é melhor, cenário em que nenhuma opção é viável, fatura crescente sem risco, fatura pequena mas inviável, juros/desconto, parcelas pós-contrato, receita extraordinária e dados ausentes. Valores puramente ilustrativos para testes, não importar perfil do usuário.

## Fase 4 — Automação e integrações autorizadas

OCR local de comprovantes; importação PDF/CSV/OFX e faturas com reconciliação, prévia/confirmar, deduplicação e reversão; categorização local; assinaturas/cobranças; relatórios PDF/Excel; backups cifrados locais e nuvem opcional; sincronização computador/celular com conflitos, isolamento e recuperação; Open Finance e outros provedores autorizados com consentimento revogável; IA local quando viável; nenhuma credencial bancária direta. Preserve acesso manual/offline e controle de custos.

## Fase 5 — Experiência Ultimate

Acessibilidade, UX simples para iniciantes, personalização, educação adaptativa, performance, privacidade, QA físico/multiplataforma, recuperação, auditoria e lançamento. Não confundir demonstração com produto integrado. Priorizar autonomia e compreensão em vez de gamificação compulsiva ou métricas de consumo.

### Fase 5.V — Identidade visual e layout (etapa exclusiva solicitada pelo usuário)

Desenvolver identidade própria do Negresco Finance antes de liberar a interface definitiva: pesquisa de referências e wireframes; propostas de logo e símbolo original; ícone adaptativo Android (foreground/background/monocromático), splash e assets; design system com paleta, tipografia, espaçamento, componentes e temas claro/escuro; redesign de onboarding, biometria, Home, contas, histórico, assinaturas, cartões, metas, consultor, relatórios e configurações. Prototipar navegação, estados vazios, carregamento, erro, acessibilidade, contraste, tamanhos de fonte, telas pequenas e privacidade de valores. Aprovação visual do usuário antes de fechar a identidade; depois implementar componentes reutilizáveis e validar consistência e desempenho em Android. Não alterar contratos financeiros, proteção de tela ou gates de segurança para atender estética. Nenhum logo final, layout ou ícone está aprovado por este registro. Não gerar APK de instalação sem pedido explícito.

## Execução e controle de escopo

A sequência permanece Fase 1 → Fase 2 → Fase 3 (INT-01 a INT-13, expansão 3.AI AI-01 a AI-12, depois INT-14 a INT-16) → Fase 4 → Fase 5. É permitido prototipar cálculos puros e testes sintéticos em isolamento, nunca liberar acesso a dados reais antes dos gates. Cada entrega exige contrato funcional, implementação, testes positivos/negativos, evidência de execução, documentação, revisão de privacidade e integração pertinente. Reutilizar módulos existentes após inventário para evitar duplicação. Atualizar este backlog com estados comprovados em cada revisão; requisitos sem evidência permanecem planejados. Nenhuma promessa de prazo ou funcionalidade entregue por constar neste documento.
