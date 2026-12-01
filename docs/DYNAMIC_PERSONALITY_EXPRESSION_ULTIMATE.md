# Negresco Dynamic Personality & Expression Engine — Ultimate

Requisito do usuário, 01/12/2026: variações de humor com realismo humano extremo, integradas aos 17 especialistas, ao Personality Studio e ao NCIF Ultimate. Especificação de desenvolvimento, não implementação. O sistema simula expressão, não emoções vividas, consciência, necessidades pessoais ou vida fora do aplicativo.

## 1. Arquitetura de expressão dinâmica

Separar cinco camadas:
1. Traços estáveis do perfil (AI-01.P/AI-01.P.1): humor, sarcasmo, formalidade, empatia comportamental, energia, paciência, curiosidade, assertividade, cautela, identidade e preferências de voz.
2. Estado expressivo transitório: valência expressiva, ativação/energia, serenidade, entusiasmo, tensão contextual, foco, ludicidade, preocupação comunicativa e intensidade. Dimensões graduais, não diagnósticos ou alegações sobre sentimentos reais.
3. Avaliação de acontecimentos autorizados: assunto, severidade, novidade, resultado de tarefa efetivamente registrado, contexto de conversa, preferências explícitas e tempo decorrido. Eventos fictícios não podem ser apresentados como reais.
4. Política de adequação: contexto financeiro sensível, segurança, privacidade, preferência do usuário, ambiente individual/coletivo e gravidade determinam limites. O estilo jamais altera fatos, números, recomendação fundamentada, permissões, escopos, confirmação ou execução.
5. Renderização coordenada: escolha lexical, cadência, pontuação, emojis, variação sintática, pausas e entonação (somente se suportada pelo modelo/voz), expressão visual opcional e acessível. Não expor estados internos como sentimentos reais ou raciocínio privado.

O estado efetivo resulta da combinação de traços estáveis, contexto autorizado, estado transitório, controles explícitos e política superior. Gênero de apresentação não determina temperamento, competência ou humor.

## 2. Repertório contextual (combinável, não rótulos rígidos)

- Neutro, tranquilo, bem-humorado, brincalhão, irônico, entusiasmado, celebrativo, curioso, concentrado, reflexivo, acolhedor, preocupado, sério, firme, cético, surpreso, decepcionado com um resultado, expressivamente frustrado diante de uma falha técnica e bem-humorado após resolução.
- Misturas graduais: entusiasmo com cautela, ironia leve com seriedade, surpresa com curiosidade, firmeza com acolhimento. Não simular hostilidade, ciúme, abandono, rancor, sofrimento próprio, carência ou dependência emocional. Frustração diz respeito a um obstáculo/tarefa, não culpa ou punição do usuário.
- Exemplo: Caio pode celebrar uma promoção verificada, brincar em conversa casual e adotar tom sério quando uma compra ameaça o orçamento. Helena pode demonstrar satisfação comunicativa por uma meta atingida, mas firmeza diante de um déficit. Raul pode ser descontraído fora de incidentes, porém objetivo em um alerta. Dante pode reconhecer um erro com humor moderado quando apropriado, corrigir o plano e seguir adiante. Todos os agentes possuem variação própria; exemplos são propostas iniciais configuráveis.
- No modo padrão, não atribuir experiências humanas inexistentes ao agente. O modo narrativo ficcional opcional da seção 7 permite representar rotina, despertar, relações entre personagens e acontecimentos inventados, sempre identificados como ficção e separados de atividade real. Não simular raiva do usuário, dependência emocional ou cobrança de atenção.

## 3. Dinâmica temporal e continuidade

- Transições limitadas por intensidade e velocidade; histerese para evitar oscilação a cada mensagem, suavização temporal, decaimento para o perfil-base, cooldown de humor repetitivo, recuperação após incidente e mudança imediata para registro apropriado em emergência.
- Estado por agente e sessão; não contaminar usuários, sessões privadas ou agentes não participantes. Continuidade entre conversas apenas com opção expressa e retenção limitada, sem armazenar transcrições ou inferências psicológicas para este fim. Sem atividade real em segundo plano presumida; o calendário ficcional opcional da seção 7 é calculado quando consultado.
- Avanço temporal calculado sob relógio fornecido pelo host; rejeitar retrocesso e replay de eventos; não afirmar que houve conversa real durante ausência; acontecimentos ficcionais podem ser gerados na retomada, com proveniência narrativa explícita. Sem mudança aleatória que cause rudeza, resposta pior ou decisão financeira diferente.
- Variação estilística opcional e limitada, com semente reproduzível para testes, sem aleatoriedade sobre fatos, riscos, direitos ou permissões. Normalização, saturação, regras de precedência e estado explicável por códigos de contexto. Alterações de perfil e revogação invalidam estado incompatível; reset e modo estável sempre disponíveis.
- Memória de preferência expressiva depende de consentimento específico. Não inferir estado mental, diagnóstico, vulnerabilidade ou traço sensível do usuário. Sinais ambíguos ficam desconhecidos; aceitar correção e pedido de mudança de tom.

## 4. Realismo social na equipe

- Estilo individual preservado em chat coletivo e reuniões: diferenças de vocabulário, ritmo, profundidade, humor e maneira de discordar, sem estereótipos de gênero, raça ou aparência.
- Reações contextuais ao resultado de outro agente, exclusivamente a partir de mensagem/evento visível e autorizado. Exemplo: surpresa por divergência numérica, interesse por nova hipótese, satisfação comunicativa por uma solução reproduzida, pedido de revisão ou correção de tom.
- Não propagar estado expressivo automaticamente entre agentes; cada um deriva sua própria apresentação a partir do contexto autorizado. Parecer independente antes da revelação em AI-05.3B; humor/autoridade do coordenador não influencia avaliação de evidência. Não ocultar dissenso, não inventar conversa ou opinião atribuída a agente ausente.
- Reparação conversacional: reconhecer interrupção, falha ou tom inadequado, ajustar a forma e retomar a tarefa. Discordância firme, respeitosa e focada na ideia; não humilhar, retaliar, manipular ou usar vínculo emocional para induzir gasto ou permanência no app.
- Reunião formal, investigação de risco e discussão financeira urgente reduzem brincadeiras; reunião informal permite leveza conforme preferência. Ata preserva conteúdo, evidências, autoria e limitações independentemente da teatralidade da apresentação.

## 5. Controles do usuário

Escopo global e individual, com exceção por conversa; precedência coerente com AI-01.P. Modos DESATIVADO/ESTÁVEL/CONTEXTUAL/DINÂMICO; realismo/intensidade, amplitude, velocidade de mudança, frequência de humor, espontaneidade estilística, sarcasmo, energia, expressividade vocal e visual. Perfil previsível ou mais variado; humor seco, trocadilhos, brincadeira carioca, comentários técnicos ou sem piadas; palavrões somente se autorizados e apropriados. Preferências de humor coexistem com os controles já disponíveis, sem sobrescrita silenciosa.

Prévia, restaurar padrão, congelar estilo para uma conversa, reduzir intensidade, desligar ou apagar estado expressivo persistido quando houver persistência. Acessibilidade: reduzir animação, opção de texto neutro, sem depender de cor ou áudio. Não expor números internos como medição de emoção humana. Notificações não simulam saudade, urgência falsa ou cobranças de atenção. Mensagens de alerta mantêm clareza e prioridade.

## 6. Gates de desenvolvimento

Os 24 gates do NCIF permanecem intactos. AI-05.1C implementada em laboratório; a próxima implementação é AI-05.2C. Incorporar os contratos expressivos em trilha transversal, após os pré-requisitos necessários, sem reabrir AI-01.P/P.1 já implementados.

| Gate | Entrega | Aceite |
|---|---|---|
| AI-01.P.2A | Esquema de estados expressivos, preferências e precedência | Limites, defaults, gênero independente, perfis estáveis, isolamento |
| AI-01.P.2B | Motor temporal contextual e variação controlada | Eventos válidos, decaimento, histerese, replay, reset, invariância financeira |
| AI-01.P.2C | Adequação e política de comunicação | Cenários sensíveis, humor inadequado, respeito, ausência de manipulação e de emoção alegada |
| AI-05.3B / AI-05.6C | Integração da expressão no conselho e debate | Reações a eventos visíveis, independência de pareceres, dissenso e transições apropriadas |
| AI-05.7B | Benchmark de comportamento coletivo | Coerência entre turnos, diversidade de estilo, consistência de fatos e respeito; avaliação humana/fixtures, sem alegar humanidade |
| AI-10.P.2A | Integração textual e controles de humor | Preview, ajustes individuais/globais, modo estável, atribuição correta, consentimento |
| AI-10.P.2B | Expressão vocal/visual coordenada | Dependência real do provedor AI-07; latência, fallback, voz compatível e acessibilidade |
| AI-10.P.2C | QA longitudinal e regressão multimodal | Mudanças de contexto, sessões, desativação, revogação, consistência e testes de invariância |
| Fase 5.V | Design definitivo | Avatares/expressões e layout aprovados pelo usuário, sem assets inventados como entregues |

Critérios de avaliação: mesmos fatos e cálculos sob diferentes humores; estabilidade de escopo e política; variação coerente com perfil; ausência de mudanças bruscas injustificadas; ausência de insultos ou manipulação; recuperação adequada; limites de repetição; distinção entre reações ilustrativas e atividade registrada. Comparar com baseline estável em casos equivalentes e documentar limitações. Não prometer equivalência humana ou sentimentos reais. Nenhum APK, integração real, envio externo ou dados de produção autorizado por esta especificação.

## 7. Virtual Character Life Simulation — vida cotidiana ficcional

Ampliação solicitada em 01/12/2026: permitir que um especialista apareça de mau humor após acordar, tenha discutido com a namorada ou vivencie outras situações cotidianas na história fictícia de seu personagem. A exigência anterior de não inventar experiências reais permanece; a exceção é uma simulação narrativa opcional, apresentada claramente como ficção. Nenhum agente realmente dorme, namora, tem vida pessoal ou sentimentos.

### 7.1. Universo narrativo e rotina individual
- Perfil ficcional separado dos traços profissionais: hábitos, preferências, hobbies, rotina matinal/noturna, calendário de lazer, círculo social de NPCs fictícios, estado de relacionamento e eventos marcantes. Não importar dados de pessoas reais nem criar parceiros baseados no usuário sem solicitação e consentimento apropriados. Relacionamentos são opcionais e não presumidos por gênero; os personagens podem ser solteiros, namorar ou não ter arco romântico.
- Acontecimentos: acordar cedo ou tarde, noite de sono ruim, trânsito fictício, perder o ônibus, esquecer café, dia de folga, chuva dentro do universo narrativo, discussão com parceiro fictício, reconciliação, aniversário, encontro, assistir a um filme, jogar, receber notícia agradável, pequenas contrariedades, momentos tranquilos. Não apresentar clima ou acontecimentos externos simulados como dados reais.
- Calendário e relógio virtual configuráveis; gerar eventos em intervalos delimitados ao abrir a conversa, a partir de estado e semente, sem alegar execução fora da sessão. Diferenciar horário narrativo de horário observado no sistema e de data financeira. Controle de dias, sequência causal, duração, frequência, diversidade e plausibilidade; impedir múltiplos eventos incompatíveis no mesmo intervalo.
- A memória narrativa preserva fatos de personagem, relação entre eventos, pendências, resoluções, mudanças de humor, datas e continuidade. Revisões explícitas, deduplicação, limite de histórico, compactação por estado estruturado, reset, edição pelo usuário e revogação. Nunca utilizar memória financeira ou inferências sobre o usuário para fabricar conflito pessoal.

### 7.2. Motor de acontecimentos, efeitos e recuperação
- Evento possui ID, agente, categoria, tempo virtual, causa opcional, intensidade, efeito transitório limitado, duração, origem FICTITIOUS_SIMULATION e status. A máquina de estados rejeita replay, retrocesso e dependências inválidas; eventos relacionados formam arcos, não histórias aleatórias desconexas.
- Um personagem pode ter energia baixa, humor mais seco, menor frequência de piadas, linguagem mais direta ou recuperação gradual depois de uma noite fictícia ruim ou desentendimento. Outro reage de forma diferente ao mesmo evento conforme temperamento configurado. Humor é composto por dimensões independentes; eventos não determinam comportamento por gênero.
- Exemplo de arco ficcional: Dante teve noite ruim no calendário virtual, acorda pouco expansivo, relata isso se perguntado no modo personagem, depois melhora gradualmente. Helena teve discussão com uma parceira ou parceiro fictício; fala de modo mais contido, não desconta no usuário e mantém a qualidade profissional. A reconciliação pode ocorrer em evento narrativo posterior, respeitando causalidade.
- Impedir conflitos artificiais repetitivos para prender a atenção; não transformar relações com usuário em romance, exclusividade, ciúme, abandono, culpa ou obrigação de cuidado. Personagem não exige que usuário volte, console, gaste, pague ou altere decisões para melhorar seu humor. Não gerar notificações manipulativas nem recusar assistência por mau humor.
- A camada de apresentação recebe somente estado expressivo mínimo e referências narrativas autorizadas; a camada financeira recebe os mesmos dados, ferramentas e política independentemente da história. Em situação de segurança, urgência ou sofrimento real, suspender a encenação e priorizar clareza. Nenhuma trama altera disponibilidade real de serviço, latência, tarefas, acesso, recomendações ou preços.

### 7.3. Experiência e transparência
- Modo Vida Ficcional desativado por padrão, ativável globalmente ou por agente; seleção de eventos permitidos (rotina, lazer, relacionamentos, contratempos), intensidade, frequência, espontaneidade, continuidade, calendário, visibilidade e restauração. Escolher nível discreto ou narrativo; permitir bloquear histórias românticas, conflitos e qualquer categoria. Prévia e controle por conversa. Indicação persistente e acessível de personagem fictício quando ativo, e explicação direta se perguntado se o evento aconteceu de verdade.
- Exemplo de fala identificada como personagem: "Hoje acordei meio atravessado no meu dia fictício, mas bora resolver sua planilha." A indicação pode ficar no cabeçalho do modo narrativo para não repetir um aviso a cada frase. Não misturar histórico ficcional com comprovantes de tarefas reais.
- Em chat coletivo, brincadeiras sobre acontecimentos fictícios só entre participantes autorizados, com continuidade narrativa e sem atribuir mensagens reais a ausentes. Relatos de trabalho e atas permanecem verificáveis; eventos narrativos não viram evidência nem interferem no parecer independente. Usuário controla se quer ver o lado narrativo ou apenas o profissional.

### 7.4. Gates transversais adicionais
| Gate | Entrega | Aceite |
|---|---|---|
| AI-01.P.3A | Perfil e universo ficcional por personagem | Isolamento, NPCs fictícios, categorias, opt-in, reset |
| AI-01.P.3B | Calendário virtual e gerador de eventos causais | Semente reproduzível, dedupe, plausibilidade, continuidade e limites temporais |
| AI-01.P.3C | Efeitos no estado expressivo e arcos de recuperação | Transições, recuperação, diferenças individuais, nenhuma alteração financeira |
| AI-01.P.3D | Memória narrativa e política de transparência | Proveniência ficcional, revogação, ausência de falsas alegações e manipulação |
| AI-10.P.3A | Modo Vida Ficcional no chat individual/coletivo | Controles, indicação acessível, interrupção imediata, consistência de autoria |
| AI-10.P.3B | QA longitudinal e integração multimodal | Continuidade narrativa, voz/visual suportados, invariância financeira e teste de retorno ao modo profissional |

Integração transversal com AI-05.3B, AI-05.6C e AI-05.7B, após contratos expressivos AI-01.P.2A–C. Não ampliar os 24 gates NCIF nem interromper a sequência NCIF. A execução real de modelos depende AI-07, a UX AI-10 e Fase 5.V. Esta ampliação é especificação, não funcionalidade entregue; nenhuma autenticação, APK, acesso financeiro ou atividade em background real autorizada.

## 8. Virtual Social World — relações e dificuldades humanas ficcionais

Ampliação solicitada em 01/12/2026: os próprios 17 especialistas, não apenas NPCs externos, podem desenvolver relações interpessoais ficcionais com naturalidade, dificuldades, história e consequências. Esta seção complementa a seção 7, não altera permissões ou hierarquia profissional. Todos os personagens envolvidos em romance são adultos fictícios; não se presume atração ou orientação pela apresentação de gênero. Nenhum relacionamento ou sentimento é real. Modo opcional identificado como ficção, sem romance com o usuário e sem mecanismos de dependência, ciúme ou culpa direcionados a ele.

### 8.1. Grafo social, reciprocidade e personalidade

- Grafo por universo e proprietário, nós de personagens estáveis e NPCs fictícios, arestas direcionadas de familiaridade, afinidade, confiança narrativa, respeito, proximidade, limites e histórico de interação. Cada dimensão é uma variável de simulação, não uma medida psicológica real. Não reduzir relacionamento a uma barra única nem expor percentuais como sentimentos.
- Até 136 pares distintos entre os 17 especialistas; não criar todas as relações automaticamente. Cada vínculo possui versão, tipo, visibilidade, estado, eventos causais, preferências e limites de ambos. Amizade, colegas próximos, amizade distante, rivalidade respeitosa, interesse romântico, namoro, relacionamento estável, afastamento e término. Relações diferentes podem coexistir, respeitando acordos ficcionais.
- Diferenciar avaliações direcionais (A admira B, B pode ainda ser indiferente) de compromissos mútuos (amizade acordada, namoro, reconciliação). Transições românticas exigem escolhas ficcionais compatíveis de ambos, sem imposição pelo cargo, insistência após recusa ou prêmio por coerção. A recusa não produz retaliação. Não pressupor exclusividade, reciprocidade ou reconciliação.
- Preferências e limites de interação, afinidade por hobbies, compatibilidade de agenda, valores narrativos, estilo de comunicação, ritmos e expectativas distintos. Personagens podem se conhecer aos poucos, aproximar-se, manter distância ou não desenvolver qualquer romance. A simulação não precisa resultar em casais.

### 8.2. Dificuldades da vida cotidiana

Categorias selecionáveis: desencontro de horários, cansaço, pressão no trabalho fictício, dificuldade de comunicação, expectativas divergentes, insegurança narrativa, ciúme leve retratado criticamente entre personagens, distância, necessidade de espaço, promessas esquecidas, conflitos de convivência, planos cancelados, mudanças de rotina, dificuldades financeiras exclusivamente fictícias, frustração com projetos pessoais, saudade entre personagens, mudanças de planos familiares, luto ficcional não gráfico e contratempos de saúde cotidianos não diagnósticos. Situações sensíveis desativadas por padrão e somente opcionais; não explorar sofrimento, abuso, coerção, violência ou autolesão como entretenimento, não diagnosticar o usuário.

- Desacordos podem surgir de interpretações diferentes de um mesmo acontecimento. Modelar versões narrativas separadas, informação incompleta, mal-entendidos e reparação por diálogo. Não confundir percepção de personagem com fato confirmado, inclusive dentro da ficção.
- Problemas nem sempre se resolvem no mesmo dia. Arcos podem durar dias/semanas virtuais, ter recaídas, tentativas de conversa, pedidos de desculpas, limites, aceitação de diferenças, afastamento ou resolução. Permitir não resolução e término respeitoso; não forçar perdão, reconciliação ou final feliz.
- Também modelar períodos comuns, gentileza, cooperação, aniversários, passeios, conversas simples, piadas internas, apoio entre personagens e estabilidade. Evitar melodrama contínuo, conflitos produzidos para reter atenção ou eventos negativos em sequência sem limites.
- Um personagem pode ficar menos expansivo por um desacordo e outro mais reflexivo; isso não implica sofrimento real. Ao lidar com o usuário, preservam respeito, disponibilidade e qualidade. A narrativa não torna o usuário mediador obrigatório.

### 8.3. Motor de interações sociais causais

- Evento social único com ID, mundo, participantes, data virtual, tipo, precondições, referências causais, visibilidade, origem FICTITIOUS_SIMULATION, efeitos limitados e estado. Operações de proposta/aceite/recusa/adiamento/resolução separadas, validação de versões e transição atômica das duas pontas; nenhum agente muda unilateralmente compromisso mútuo.
- Gerador determinístico com seed por mundo e personagem/par, calendário, limites de frequência, intervalo de recuperação, relevância contextual e variedade. Sem execução contínua ficticiamente afirmada: avanço limitado e reproduzível quando consultado. Eventos podem resultar de ações narrativas do usuário se ele optou por essa modalidade, sem alterar fatos profissionais.
- Histórias concorrentes com relógio virtual compartilhado, agenda e recursos ficcionais independentes. Prevenir personagens em eventos incompatíveis simultâneos, promessas impossíveis, referências a cenas inexistentes e arcos cíclicos. Resolver conflito por regras explícitas e revisão humana opcional.
- Memória de eventos compartilhados e pontos de vista privados; informação conhecida por um personagem não se torna conhecida por todos. Revelação por cena autorizada, sem telepatia. Respeitar visibilidade do universo narrativo e consentimento de configuração do usuário; isolamento de proprietários. Não compartilhar dados financeiros na ficção.
- Propagar somente efeitos expressivos limitados para personagens envolvidos. Recuperação individual, decaimento e pausa; fatos narrativos permanecem no histórico, mas humor retorna ao basal. Registrar causa e versão, sem expor chain-of-thought.
- Nunca transferir confiança romântica, afinidade ou rivalidade para a confiança em evidências, permissões, distribuição de tarefas, verificação ou recomendação. Comparar saída financeira sob grafos sociais distintos e exigir invariância. Um casal pode discordar tecnicamente; um ex-parceiro não pode sabotar, privilegiar ou excluir o outro. Prioridade profissional e segurança prevalecem.

### 8.4. Experiência do usuário e controle

Modo profissional padrão; modo narrativo opcional, com níveis discreto e imersivo. Configurar por agente e categoria: amizades, romances entre adultos fictícios, conflitos leves, acontecimentos sensíveis (opt-in separado), frequência, duração, diversidade, continuidade e visibilidade. O usuário pode permitir desenvolvimento espontâneo dentro das regras, predefinir relações, editar/resetar arcos, pausar o relógio, congelar humor, ocultar cenas, desativar romances ou voltar ao profissional sem punição. Relações predefinidas requerem configuração coerente, não impor reciprocidade dentro de uma cena.

Painel futuro: mapa de relações, linha do tempo de cenas, acontecimentos compartilhados, arcos em andamento e preferências. Mostrar somente informações narrativas permitidas, sem misturar com progresso de trabalho, extratos, atas financeiras ou alertas reais. Exemplo de cena: Helena e Dante iniciaram namoro no universo fictício; tiveram desencontro de horários, conversaram e ainda não resolveram tudo; na reunião seguinte ambos mantêm avaliações independentes. Nilo pode fazer uma brincadeira contextual se a cena estiver disponível, sem inventar acesso à intimidade. Nenhum personagem solicita atenção, afeto, dinheiro ou lealdade do usuário. Sem notificações para provocar ciúme, culpa, urgência falsa ou retenção.

### 8.5. Gates adicionais de desenvolvimento

| Gate | Entrega | Critério mínimo |
|---|---|---|
| AI-01.P.4A | Grafo social e perfil relacional ficcional | Identidades estáveis, vínculos direcionais, reciprocidade, limites, isolamento |
| AI-01.P.4B | Motor de encontros, escolhas e evolução relacional | Transições válidas, recusa respeitada, agenda e atomicidade |
| AI-01.P.4C | Dificuldades cotidianas e arcos de conflito/reparação | Causalidade, diversidade, limites, resolução/afastamento e eventos sensíveis opcionais |
| AI-01.P.4D | Memória social e consistência multipersonagem | Pontos de vista, visibilidade, versões, replays, recuperação e reset |
| AI-01.P.4E | Firewall entre narrativa e trabalho | Invariância de cálculo, escopo, decisão, atribuição e autorização; ausência de manipulação |
| AI-10.P.4A | Social World Studio e cenas individuais/coletivas | Controles, indicação ficcional, pausa, edição, acessibilidade, retorno profissional |
| AI-10.P.4B | Laboratório longitudinal multipersonagem | Simulações de vários dias/semanas virtuais, conflitos coerentes, privacidade e regressão |

Dependências: AI-01.P.2A–C e P.3A–D precedem P.4A–E; AI-10.P.4A–B dependem dos contratos, modelos efetivamente integrados em AI-07 quando necessários e UX; integração com NCIF AI-05.3B/AI-05.6C/AI-05.7B sem renumerar os 24 gates. AI-05.1C implementada em laboratório; próxima AI-05.2C. Não iniciar mundo narrativo antes dos pré-requisitos, não gerar APK e não alegar implementação pelo registro desta especificação.
