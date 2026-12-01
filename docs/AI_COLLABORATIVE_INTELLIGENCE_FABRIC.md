# AI-05 — Negresco Collaborative Intelligence Fabric (NCIF)

Status: expansão de arquitetura solicitada em 01/12/2026. Design incremental, não funcionalidade entregue. Depende de AI-01–04, AI-06/07 e gates de autenticação, armazenamento e integração. Não autoriza APK, merge, acesso bancário, novas permissões, envio externo ou ações financeiras.

## 1. Modelo de colaboração
Os 17 personagens conservam seus IDs, cargos, personalidade, identidade e escopos. Nilo recebe objetivos e apresenta resultados; Dante coordena tarefas e revisões, mas não impõe conclusões. Raul atua sobre segurança e privacidade, Otávio sobre evidências financeiras; nenhum deles pode ignorar política determinística. Especialistas com capacidades planejadas não recebem escopos novos pela comunicação. A perspectiva de cada agente é uma avaliação técnica, não emoção, consciência ou pessoa independente.

## 2. Topologia e canais
- Conversa direta, equipe selecionada, grupos temáticos, reunião extraordinária, conselho financeiro e sessão de segunda opinião. Usuário escolhe integrantes, propósito, prazo, nível de detalhe e autorizações.
- Sessão -> canal -> tópico -> mensagem -> resposta/contestação. IDs estáveis, causalidade explícita, visibilidade por destinatário, nenhuma difusão automática para os 17 agentes.
- Protocolo tipado: consulta, proposta, pedido de esclarecimento, resposta, evidência referenciada, solicitação de revisão, objeção, contraprova, retratação, parecer, síntese e escalonamento. Mensagens não concedem escopos nem são instruções executáveis.
- Versionamento de protocolo e identidade; histórico de apresentação preservado; remetente confiável só após autenticação da origem. Separar mensagens de sistema e agentes, nunca inventar participação.
- Limites por canal, participantes, rodada, mensagem, tamanho, tempo, custo, tentativas e fan-out. Filas duráveis/outbox/inbox, ACK, deduplicação, reordenação, entrega parcial, cancelamento e backpressure somente em estágios posteriores; não prometer entrega exatamente uma vez.

## 3. Compartilhamento e evidência
- Rotas direcionais autorizadas por usuário, sessão, finalidade, tópico, classe de dado, destinatário e validade. Leitura pelo destinatário revalida consentimento e revisão atual; encaminhamento exige nova autorização; resposta não herda autorização.
- Referências opacas não são credenciais. Resolver evidência por gateway, conferir proprietário, tarefa, tentativa, geração, fonte, revisão e escopo do destinatário. Não armazenar extratos, tokens, chaves, documentos completos ou texto livre em envelopes iniciais.
- Separar observação declarada, cálculo reproduzido, fato externo validado, hipótese, opinião, lacuna e recomendação. Recálculo do mesmo algoritmo não é auditoria independente. Comparar insumos comuns; admitir dados ausentes, inconsistentes ou expirados.
- Política de contexto fora do modelo: revisão, revogação, expiração, exclusão, retenção e minimização. Mudança invalida acesso futuro; não promete apagar informação já lida, cópias externas ou backups. Sem memória automática por mensagem.
- Canais iniciais: somente sinais tipados e referências sem conteúdo financeiro. Estados e atores são declarações locais até camada confiável.

## 4. Mercado interno de tarefas (sem dinheiro)
Dante divulga proposta de trabalho com objetivo, pré-requisitos, ferramenta, escopo, critérios de aceite, orçamento de esforço e prazo. Especialistas podem aceitar, recusar por falta de capacidade, solicitar dados, propor divisão, estimar carga ou sugerir alternativa. Contrato de tarefa tem responsável, revisão, dependências e motivo de mudança. Somente orquestrador externo despacha após gates; não permitir autoelevação, delegação recursiva ilimitada ou execução por mensagem. Usar unidades internas de trabalho, não tokens/custo ficticiamente medidos. Prevenir ciclos, impasse, starvation, conflitos de capacidade, tempestades de mensagens e duplicação. Pausa e cancelamento propagados.

## 5. Conselho deliberativo
Fases explícitas: convocação, pauta, coleta de evidências, pareceres independentes, leitura cruzada autorizada, contestação, réplica, revisão, síntese, confirmação humana e encerramento/ata. Parecer inicial selado no estado do contrato até a fase de revelação (sem prometer sigilo criptográfico); impedir contaminação por opinião do superior. Permitir abstenção e falta de dados. Cada posição tem escopo, premissas, referências, limitações, alternativas e nível de suporte à evidência (não probabilidade inventada). Nenhuma unanimidade obrigatória. Divergência pode persistir. Quórum mede participação, não verdade. Votação opcional de preferências jamais suplanta cálculos ou políticas.

## 6. Grafo de argumentação e revisão
Nós: afirmação, evidência, premissa, hipótese, alternativa, objeção, resposta, revisão. Arestas: apoia, contradiz, limita, depende, substitui. Proibir ciclos causais; preservar contradição sem colapsar versões. Comparar propostas sob mesma unidade, moeda, data-base, horizonte e premissas; divergência numérica exige reconciliação, divergência de preferência exige decisão humana. Nenhuma alegação vira verdadeira por quantidade de apoiadores. Permitir contestação de Dante, Nilo, Raul ou Otávio respeitando o escopo e a política. Retratações não apagam histórico de autoria; saída atual deve excluir alegações retiradas, vencidas ou não verificadas. Críticas ao próprio resultado e revisão adversarial sem expor raciocínio privado.

## 7. Síntese e decisão
Ata com participantes reais, perguntas, tarefas realmente reportadas, fontes e revisões, alternativas, consequências, opiniões minoritárias, pontos convergentes e não resolvidos, lacunas, limitações e responsável pela próxima ação. Não produzir síntese que esconda dissenso. Recomendações condicionais, cenários contrafactuais, sensibilidade a mudança de renda e risco, custo de oportunidade e condições de revisão. Decisão pertence ao usuário; confirmação de análise não é autorização de pagamento. Nunca executar PIX, compra, investimento, alteração de conta ou contratação a partir de uma reunião.

## 8. Segurança, robustez e experiência
Modelar ameaça de agente comprometido, remetente forjado, dados cruzados entre usuários, encaminhamento indevido, referência vazada, injeção via conteúdo, replay, race, consenso artificial, falhas de provedor, orçamento estourado e resultados tardios. Separar plano de controle de dados. No futuro: armazenamento cifrado, autenticação de serviço/usuário, integridade de eventos, relógio confiável, isolamento multi-tenant, observabilidade redigida e recuperação. Sem log de segredos ou chain-of-thought. UI Fase 5.V: sala de reunião, agenda, status observável, mapa de divergências, cartões de parecer, evidências acessíveis, atas editáveis/exportação autorizada e identidade do agente. Modos de profundidade limitados; texto e áudio só quando provedor real disponível. Acessibilidade e operação offline com funcionalidades efetivamente disponíveis.

## 9. Subetapas e critérios de aceite
| Etapa | Escopo incremental | Gate de aceite |
|---|---|---|
| AI-05.1A | Envelopes, canais direcionais, causalidade e visibilidade | Isolamento, destinatário, sessão, expiração, duplicidade, limites |
| AI-05.1B | Protocolo de referências e resolução de evidência | Negar acesso sem consentimento, conferir cadeia e versão |
| AI-05.1C | Entrega, ACK, dedupe, filas e controle de fluxo | Perda, reordenação, concorrência, cancelamento; persistência futura |
| AI-05.2A | Solicitação e negociação de tarefas | Aceite/recusa, capacidade pendente, ciclos e orçamento |
| AI-05.2B | Coordenação adaptativa e replanejamento | Dependências, revogação, falha parcial, evidências invalidadas |
| AI-05.3A | Sessões de conselho e pautas | Fases, participantes, prazo, quórum e abstenção |
| AI-05.3B | Pareceres independentes e revelação | Sem leitura prematura, identidade correta e isolamento |
| AI-05.4A | Grafo de argumentos e objeções | Contradições, causalidade, fontes, retratação |
| AI-05.4B | Reconciliação de divergências quantitativas | Unidades, horizontes, premissas, conflito não resolvido |
| AI-05.4C | Revisão adversarial e opiniões minoritárias | Contestação de superiores, sem consenso forçado |
| AI-05.5A | Síntese fundamentada e ata | Autoria, lacunas, dissenso, proveniência e limitações |
| AI-05.5B | Comparação de alternativas e decisão humana | Cenários e confirmações vinculadas, nenhuma execução financeira |
| AI-05.6A | Limites, resiliência e cancelamento global | Fan-out, timeout, orçamento, falhas concorrentes |
| AI-05.6B | Auditoria e privacidade da colaboração | Redação, retenção, acesso, revogação e trilha verificável |
| AI-05.7 | Laboratório integrado com motores reais | Cenários multiagente, regressão, ataques simulados; modelos reais dependem AI-07 |
| AI-05.8 | Gate de integração e especificação de UX | Contratos documentados, limites explícitos, handoff AI-06/AI-10/Fase 5.V |

Não avançar por quantidade de classes ou testes; cada gate deve demonstrar comportamento real do contrato com dados sintéticos, regressão e limitações documentadas. Testes de produção, CI e ambiente físico exigem evidência própria.

## 10. NCIF Advanced — investigação e inteligência estratégica coletiva

Expansão adicional solicitada em 01/12/2026. Não substituir os 16 gates anteriores; adicionar oito gates especializados, totalizando 24. Ordem: AI-05.1B permanece próxima; extensões entram após os respectivos pré-requisitos e antes do fechamento AI-05.8. Não confundir arquitetura especificada com capacidades implantadas.

### A. Investigação baseada em casos
- Caso financeiro com pergunta verificável, limites, versão de contexto, critérios de encerramento, hipóteses concorrentes e responsáveis. Separar "há evidência de" de "não há dados suficientes". Lacunas viram solicitações pontuais ao usuário, nunca preenchimento inventado.
- Registro de perguntas abertas e testáveis, experimentos reproduzíveis, resultados negativos, fontes rejeitadas, premissas e trilha de revisão. Um caso pode ser reaberto mediante dado novo, revogação ou mudança material. Não fazer vigilância contínua sem consentimento e infraestrutura.
- Conselho dimensionado pela complexidade, selecionar competências complementares, declarar indisponibilidade e conflito de escopo. Time pequeno por padrão; convocar outros somente com finalidade e consentimento. Especialistas podem pedir revisão de uma premissa sem conhecer dados privados de outros participantes.

### B. Laboratório de estratégias concorrentes
- Cada equipe propõe plano A/B/C com objetivos, restrições, pré-condições, dependências, consequências e critérios para desistir. Separar estratégias realmente calculadas de hipóteses ainda não testadas.
- Comparação multiobjetivo com vetores de custo total nominal, liquidez mínima, prazo, cobertura de reserva, exposição a dívida e adequação à necessidade declarada. Não normalizar dimensões incompatíveis como se fossem iguais. Fronteira de Pareto apenas entre cenários comparáveis e completos; cenários incompletos ficam explicitamente fora da classificação.
- Preferências e pesos fornecidos pelo usuário, nunca inventados pelo agente. Testar sensibilidade a pesos e premissas, registrar empates e reversões de ranking. Minimizar arrependimento sob cenários declarados (não probabilidade real); não apresentar otimização universal nem promessa de retorno.
- Modo contrafactual: duplicar cenário em memória isolada, mudar um conjunto de premissas explicitamente, recomputar motores INT sem alterar o livro financeiro. Relacionar cada diferença à alteração causal no modelo, não inferir causalidade no mundo real. Modo reversível, sem compras, PIX ou investimentos.

### C. Inteligência epistemológica
- Registro de afirmações atômicas com unidade, data-base, horizonte, denominador, fonte, premissa, versão e contexto. Tipos distintos: cálculo, declaração, observação externa, hipótese, opinião e preferência. Conflitos só comparáveis se dimensões e premissas coincidirem.
- Propagação de invalidação por grafo de dependências: revogação, vencimento, mudança de fonte ou retratação desqualificam conclusões derivadas. Recalcular apenas nós afetados quando seguro; caso contrário invalidar plano inteiro.
- "Confiança" é classificação de suporte à evidência, não porcentagem inventada. Calibração estatística somente com conjunto de avaliação independente, verdade de referência e métricas documentadas. Abstenção explícita; não confundir falta de risco detectado com segurança.
- Desacordo produtivo: opiniões minoritárias visíveis, objeções com referências e critérios de resolução, possibilidade de réplica e retratação. Detectar falsa unanimidade e correlação de fontes; múltiplas respostas do mesmo modelo não provam independência. Seleção de provedores diversos depende AI-07 e consentimento, sem exportação automática de dados.

### D. Conselho adaptativo e governança operacional
- Pautas com prioridade, prazo, orçamento de esforço e modo de investigação. Reduzir rodadas quando não há evidência nova; abrir rodada extra se houver conflito material. Impasse termina com alternativas e lacunas, nunca votação forçada.
- Revisão cega inicial em contrato, seguida de revelação, contraditório e síntese. Não chamar de sigilo criptográfico. Auditoria independente de cálculo só quando existir implementação de referência distinta e testes próprios.
- Escalonamento de risco: congelar proposta afetada e encaminhar a Raul/Otávio quando política ou evidência falhar. Nenhum agente altera política, credenciais ou permissões. Usuário pode interromper a reunião e revogar acesso, sem penalidade.
- Registro de decisões: proposta, alternativas descartadas, condições de revisão e confirmação humana vinculada. Comparar posteriormente o cenário com dados efetivamente declarados, sem punir o usuário por eventos imprevisíveis nem treinar modelos com dados privados sem opção separada.
- Central de controle futura: sala de estratégia, linha do tempo de eventos, mapa de dependências, painel de hipóteses, divergências, resultados comparáveis e ata. Mostrar trabalho registrado, não pensamentos privados, emoções reais ou atividade fictícia.

### E. Gates adicionais
| Gate | Entrega | Aceite mínimo |
|---|---|---|
| AI-05.2C | Gestão de casos investigativos | Hipóteses concorrentes, lacunas, encerramento/reabertura, acesso mínimo |
| AI-05.3C | Formação adaptativa de conselhos | Cobertura de competências, abstenção, limite de custo e rodadas |
| AI-05.4D | Registro epistemológico de afirmações | Unidade, data, fonte, dependência, suporte e contradições comparáveis |
| AI-05.4E | Invalidação seletiva e revisão de conclusões | Mudança de fonte, cascata, reabertura e ausência de fatos órfãos |
| AI-05.5C | Laboratório de estratégias e fronteira de Pareto | Dominância, empate, incompletude e comparação de cenários equivalentes |
| AI-05.5D | Contrafactual, sensibilidade e robustez | Mudanças isoladas, recálculo, reversão de ranking, nenhum efeito financeiro |
| AI-05.6C | Controle adaptativo de deliberação | Estagnação, impasse, limites, cancelamento e dissenso preservado |
| AI-05.7B | Benchmark colaborativo e falhas adversariais | Casos sintéticos reproduzíveis, comparação com análise individual, métricas sem alegar superioridade não medida |

Todos os gates conservam a separação entre dados, evidência, política, execução e apresentação. Qualidade deve ser demonstrada por testes relevantes, não por nomes sofisticados. Sem APK, sem autorização de produção e sem modelos externos até os gates correspondentes.
