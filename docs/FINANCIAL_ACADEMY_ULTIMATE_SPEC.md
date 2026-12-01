# Negresco Financial Academy Ultimate — plataforma de formação financeira

**Escopo ampliado por solicitação do usuário em 30/11/2026. Planejado, não implementado.** Evolução de INT-13.1/INT-13.2 e AI-11, dentro da Fase 3.AI. O objetivo é combinar aprendizagem progressiva inspirada no Duolingo com uma escola de finanças, laboratório de decisões e professor multiagente. Não copiar marca, layout, conteúdo ou assets de terceiros. A complexidade está no motor pedagógico; a experiência de iniciante deve continuar simples. Não alterar a ordem atual AI-01 a AI-10, nem autorizar APK, merge, dados reais ou integração bancária.

## 1. Estado inicial e arquitetura

Reutilizar `packages/contracts/src/financial-academy-v1.mjs` (8 aulas, 15 questões, XP por questão dominada) e `financial-academy-applied-v2.mjs` (8 famílias de exercícios, 3 graus adaptativos, 7 variantes por dificuldade, revisão por data). São contratos experimentais sem persistência ou integração ao app. Os números são capacidade do protótipo, não do currículo final. O novo sistema não deve sobrescrever progresso antigo sem migração testada.

Camadas separadas: catálogo curricular e competências → banco de itens versionado → gerador de exercícios verificáveis → sessão de aprendizagem → correção e rubricas → estimativa de domínio e revisão → planejamento pedagógico → laboratório financeiro isolado → professor e especialistas → histórico, relatórios e interface. Separar progresso educacional, histórico de conversa, memória autorizada e livro financeiro. Nenhum resultado de aula pode criar transação, alterar fatura, reserva, meta ou limite real.

## 2. Currículo em níveis, unidades e competências

Proposta curricular inicial: 6 níveis de formação e 24 módulos; número final de aulas, questões e variantes depende de autoria e validação, não de preenchimento automático. Cada módulo terá objetivos observáveis, pré-requisitos, explicação, exemplos resolvidos, prática, revisão e avaliação. Mapa de competências em grafo acíclico versionado, com caminhos alternativos, diagnóstico inicial e trilhas opcionais; evitar bloqueio desnecessário de conteúdo educacional.

| Nível | Módulos propostos |
| --- | --- |
| 1 — Fundamentos | Dinheiro e meios de pagamento; receitas, despesas e categorias; orçamento e fluxo de caixa; consumo consciente e prioridades |
| 2 — Organização | Contas, vencimentos e calendário; metas e planejamento; reservas e emergências; assinaturas, recorrências e despesas invisíveis |
| 3 — Crédito e matemática | Cartão, fechamento, fatura e parcelas; juros simples e compostos; taxas, CET e comparação de propostas; dívidas, renegociação e amortização |
| 4 — Planejamento avançado | Renda fixa/variável e interrupção de renda; planejamento familiar e despesas compartilhadas; compras, preços, descontos e custo de oportunidade; patrimônio, passivos e inflação |
| 5 — Investimentos e proteção | Risco, retorno, liquidez e diversificação; renda fixa e leitura de condições; renda variável e volatilidade; fraudes, privacidade, Open Finance e segurança digital |
| 6 — Autonomia aplicada | Tributos e documentos financeiros; planejamento de longo prazo e aposentadoria; análise de cenários e decisões complexas; projeto integrador de vida financeira fictícia |

Separar conceitos estáveis de regras sujeitas a alteração (tributos, produtos, índices, regulamentação). Material dependente de data exige fonte oficial, jurisdição, vigência, revisão e alerta de desatualização. Não fornecer recomendação personalizada de investimento ou prometer rentabilidade. Educação financeira não equivale a graduação, certificação profissional ou aconselhamento regulado.

## 3. Motor de atividades e avaliação

Tipos planejados: escolha única, múltipla seleção, verdadeiro/falso com justificativa, associação, ordenação, preenchimento, cálculo em centavos, percentuais e taxas, leitura de tabelas e gráficos, orçamento em planilha simulada, comparação de propostas, identificação de erros, estudo de caso ramificado, discursiva, prova e projeto. Incluir alternativas acessíveis para arrastar, áudio e atividades temporizadas. Questões devem ter ID/versão, competência, dificuldade, pré-requisitos, fonte quando aplicável, enunciado, resposta/rubrica, explicação, erro conceitual associado, política de arredondamento, idioma e acessibilidade.

Gerador parametrizado usa domínio válido, semente reproduzível e versão da fórmula, com respostas derivadas por cálculo exato e limites de segurança. Validar variantes, unidades, unicidade de respostas, ambiguidades, valores extremos, plausibilidade, equivalência de dificuldade e arredondamento; descartar itens inválidos. Não aceitar gabarito inventado por modelo como prova. Balancear alternativas e evitar padrões de posição. Banco de itens separado de tela de questão; autorização do gabarito e limites de integridade conforme modo. No modo estudo, feedback imediato e dicas; no modo prova, política explícita de feedback e tentativas. Questões e casos inéditos podem ser gerados por IA somente após checagem determinística ou revisão de conteúdo; itens incertos ficam fora de avaliações valendo domínio.

Correção determinística para objetivos e numéricos, com tolerância declarada (nunca tolerância arbitrária para centavos), normalização de vírgula decimal e unidades. Discursivas usam rubricas por critério, exemplos de respostas, evidências da própria resposta e nota justificada; modelo sugere nota, não declara certeza, aceita contestação e revisão humana quando pertinente. Não punir dialeto, ortografia ou estilo quando não fazem parte da competência. Não penalizar tempo de resposta como substituto de conhecimento.

## 4. Inteligência pedagógica e revisão

Separar exposição, acerto, domínio estimado, retenção e desempenho em avaliação; XP não significa domínio. Modelo inicial explícito por competência com evidências recentes, dificuldade, tentativas independentes, dicas e erros; registrar incerteza, não inventar precisão estatística. Questão repetida não vale evidência independente. O modelo adaptativo escolhe próxima atividade por pré-requisito, lacuna, dificuldade e revisão vencida, com justificativa. Revisão espaçada configurável, intervalos progressivos após acertos sem ajuda, revisão antecipada após erro; não usar ausência como punição. Versões futuras de modelos psicométricos ou Bayesian Knowledge Tracing dependem de calibração com dados autorizados e comparação com baseline; sem alegar desempenho comprovado antes de QA.

Diagnóstico voluntário, plano por objetivo, tempo disponível e nível escolhido; pular conteúdo dominado mediante evidência, recuperar lacunas e permitir estudo livre. Caderno de erros agrupado por conceito, explicação alternativa, questões de transferência para problemas diferentes, revisão cumulativa e simulados. Dicas em níveis: recordar conceito → fórmula/pista → passo parcial → resolução completa; registrar ajuda para distinguir prática de prova. Progresso por competência, unidades e níveis; não inferir inteligência, caráter, renda ou capacidade de crédito.

## 5. Laboratório de finanças e projetos

Criar perfis e economias fictícias versionadas; saldo, faturas, renda, despesas, metas, juros e eventos de risco calculados pelos motores INT existentes. Cenários: renda interrompida, salário atrasado, emergência, compras à vista/parceladas, reajuste, assinatura esquecida, dívida, reserva, orçamento familiar, inflação hipotética. Cada cenário informa premissas, datas, alternativas e lacunas. Comparar decisões antes/depois e contrafactuais sem atribuir probabilidade inventada. Simulador de vários meses com eventos reproduzíveis, checkpoints, reinício, histórico de decisões e feedback; efeitos somente no laboratório. Não premiar valor investido, gasto, crédito tomado ou patrimônio final; avaliar processo, cobertura de essenciais, justificativa, consistência e compreensão de riscos.

Projetos integradores: orçamento mensal com reconciliação; plano de quitação com alternativas; reserva e meta sob interrupção de renda; comparação de propostas com custo total e calendário; plano financeiro anual fictício. Rubricas transparentes, entregas por etapas, correção, revisão e portfólio exportável após autorização. Certificado interno de conclusão, verificável no escopo do app quando implementado, sem alegar reconhecimento externo.

### 5.R — Reality-Adaptive Learning Engine (AI-11.A06.R / AI-11.A08.R)

**Requisito explícito do usuário: ensinar a partir da realidade individual e admitir que a situação pode mudar de repente.** A Academy não deve oferecer apenas uma trilha fixa ou exemplos genéricos. Deve relacionar competências e atividades com necessidades atuais, respeitando objetivos, renda, calendário, compromissos, reservas, dependentes declarados, disponibilidade de estudo e preferências. Não inferir renda, emprego, dependentes, saúde, caráter ou necessidades não informadas.

#### Modos de aprendizagem e origem dos dados

- **Genérico:** sem acesso ao perfil financeiro, casos inteiramente fictícios e conteúdo completo disponível.
- **Contextual manual:** o usuário informa voluntariamente faixas, valores, datas ou objetivos para construir um exercício. Não presumir que sejam saldos reais nem persistir sem autorização.
- **Personalizado conectado:** após gates de produção e consentimento específico, usar uma projeção local de leitura mínima do livro financeiro e do perfil FIN-06. Campos autorizados, proveniência, data de referência, versão e validade explícitas. Não compartilhar dados com professor remoto por padrão. Separar autorização de aprendizado, memória e notificações; revogação impede novas consultas e elimina contexto derivado conforme política de retenção.
- Cada caso aplicado usa uma cópia isolada, versionada e imutável das premissas, com rótulo DADO DECLARADO, REGISTRO, ESTIMATIVA, HIPÓTESE ou DESCONHECIDO. Ausência de dados nunca significa zero. Não reutilizar um snapshot vencido como situação atual. Não usar extrato, identificador bancário ou informação sensível em exercícios exportados sem autorização específica.
- Enquanto gates não estiverem fechados, implementar e testar somente com fixtures sintéticas. A realidade do usuário é objetivo futuro de integração, não autorização para acessar ou gravar dados reais agora.

#### Mudanças e replanejamento contínuo

O sistema deve lidar com mudança de emprego, fim de contrato, redução ou aumento de renda, salário atrasado, despesa inesperada, mudança de moradia, aumento de preço, novas dívidas, alteração de metas, quitação de obrigações e recuperação de renda. Mudanças entram por edição explícita, evento financeiro reconciliado ou integração autorizada; não inferir desemprego de um salário ausente, nem presumir quando o dinheiro entrará.

1. Detectar a alteração material comparando versões de perfil e eventos, incluindo correção retroativa, dado vencido, revogação e mudança de preferência. Não vigiar continuamente sem infraestrutura e consentimento.
2. Identificar quais projeções, exemplos, metas educacionais e recomendações dependem do campo modificado. Invalidar seletivamente o contexto obsoleto; preservar histórico e evidência pedagógica válida.
3. Recalcular usando os motores determinísticos INT-01 a INT-10 e cenários base/adverso com premissas explícitas. Priorizar essenciais e segurança quando houver insuficiência; não inventar probabilidades ou previsões de emprego.
4. Propor atualização da trilha e exercícios pertinentes à realidade atual, com explicação da mudança, alternativas e opção de manter a trilha original. Ajustar carga de estudo e notificações às preferências. Não bloquear aprendizado nem penalizar XP, nota, sequência ou competência por renda reduzida, dívida ou imprevisto.
5. Sessão de avaliação em curso fica vinculada ao snapshot original, com aviso de desatualização e possibilidade de reinício voluntário; nunca alterar gabarito ou nota retroativamente por mudança de renda. Nova sessão utiliza cenário atualizado. Alertas urgentes ficam separados da avaliação pedagógica.
6. Registrar motivo, campos alterados, versão de contexto e decisão pedagógica com minimização. Permitir revisão, desfazer preferências, optar pelo modo genérico, pausar e excluir contexto conforme consentimento. Mudanças repetidas são deduplicadas; avisos não devem criar ansiedade.

#### Exemplos de jornadas dinâmicas (valores fictícios)

| Situação declarada | Foco sugerido da Academy |
| --- | --- |
| Estudante ou aprendiz com renda e contrato finito | Orçamento, faturas após o fim do contrato, reserva, alternativas de compra e planejamento de estudo/trabalho |
| Renda interrompida de forma inesperada | Liquidez, despesas essenciais, vencimentos, negociação e cenários sem nova renda garantida |
| Nova renda confirmada ou mudança de salário | Reavaliar compromissos e metas com a nova base, sem presumir aumento permanente |
| Emergência ou despesa extraordinária | Uso planejado da reserva, alternativas e recomposição progressiva |
| Aumento de fatura ou dívida | Compreender origem, custo, calendário e possibilidades de reorganização |
| Renda variável | Cenários conservadores e comparação de períodos, sem tratar média como garantia |
| Situação estabilizada | Metas de longo prazo, patrimônio, investimentos educacionais e prevenção de riscos |

O aluno aprende com o problema que está enfrentando hoje e com contrafactuais seguros para o amanhã. O professor explica o que mudou, por que o plano mudou e quais dados faltam. A realidade financeira é contexto de ensino, não critério de mérito. Usar a equipe existente: Helena e Lívia analisam orçamento/metas, Gabriel e Beatriz explicam crédito, Bianca datas, Otávio reconciliação e Raul privacidade; Nilo coordena. Cada fala e notificação identifica o agente emissor. Não prometer ação automática nem atribuir culpa.

#### Gates específicos

AI-11.A06.R: contrato de contexto e revisão por evento, campos e consentimento, proveniência, versão, validade, lacunas, invariância de domínio e replanejamento explicável. AI-11.A08.R: snapshots isolados e cenários dinâmicos, testes de interrupção de renda, emergência, recuperação, reversão, conflito de fontes, mudanças concorrentes, dado vencido e sessão em andamento. AI-11.A09: tutoria fundamentada no contexto permitido. AI-11.A11: persistência e exclusão autorizadas após gates. AI-11.A12: QA de correção, não penalização, isolamento, vazamento, consentimento, notificações e desempenho. Nenhuma mudança no livro financeiro causada por aula ou simulação.

## 6. Professor financeiro e equipe de 17 agentes

Nilo coordena aprendizagem, explica, propõe trilhas e seleciona especialistas. Helena ensina orçamento e projeções; Lívia metas/reservas; Beatriz cartões; Gabriel crédito/dívidas; Arthur investimentos; Cecília recorrências; Bianca calendário; Valentina/Yasmin compras, preços e ofertas; Caio consumo gamer; Isabela Open Finance; Enzo pagamentos; Clara documentos; Otávio auditoria; Raul segurança; Dante revisa qualidade técnica e ferramentas. Nenhum novo agente obrigatório.

Tutoria socrática com explicações em profundidade escolhida, exemplos diferentes, exercícios gerados e revisados, correção de dúvidas, referência ao conteúdo da aula e retomada de assunto. Sala de aula multiagente com perspectivas distintas e fatos verificados; nome/foto/cargo de cada emissor e notificações individuais conforme AI-10.N/INT-14.N. Personality Studio aplicado à apresentação do professor sem alterar rubricas, respostas corretas ou rigor. Modelos de linguagem substituíveis, opcionalmente remotos com consentimento, sem envio de dados financeiros reais a modelos externos por padrão; contexto local real somente com autorização e gates aprovados, sem acesso a gabaritos restritos durante prova. Fallback offline com conteúdo e feedback previamente validado. Não simular consulta de especialista inexistente.

## 7. Gamificação e experiência

XP somente por domínio novo ou atividade pedagógica com crédito limitado, sem farming; conquistas, marcos, mapa de evolução, missões e objetivos de estudo opcionais. Sequência de estudos flexível e recuperação sem compra, vergonha, perda de progresso ou coerção. Sem publicidade de crédito como prêmio, ranking por riqueza, apostas, loot boxes ou monetização de erros. Classificação competitiva, se existir, somente opt-in, sem exposição pública de desempenho por padrão. Notificações configuráveis, horário silencioso, pausa e desativação; não tornar dependente de monitoramento constante. Modo estudo sem gamificação.

UI planejada: caminho por unidades, central de revisão, sala de aula, biblioteca, caderno, simulador, avaliações, projetos, dashboard de competências, histórico e configuração. Design final na Fase 5.V. Leitura por voz e legendas quando suportadas, contraste, fonte ampliável, navegação por teclado/leitor de tela, sem exigir gestos, áudio ou cor; português brasileiro, formatação BRL e unidades claras. Cache offline, retomada segura da sessão, sincronização opcional, exportação/eliminação de progresso e minimização de dados. Nenhum histórico real por padrão.

## 8. Sequência de implementação AI-11.A01 a A12

| ID | Entrega | Gate mínimo |
| --- | --- | --- |
| AI-11.A01 | Catálogo e grafo de competências | Esquema versionado, DAG sem ciclos, pré-requisitos resolvidos, compatibilidade com V1/V2 |
| AI-11.A02 | Banco de itens e formatos | Identidades estáveis, validação, gabaritos separados, acessibilidade e proveniência |
| AI-11.A03 | Gerador e verificador matemático | Variantes reproduzíveis, precisão monetária, testes de propriedade e casos extremos |
| AI-11.A04 | Sessões, dicas e correção | Máquina de estados, retomada, feedback, rubricas, revisão e separação estudo/prova |
| AI-11.A05 | Domínio e diagnóstico | Evidências por competência, incerteza, transferência e prevenção de XP repetido |
| AI-11.A06 | Revisão espaçada e adaptação | Agenda explicável, lacunas, preferências, escolha de dificuldade e revisão cumulativa |
| AI-11.A06.R | Contexto de realidade e replanejamento | Consentimento, versão, validade, alterações materiais, nenhuma penalidade por imprevistos |
| AI-11.A07 | Provas e projetos | Avaliação consistente, rubricas discursivas, contestação, portfólio e limites de integridade |
| AI-11.A08 | Laboratório financeiro | Motores INT reutilizados, isolamento, cenários determinísticos, decisões ramificadas |
| AI-11.A08.R | Laboratório de realidade dinâmica | Snapshots e cenários versionados, eventos repentinos, recálculo, separação absoluta do livro financeiro |
| AI-11.A09 | Professor e especialistas | Ferramentas tipadas, conteúdo validado, autoria, memória consentida e fallback |
| AI-11.A10 | Gamificação e progresso | XP com limites, metas opcionais, sem incentivo a gastos, acessibilidade |
| AI-11.A11 | Persistência, privacidade e relatórios | Migração, armazenamento cifrado quando gate permitir, exclusão, conflitos, offline, exportação autorizada |
| AI-11.A12 | Homologação pedagógica e técnica | Regressão, qualidade de conteúdo, erro matemático, feedback, privacidade, desempenho e QA físico |

## 9. Critérios de aceite transversais

Cada etapa exige implementação real, testes e evidência de execução. Medir cobertura de competências, proporção de itens válidos, precisão de correção, estabilidade de variantes, retenção e transferência em avaliação consentida, taxa de falsos positivos de domínio, concordância entre rubrica e revisão, acessibilidade, recuperação de sessão, latência, custo e privacidade. Definir baselines e limites antes da homologação; nenhum percentual de aprendizagem prometido. Testes adversariais incluem respostas manipuladas, gabaritos expostos, mudanças de catálogo, tentativas repetidas, datas inválidas, ambiguidade, injeção de prompt, fuga do laboratório para dados reais, personalização alterando nota e fontes desatualizadas. CI, testes de integração e QA físico continuam distintos de execução isolada. Usar apenas fixtures sintéticas enquanto gates de produção não forem aprovados.

**Ordem:** AI-01 e suas subetapas continuam a próxima entrega. AI-11.A01–A12 aprofundam AI-11 após os componentes de inteligência necessários, antes de AI-12; depois retomar INT-14 conforme roadmap. Sem APK de instalação até solicitação explícita.
