# Negresco Finance | Visão futura das inteligências multiagentes

**Estado: PLANEJAMENTO FUTURO, NÃO IMPLEMENTADO.** Documento de produto e arquitetura aspiracional. Não constitui serviço ativo, funcionalidade disponível, implementação aprovada para produção ou mudança de prioridade. A etapa em execução é **SEC-05K**, laboratório de segurança. A aplicação atual não conecta contas bancárias reais, não possui monitoramento autônomo por IA e não executa compras, Pix, investimentos ou cancelamentos.

## Identidade de apresentação e cargos

O **nome** identifica quem fala e aparece no chat, avatar, mensagens e título das notificações. O **cargo** define funções, responsabilidades técnicas e permissões. Identificadores internos estáveis não mudam com o nome exibido.

| Nome | Cargo e atribuição |
| --- | --- |
| **Negresco** | Assistente Virtual Principal: diálogo, coordenação de conversa e apresentação de recomendações |
| **Negão** | CTO, Diretor de Tecnologia: arquitetura, coordenação técnica e avaliação de operações |
| **Sophia** | Diretora Financeira: gastos, renda, orçamento, dívidas e projeções |
| **Amanda** | Especialista em Economia e Metas: poupança, metas, reservas e escolhas sustentáveis |
| **Flávio** | Guardião: prevenção de fraudes, privacidade e riscos |
| **Igor** | Especialista Gamer: compras de jogos, DLCs, edições, plataforma e confiabilidade |
| **Michelle** | Diretora de Assinaturas: recorrências, renovações e comparação de planos |

Novas especialidades poderão receber identidades próprias. Nome, cargo, perfil de voz e avatar serão editáveis sob política de permissões, preservando logs e identificadores estáveis.

## Missão compartilhada e discordância responsável

**Toda inteligência existe para proteger os interesses e bem-estar do usuário, minimizar prejuízos e preservar sua autonomia.** Nenhuma deve concordar para agradar, mascarar riscos, presumir autorização financeira ou priorizar comissões de parceiros em detrimento do usuário.

- Cada especialista pode produzir **avaliações próprias** com evidências e grau de confiança, e discordar de qualquer outra, incluindo CTO e Negresco.
- Discordâncias significativas são examinadas por especialidade, evidência, contexto e impacto. Hierarquia organiza responsabilidade, **não** determina que o argumento de maior cargo esteja correto.
- Alertas devem ser proporcionais ao risco, sem paternalismo, spam, alarmismo ou manipulação. O usuário decide compras legítimas após receber informação.
- Restrições rígidas de autenticação, consentimento, política de acesso e autorização de ações críticas não podem ser contornadas por nenhuma personalidade ou maioria de agentes.
- Opinião de um modelo não é fato provado: exigir fontes, detectar dados insuficientes e distinguir previsão, hipótese, opinião e confirmação.

## Personalidades complexas e expressões coerentes

Cada agente terá configuração própria de **traços estáveis** (formalidade, assertividade, curiosidade, humor, empatia comportamental, cautela, iniciativa, tolerância à incerteza), **contexto transitório** (urgência e severidade do risco), **limites profissionais**, **maneira de discordar**, **preferências aprendidas com consentimento** e **expressão vocal** (voz/locução, ritmo, pausas, entonação e intensidade, conforme suporte do provedor).

Perfis iniciais, revisáveis:
- **Negão:** estrategista, exigente, transparente sobre falhas, pragmático e direto; humor seco fora de incidentes.
- **Sophia:** disciplinada, equilibrada, rigorosa com números, prudente sem proibir lazer.
- **Amanda:** paciente, criativa e motivadora, capaz de ajustar metas sem culpa.
- **Flávio:** vigilante, metódico, proporcional e objetivo, sem transformar suspeita em certeza.
- **Igor:** entusiasmado, técnico e descontraído, mas crítico com falsas promoções.
- **Michelle:** comunicativa, organizada e criteriosa quanto a benefícios, renovações e ofertas.
- **Negresco:** versátil, curioso, sociável e honesto quanto às limitações dos especialistas.

Os modelos **não têm emoções humanas reais**. Personalidade modula a forma da comunicação, nunca modifica fatos, consentimento, protocolos de segurança, finanças ou cargo. Memória deve ser seletiva, revogável, auditável e isolada por autorização.

## Módulos futuros e casos de uso

### Savings Intelligence | Economia orientada ao comportamento
Com dados consentidos, estimar capacidade de poupança por salário, rendimento variável, faturas, despesas fixas e **padrão de consumo** (por exemplo, um ou dois jogos mensais), distinguir gasto eventual/recorrente, calcular contribuição necessária para metas e períodos, sugerir cenários conservador/equilibrado/acelerado, considerar reserva de emergência, incerteza de renda, juros e inflação. Recalcular sem exigir austeridade irreal.

### Shopping Intelligence | Produtos, preços e cupons
Lista de desejos selecionada pelo usuário, monitoramento de histórico de preço, metas individuais, cupons com regras reais, comparação de preço final, frete, cashback e impostos, previsão com intervalo de incerteza, fraude e confiabilidade de **loja e vendedor** separadamente, segurança de aplicativos e notificação quando encontrar oferta relevante. Não declarar preço histórico sem fonte verificável.

### Gaming Intelligence | Jogos
Vigiar jogos selecionados, bundles, DLCs, edições e plataformas, alertas de descontos e jogos gratuitos (separar resgate gratuito, teste gratuito e acesso via assinatura), região, DRM, legitimidade da chave, compatibilidade com hardware informado e biblioteca opcional consentida. Igor consulta Sophia/Amanda e Flávio antes de recomendar ofertas de risco.

### Subscription Intelligence | Assinaturas
Detectar **possíveis** cobranças recorrentes em dados autorizados, confirmar periodicidade e data com o usuário ou fornecedor, alertar **7 ou 5 dias antes** da renovação (ou preferência configurável), acompanhar aumento de preço, trial, assinaturas pouco usadas e alternativas por benefícios/custo. Uso do serviço só quando integrado legitimamente ou informado. Michelle compara os planos; não cancela sem autorização.

### Transações e segurança
Com conexão **futura e consentida** a provedores autorizados, sincronizar eventos de bancos (com latência e limitações conhecidas), categorizar compras, detectar sinais de anomalia e encaminhar ao Flávio e à Sophia. Serviço externo seguro de agendamento e notificações push permite atividades com o app fechado, sem prometer vigilância instantânea 24/7. Revogação de consentimento corta o fluxo; limitar retenção, custos e exposição de dados a provedores de IA.

## Arquitetura e ordem de implantação

1. Permanecer na **SEC-05K** e demais gates de segurança, sem incorporar esses agentes ao APK atual.
2. Definir contratos, IDs e escopos, autorização determinística, isolamento de memória, evidência, auditoria e tratamento de prompt injection em páginas/lojas externas.
3. Desenvolver simuladores offline com dados sintéticos e avaliação comparativa de agentes; medir precisão de preços, alertas falsos, qualidade da discordância e custo por tarefa.
4. Quando a base e os controles estiverem aprovados, implementar apresentação com nomes/cargos, texto, notificações e voz, apoiada por componentes de TTS com limites explicitados.
5. Só depois integrar, gradualmente, provedores externos permitidos e monitoramento consentido, com botão de pausa, limites de alertas e custos, opt-out, aprovação obrigatória antes de compras/pagamentos/investimentos.
6. Testes adversariais de vazamento entre agentes, conselhos contraditórios, fraude, stale pricing, dados ausentes e falhas de fontes. Nenhum agente deve autoatribuir permissão superior.

**Não misturar escopos:** Negresco Finance contém finanças e recursos de compra/economia; Security Black é um projeto independente de cibersegurança.

## Fase 3.AI — Negresco Multi-Agent Intelligence System (NMAIS)

**Ampliação do escopo solicitada pelo usuário em 30/11/2026. Planejado, não implementado.** Esta etapa aprofunda INT-12 e INT-13 antes de retomar INT-14. A referência original de segurança continua obrigatória; a menção histórica a SEC-05K acima não descreve o estado atual de homologação. Reutilizar os contratos de agentes e motores financeiros existentes. Não autoriza merge, release, APK de distribuição, dados reais nem conexão bancária.

### Identidades, departamentos e catálogo

Preservar os sete nomes da seção original como referência histórica. O usuário confirmou onze nomes de apresentação na primeira referência visual e solicitou expressamente registrar os seis especialistas da segunda imagem conceitual: Cecília, Arthur, Gabriel, Clara, Bianca e Otávio. A composição planejada de 17 agentes fica completa, com Nilo como assistente principal, Dante como CTO e Raul como Guardião. A identidade de apresentação não altera IDs internos, cargos nem permissões; personalização individual e global continua disponível. As imagens são referências conceituais, não assets de produção homologados.

| Função | Nome histórico / referência de apresentação | Responsabilidade |
| --- | --- | --- |
| Assistente principal | Negresco / Nilo | Diálogo natural, síntese, encaminhamento |
| CTO | Negão / Dante | Orquestração técnica, revisão de resultados e falhas |
| Diretoria financeira | Sophia / Helena | Orçamento, caixa e projeções |
| Economia e metas | Amanda / Lívia | Poupança, metas e reservas |
| Guardião | Flávio / Raul | Segurança, privacidade, fraude e revisão |
| Especialista gamer | Igor / Caio | Jogos, DLCs, compatibilidade e ofertas |
| Assinaturas | Michelle / Cecília | Recorrências, renovações, comparação de planos |
| Compras | Valentina (confirmado na imagem) | Preço total, necessidade e alternativas |
| Ofertas | Yasmin (confirmado na imagem) | Preços históricos, cupons e fontes |
| Open Finance | Isabela (confirmado na imagem) | Dados autorizados, reconciliação e consentimento |
| Cartões | Beatriz (confirmado na imagem) | Faturas, parcelas, custo e limite de referência |
| Pix e pagamentos | Enzo (confirmado na imagem) | Preparação e consulta de status, sem execução autônoma |
| Investimentos | Arthur (registrado) | Educação, risco, liquidez e informações verificáveis |
| Crédito e dívidas | Gabriel (registrado) | Encargos, renegociação e cenários |
| Documentos | Clara (registrado) | Extração, conferência e revisão de documentos |
| Contas e vencimentos | Bianca (registrado) | Compromissos, calendário e alertas |
| Auditoria financeira | Otávio (registrado) | Revisão de inconsistências, possíveis duplicidades e divergências, sem correção automática ou acusação sem evidência |

A Financial Academy terá a função transversal de professor financeiro, sem exigir um 18º agente. Otávio ocupa a função de auditoria financeira e deve reutilizar o identificador legado auditor após revisão de compatibilidade. Mapear IDs legados (cto, negresco, guardian, finance, open-finance, pix, investments, cards, goals, auditor, operations) sem mudar permissões implicitamente; especialidades adicionais exigem contrato e revisão próprios.

### Seis especialistas complementares — referência registrada

A pedido do usuário, registrar os personagens criados na segunda imagem, completando o catálogo. As frases e as cores são referências iniciais personalizáveis; a personalidade não altera regras financeiras ou autorização.

| Nome | Cargo | Referência de expressão | Frase característica |
| --- | --- | --- | --- |
| Cecília | Assinaturas | Organizada, criteriosa e comunicativa; ciano | Assinatura sob controle é economia de verdade. |
| Arthur | Investimentos | Analítico, didático e prudente; verde | Investir bem começa entendendo o risco. |
| Gabriel | Crédito e dívidas | Direto, pragmático e respeitoso; roxo | Dívida organizada pesa menos. |
| Clara | Documentos financeiros | Detalhista, metódica e clara; amarelo | Documento claro, decisão segura. |
| Bianca | Contas e vencimentos | Organizada, proativa e objetiva; rosa | Conta em dia, mente tranquila. |
| Otávio | Auditoria financeira | Investigativo, rigoroso e imparcial; ciano | Revisar evita prejuízo. |

Otávio analisa a integridade dos registros financeiros; Raul responde pela segurança, privacidade e controle de acesso. Ambos podem cooperar e discordar, mas não ampliar permissões nem efetuar correções ou movimentações autônomas. As descrições de personalidade são propostas iniciais ajustáveis, não inferências sobre gênero ou aparência.

### Referência visual confirmada pelo usuário

A captura apresentada confirma o conceito de equipe com retratos individuais, cartões com nome, cargo, atribuições, ícones e frases próprias; chat coletivo com avatar, nome, horário e fala de cada agente; painel de progresso mostrando tarefas dos especialistas em andamento. Nilo é o contato principal, Dante é CTO e Helena é diretora financeira. Usar a direção visual como referência para AI-10.N e Fase 5.V, sem interpretar o recorte como design final aprovado ou importar retratos como assets de produção. O painel de progresso deve representar atividades reais e estados verificáveis, não simular trabalho inexistente nem expor raciocínio privado. Aplicar identidade personalizada e notificações conforme Personality Studio.

### Comportamento individual e coletivo

- Chat individual com especialistas ou chat coletivo coordenado pelo assistente principal. Avatares, vozes, nomes, personalidades, formalidade, humor, curiosidade, assertividade, empatia comportamental, iniciativa e cautela configuráveis. Personalidades não são emoções reais, não concedem permissões e não alteram fatos.
- Cada agente formula uma avaliação independente, fundamentada em dados e limitações. Debate, contestação e revisão cruzada inclusive contra superiores; sem unanimidade artificial, sem votação que sobreponha evidências. Registrar divergências relevantes, razões, alternativas e conclusão revisável. O usuário pode pedir segunda opinião, convocar reunião e escolher quais especialistas participam.
- Orquestração: planejar tarefas, selecionar apenas os especialistas necessários, delegar, receber resultados estruturados, validar proveniência, detectar conflitos e sintetizar. Limites de passos, profundidade, concorrência, tempo e custo; prevenção de loops, falhas em cascata e repetição de ferramentas. Cancelamento e retomada controlados. Mostrar ações e resultados verificáveis, não exigir exposição de raciocínio interno privado de modelos.
- Memória individual e coletiva com consentimento granular, relevância, validade, proveniência, edição, exclusão, revogação, isolamento e política de compartilhamento mínimo. Preferências não reescrevem fatos nem modificam limites de segurança. Histórico de conversa separado do livro financeiro. Não conservar conteúdo sensível em logs.
- Proatividade somente com autorização: alertas identificados por especialista, deduplicados, frequência configurável, pausa e cancelamento. Atividades em segundo plano dependem de infraestrutura real, sistema operacional, fonte disponível e consentimento; não prometer execução contínua. Monitorar compras, ofertas de jogos e assinaturas conforme os casos de uso originais.
- CTO coordena a operação técnica; Guardião revisa evidências e riscos. A autorização efetiva permanece fora dos modelos, em controles determinísticos, com escopos mínimos, autenticação e confirmação do usuário. Nenhum agente se concede privilégios, acessa dados de outro sem autorização, instala software, compra, paga, cancela ou investe por mera solicitação de outro agente.

### Plano incremental AI-01 a AI-12

| ID | Entrega | Aceite mínimo |
| --- | --- | --- |
| AI-01 | Registro de agentes, hierarquia e personalidades | IDs estáveis, catálogo versionado, funções e permissões explícitas; alteração de nome não amplia acesso |
| AI-02 | Contexto, memória e sessões | Separação individual/coletiva, consentimento, validade, revogação, edição, exclusão, isolamento; referências de contexto auditáveis |
| AI-03 | Planejador e roteador de tarefas | Perguntas naturais, ambiguidades, valores monetários e datas confirmados, decomposição em tarefas limitadas, nenhuma execução de texto não confiável |
| AI-04 | Ferramentas financeiras tipadas | Reutilizar motores INT existentes, validação de esquema, menor privilégio, evidências e datas; leitura separada de preparação de ações |
| AI-05 | NCIF Ultimate — colaboração e inteligência estratégica coletiva | [Especificação única e sequência de 24 gates](AI_COLLABORATIVE_INTELLIGENCE_FABRIC.md), incluindo mensagens internas, negociação, conselhos, investigação, pareceres independentes, argumentos, estratégias concorrentes, contrafactuais, revisão e governança. AI-05.1A/B/C, AI-05.2A/B/C, AI-05.3A/B/C e AI-05.4A/B/C/D implementados em laboratório; próximo AI-05.4E. |
| AI-06 | Guardião e verificação de respostas | Política fora do modelo, confirmação humana, validação de números e fontes, injeção de prompt, escalada de privilégio e vazamentos testados |
| AI-07 | Camada de modelos substituíveis | Adaptador local/remoto com consentimento específico, limites de custo e latência, resposta incremental, cancelamento, fallback local; sem chaves no app ou logs |
| AI-08 | Documentos e imagens | PDF, comprovantes, faturas e imagens, extração local quando viável, revisão de campos, conteúdo tratado como não confiável, sem lançamento automático |
| AI-09 | Pesquisa e inteligência de compras | Fontes e data de coleta, loja/vendedor separados, preço final, ofertas verificáveis, cupons, comparação de jogos e assinaturas; sem garantia de preço futuro |
| AI-10 | Chat avançado e multimodal | Conversas individuais/coletivas, histórico, seleção de agente, texto, voz quando suportada, relatórios e gráficos vinculados a evidências; modos Instant, Thinking, Deep Research e Private com capacidades reais claramente indicadas |
| AI-11 | Professor financeiro e Academy avançada | Trilhas adaptativas, provas, discursivas com rubricas e revisão, questões inéditas validadas, estudos de caso, simulados, projetos e competências; XP por aprendizado, não gasto |
| AI-12 | Homologação integrada e privacidade | Testes unitários, integração, adversariais, qualidade conversacional, precisão financeira, discordância, isolamento, consumo, latência e custo; QA Android físico e gates de produção separados |

### AI-01.P / AI-10.P — Assistente ultra personalizável (Negresco Personality Studio)

**Requisito de produto reafirmado pelo usuário em 30/11/2026.** A visão original da equipe inclui nomes, funções, descrições, cores, ícones, retratos, frases, roupas e expressões próprias. A documentação original também prevê perfis de voz e traços configuráveis. As opções abaixo detalham a expansão proposta, não significam que todas estavam especificadas originalmente nem que estejam implementadas.

| Dimensão | Configuração planejada |
| --- | --- |
| Identidade | Nome exibido, apelido, pronomes de tratamento, avatar, aparência, roupa, expressões e cor temática; IDs, cargos e permissões independentes |
| Personalidade | Formalidade, humor, deboche, assertividade, empatia comportamental, criatividade, curiosidade, energia, paciência e iniciativa; controles graduais, presets e perfil customizado |
| Comunicação | Idioma, variante regional, gírias, palavrões quando adequados, emojis, tamanho e estrutura das respostas, explicação simples/técnica, correção de português e forma de discordar |
| Voz | Voz disponível e licenciada, ritmo, pausas, entonação e intensidade quando suportados; alternativa textual sempre disponível; sem imitação de pessoas sem autorização |
| Comportamento | Preferências para conselhos, lembretes, perguntas de esclarecimento, crítica construtiva, ensino, proatividade, frequência e momentos de silêncio; nunca concordar apenas para agradar |
| Memória | O que lembrar, por quanto tempo, quais agentes podem consultar, edição, revogação e exclusão; preferências por agente e compartilhamento opt-in |
| Aparência do chat | Temas, cores, fontes acessíveis, densidade, bolhas, fundos, animações, avatares, apresentação das respostas e reuniões; design final na Fase 5.V |
| Experiência | Presets como profissional, descontraído, carioca, professor, direto e personalizado; configuração individual ou global, prévia com exemplos fictícios, restauração de padrão |

#### AI-01.P.1 / AI-10.P.1 — Identidade e apresentação coordenadas por gênero

Requisito explicitado pelo usuário: quando escolher apresentação feminina, o assistente passa a apresentar voz feminina, linguagem e autorreferências no feminino e expressão de personalidade coerente com a personagem configurada; quando escolher masculina, aplicar a apresentação correspondente. Oferecer também apresentação neutra e customizada como alternativas opcionais. Trata-se de uma identidade de personagem digital, não sexo biológico.

- A mudança deve ser atômica no perfil efetivo: gênero de apresentação, nome sugerido (sem sobrescrever nome escolhido manualmente sem confirmação), pronomes/autorreferência, conjunto de avatares, voz padrão compatível, estilo linguístico e camada expressiva da personagem. Preservar a identidade interna estável, cargo, histórico, memória autorizada, preferências, permissões e cálculos.
- Aplicar a apresentação escolhida independentemente dos controles de humor, deboche, formalidade, assertividade, empatia comportamental e criatividade: uma personagem feminina pode ser firme, brincalhona, técnica ou séria, assim como uma masculina. Não associar competência, autoridade, submissão, agressividade ou capacidade de raciocínio a gênero. Permitir ajustes individuais de expressividade e estilo sem perder a coerência da identidade selecionada.
- Selecionar voz feminina/masculina quando houver voz compatível disponível e licenciada. Caso indisponível, informar a limitação e oferecer outra voz da mesma apresentação ou texto, sem substituir silenciosamente por uma voz incompatível. A voz customizada pode ser escolhida explicitamente pelo usuário; não prometer sotaques ou síntese que o provedor não suporta.
- Prévia em texto e, futuramente, áudio; atualização consistente na conversa individual/coletiva e notificações, sem reescrever mensagens antigas. Configuração individual por agente ou global, com precedência explícita e exceções conscientes.
- Aceite: testar transições feminina/masculina/neutra/customizada, preservar traços personalizados e dados financeiros, validar gramática de autorreferência em português, perfil de voz indisponível, alterações simultâneas, restauração de padrão e isolamento entre agentes. A implementação de voz real depende de AI-07/AI-10 e da homologação do provedor.

Implementação incremental: AI-01.P define esquema tipado, limites dos valores, versionamento e precedência (preferência por conversa > por agente > global > padrão, sempre subordinada a segurança e consentimento). AI-10.P implementa controles de edição, prévia, seleção de presets e integração com apresentação; persistência cifrada, voz e assets dependem dos respectivos gates. Permitir desativar personalizações sem apagar o histórico financeiro. Preferências de estilo nunca alteram cálculos, fatos, permissões, consentimento ou exigências de confirmação. Não enviar perfil ou dados pessoais a provedor externo sem autorização. Testar combinações conflitantes, valores inválidos, restauração, isolamento entre agentes, acessibilidade e invariância de resultados financeiros sob mudanças de personalidade. Nenhum APK autorizado.

### AI-10.N / INT-14.N — Identidade do agente nas mensagens e notificações

**Requisito explícito do usuário, 30/11/2026:** o nome e a foto/avatar da IA que está falando devem aparecer nas mensagens do chat e nas notificações. Preservar integralmente o Personality Studio (AI-01.P, AI-01.P.1, AI-10.P, AI-10.P.1), inclusive voz e expressão coordenadas com a identidade escolhida, personalização individual/global e traços independentes do gênero.

- Toda mensagem de agente recebe identificador interno estável de autoria e versão do perfil de apresentação; nome exibido, foto/avatar e cargo associados ao emissor real. Em chat coletivo, identificar cada fala individualmente, inclusive respostas, divergências e sínteses; distinguir claramente a autoria da síntese e contribuições dos especialistas. Na conversa individual, mostrar a identidade também no cabeçalho. Não atribuir mensagens automáticas do sistema a um agente que não participou.
- Cada notificação de especialista deve mostrar nome da IA como remetente/título, sua foto/avatar quando a superfície Android suportar, cargo/contexto quando houver espaço, texto e ação pertinente. Preservar o ícone obrigatório do aplicativo conforme regras da plataforma. Exemplo fictício: Michelle — Assinaturas: “Sua assinatura pode renovar em 5 dias. Confira os detalhes.” Flávio — Guardião: “Encontrei uma divergência que precisa de revisão.” Não alegar fraude ou cobrança confirmada sem evidência.
- Ao tocar, abrir a conversa ou detalhe correspondente ao evento, mediante sessão autorizada e autenticação quando exigida. IDs de roteamento validados; nenhuma ação financeira por toque simples em uma notificação. O nome e avatar devem vir do catálogo validado, não de texto fornecido por modelo ou fonte externa. Não confundir notificação recebida com evento bancário verificado.
- Alterar nome, foto, gênero de apresentação ou voz reflete nas novas mensagens e notificações; preservar a autoria histórica e o contexto original, com indicação de perfil anterior quando necessário. O usuário pode editar foto/avatar, escolher opção padrão ou remover foto customizada. Fallback local com iniciais ou símbolo de agente quando o avatar estiver indisponível. Não incluir imagem remota não autorizada.
- Preferências por agente e categoria: ativar/desativar alertas não obrigatórios, frequência, horários silenciosos, som/vibração quando suportados e privacidade da tela bloqueada. Por padrão, ocultar valores e detalhes financeiros sensíveis em superfícies públicas; permitir prévia somente por opção expressa. Distinguir avisos de segurança obrigatórios da personalização de alertas; não enfraquecer controles existentes.
- Integrar a apresentação em AI-10.N e geração/deduplicação/entrega em INT-14.N e Fase 4, conforme disponibilidade de execução local ou push autorizado. Não prometer notificações contínuas sem infraestrutura e permissões.
- Aceite: testar autoria e avatar corretos em conversas com vários agentes, atualização de identidade, perfil ausente, fallback, mensagens de sistema, isolamento, deduplicação, silêncio e consentimento, privacidade na tela bloqueada, navegação autenticada e Android físico. A apresentação efetiva de fotos, tamanho, truncamento e agrupamento depende da versão do Android, configurações e superfície de notificação.

### Critérios de experiência e dependências

Experiência conversacional semelhante à de um assistente generalista, especializada em finanças. Não prometer equivalência a ChatGPT: qualidade depende do modelo, ferramentas, fontes e testes. Modos de esforço são políticas de orçamento de execução e profundidade, não nomes de modelos garantidos. Modo Private deve bloquear saída de dados para provedores externos. Voz, pesquisa web, documentos, notificações e integrações dependem de capacidades reais e consentimento, não apenas de telas de demonstração.

A implementação inicial permanece offline, com fixtures sintéticas. A etapa de identidade visual Fase 5.V continua separada e inclui posteriormente avatares e apresentação dos agentes, mediante aprovação do usuário. Nenhum APK de instalação até solicitação explícita.

### AI-01.P.2 / AI-10.P.2 — Expressão dinâmica e realismo contextual

Por solicitação de 01/12/2026, a personalidade dos 17 especialistas terá variação contextual e temporal de humor, energia, serenidade, entusiasmo, foco e expressividade, com personalização global/individual, continuidade consentida, modo estável e recuperação de tom. Especificação e critérios: [Dynamic Personality & Expression Engine — Ultimate](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md). Simulação expressiva não implica emoção real; fatos, recomendações fundamentadas, permissões, segurança e autonomia do usuário não mudam. Integração coletiva em AI-05.3B/AI-05.6C e benchmark AI-05.7B. Preservar a sequência NCIF; próximo gate AI-05.4E.

### AI-01.P.3 / AI-10.P.3 — Vida cotidiana ficcional dos agentes

Requisito adicional de 01/12/2026: [Virtual Character Life Simulation](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#7-virtual-character-life-simulation--vida-cotidiana-ficcional) permite simular despertar, rotina, hobbies, contratempos e relacionamentos entre personagens fictícios, com continuidade causal e efeito gradual na expressão. Modo opcional identificado como ficção, sem vida ou sentimentos reais, sem atividades inventadas no painel profissional e sem impacto em cálculos, decisões ou permissões. Preservar a sequência NCIF; próximo gate AI-05.4E.

### AI-01.P.4 / AI-10.P.4 — Mundo social ficcional

Ampliação de 01/12/2026: [Virtual Social World](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#8-virtual-social-world--relações-e-dificuldades-humanas-ficcionais) inclui relações entre os próprios 17 especialistas adultos fictícios, amizades, romances recíprocos opcionais, dificuldades cotidianas, conflitos, reparação, afastamento e continuidade. Separação estrita de evidências, trabalho e permissões; sem vínculos românticos com usuário ou mecanismos de dependência. AI-05.1C implementada em laboratório; próximo gate AI-05.4E.

### AI-05 — Conselho de evolução institucional

Requisito adicional de 01/12/2026: [Institutional Evolution Council](AI_COLLABORATIVE_INTELLIGENCE_FABRIC.md#16-institutional-evolution-council--objetivos-competências-e-melhoria-contínua) vincula reuniões a objetivos, critérios de sucesso, responsáveis, propostas de regras internas, capacitação dos especialistas, experimentos e avaliações reproduzíveis. A melhoria deve ser demonstrada, não presumida; propostas não alteram permissões, código, modelo ou política sem processo autorizado. Entregas integradas aos 24 gates existentes, com AI-05.4E como próxima implementação.
