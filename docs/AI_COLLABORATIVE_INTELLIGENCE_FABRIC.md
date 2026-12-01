# AI-05 — Negresco Collaborative Intelligence Fabric — Ultimate (NCIF)

Status: especificação consolidada em 01/12/2026 por solicitação do usuário. As duas propostas (colaboração avançada e inteligência estratégica coletiva) são um único programa de desenvolvimento com 24 gates. AI-05.1A, AI-05.1B, AI-05.1C, AI-05.2A, AI-05.2B, AI-05.2C, AI-05.3A, AI-05.3B e AI-05.3C têm implementação experimental e testes selecionados aprovados; não representam integração de produção. Depende de AI-01–04, AI-06/07 e gates de autenticação, armazenamento e integração. Não autoriza APK, merge, acesso bancário, novas permissões, envio externo ou ações financeiras.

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

## 9. Investigação baseada em casos
- Caso financeiro com pergunta verificável, limites, versão de contexto, critérios de encerramento, hipóteses concorrentes e responsáveis. Separar "há evidência de" de "não há dados suficientes". Lacunas viram solicitações pontuais ao usuário, nunca preenchimento inventado.
- Registro de perguntas abertas e testáveis, experimentos reproduzíveis, resultados negativos, fontes rejeitadas, premissas e trilha de revisão. Um caso pode ser reaberto mediante dado novo, revogação ou mudança material. Não fazer vigilância contínua sem consentimento e infraestrutura.
- Conselho dimensionado pela complexidade, selecionar competências complementares, declarar indisponibilidade e conflito de escopo. Time pequeno por padrão; convocar outros somente com finalidade e consentimento. Especialistas podem pedir revisão de uma premissa sem conhecer dados privados de outros participantes.

## 10. Laboratório de estratégias concorrentes
- Cada equipe propõe plano A/B/C com objetivos, restrições, pré-condições, dependências, consequências e critérios para desistir. Separar estratégias realmente calculadas de hipóteses ainda não testadas.
- Comparação multiobjetivo com vetores de custo total nominal, liquidez mínima, prazo, cobertura de reserva, exposição a dívida e adequação à necessidade declarada. Não normalizar dimensões incompatíveis como se fossem iguais. Fronteira de Pareto apenas entre cenários comparáveis e completos; cenários incompletos ficam explicitamente fora da classificação.
- Preferências e pesos fornecidos pelo usuário, nunca inventados pelo agente. Testar sensibilidade a pesos e premissas, registrar empates e reversões de ranking. Minimizar arrependimento sob cenários declarados (não probabilidade real); não apresentar otimização universal nem promessa de retorno.
- Modo contrafactual: duplicar cenário em memória isolada, mudar um conjunto de premissas explicitamente, recomputar motores INT sem alterar o livro financeiro. Relacionar cada diferença à alteração causal no modelo, não inferir causalidade no mundo real. Modo reversível, sem compras, PIX ou investimentos.

## 11. Inteligência epistemológica
- Registro de afirmações atômicas com unidade, data-base, horizonte, denominador, fonte, premissa, versão e contexto. Tipos distintos: cálculo, declaração, observação externa, hipótese, opinião e preferência. Conflitos só comparáveis se dimensões e premissas coincidirem.
- Propagação de invalidação por grafo de dependências: revogação, vencimento, mudança de fonte ou retratação desqualificam conclusões derivadas. Recalcular apenas nós afetados quando seguro; caso contrário invalidar plano inteiro.
- "Confiança" é classificação de suporte à evidência, não porcentagem inventada. Calibração estatística somente com conjunto de avaliação independente, verdade de referência e métricas documentadas. Abstenção explícita; não confundir falta de risco detectado com segurança.
- Desacordo produtivo: opiniões minoritárias visíveis, objeções com referências e critérios de resolução, possibilidade de réplica e retratação. Detectar falsa unanimidade e correlação de fontes; múltiplas respostas do mesmo modelo não provam independência. Seleção de provedores diversos depende AI-07 e consentimento, sem exportação automática de dados.

## 12. Conselho adaptativo e governança operacional
- Pautas com prioridade, prazo, orçamento de esforço e modo de investigação. Reduzir rodadas quando não há evidência nova; abrir rodada extra se houver conflito material. Impasse termina com alternativas e lacunas, nunca votação forçada.
- Revisão cega inicial em contrato, seguida de revelação, contraditório e síntese. Não chamar de sigilo criptográfico. Auditoria independente de cálculo só quando existir implementação de referência distinta e testes próprios.
- Escalonamento de risco: congelar proposta afetada e encaminhar a Raul/Otávio quando política ou evidência falhar. Nenhum agente altera política, credenciais ou permissões. Usuário pode interromper a reunião e revogar acesso, sem penalidade.
- Registro de decisões: proposta, alternativas descartadas, condições de revisão e confirmação humana vinculada. Comparar posteriormente o cenário com dados efetivamente declarados, sem punir o usuário por eventos imprevisíveis nem treinar modelos com dados privados sem opção separada.
- Central de controle futura: sala de estratégia, linha do tempo de eventos, mapa de dependências, painel de hipóteses, divergências, resultados comparáveis e ata. Mostrar trabalho registrado, não pensamentos privados, emoções reais ou atividade fictícia.

## 13. Organização flexível e experiência do usuário

As divisões abaixo são modelos de equipes temporárias, não alterações do catálogo, hierarquia ou permissões. A composição deve ser determinada pela finalidade, competência disponível e consentimento; não exigir todos os 17 agentes em cada caso.

| Divisão | Especialistas de referência | Finalidade |
|---|---|---|
| Financial Intelligence | Helena, Lívia, Beatriz, Isabela | Projeção, patrimônio, crédito, reservas e metas |
| Strategic Commerce | Valentina, Yasmin, Caio, Cecília | Compras, ofertas, jogos, assinaturas e custo-benefício |
| Risk & Assurance | Raul, Otávio, Gabriel | Segurança, auditoria, contestação e risco de dívida |
| Financial Operations | Enzo, Bianca, Clara | Consulta de pagamentos, compromissos e documentos |
| Strategic Executive Council | Nilo, Dante, Arthur | Coordenação, síntese e educação sobre investimentos |

Modalidades planejadas: reunião executiva, emergencial, conselho de investimentos, conselho de compras, reunião de auditoria, debate técnico, segunda opinião, reunião acadêmica e reunião personalizada. Investimentos permanecem educativos/analíticos; urgência não autoriza execução ou bypass. Usuário escolhe participantes e prioridades quando necessário, pode pedir esclarecimento, discordar, solicitar revisão, interromper e revogar acesso.

Exemplo de fluxo integrado: usuário convoca conselho para avaliar compra de notebook. Equipe formula hipóteses de necessidade e liquidez, solicita lacunas, propõe compra à vista/parcelada/adiada/alternativa barata, calcula cenários com os motores existentes, troca evidências minimizadas, apresenta pareceres independentes, registra objeções e revisões, compara estratégias sob premissas equivalentes e entrega ata com dissenso, limitações e decisão humana. Mudança da renda ou do preço invalida conclusões dependentes e pode reabrir o caso. Não presumir que alguma alternativa seja viável ou melhor antes dos cálculos.

A interface futura (AI-10 e Fase 5.V) deve preservar identidade e foto/avatar do agente, autoria histórica, personalização do Personality Studio e acessibilidade. Painéis de reunião, investigação, estratégia e evidência representam apenas eventos efetivamente registrados. As preferências de voz, gênero de apresentação, personalidade e estilo não modificam a análise, permissões ou critérios técnicos. Notificações seguem AI-10.N/INT-14.N e dependem de autorização e infraestrutura. Não construir layout final antecipadamente.

## 14. Sequência única de desenvolvimento — 24 gates

Ordem de trabalho consolidada abaixo. Os oito gates adicionais estão intercalados aos dezesseis originais por dependência, mantendo IDs estáveis. Próxima implementação: **AI-05.4A**. Não reiniciar etapas já implementadas; regressões são obrigatórias nos gates afetados.

| Etapa | Escopo | Critério de aceite | Estado |
|---|---|---|---|
| AI-05.1A | Envelopes, canais direcionais, causalidade e visibilidade | Isolamento, destinatário, sessão, expiração, duplicidade, limites | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.1B | Protocolo de referências e resolução de evidência | Negar acesso sem consentimento, conferir cadeia e versão | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.1C | Entrega, ACK, dedupe, filas e controle de fluxo | Perda lógica, ordenação, limites concorrentes, cancelamento; persistência futura | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.2A | Solicitação e negociação de tarefas | Aceite/recusa, capacidade pendente, dependências transitivas e orçamento | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.2B | Coordenação adaptativa e replanejamento | Acordos, dependências reproduzidas, revogação, falha parcial e invalidação por geração | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.2C | Gestão de casos investigativos | Hipóteses numéricas concorrentes, lacunas, encerramento/reabertura, acesso mínimo | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.3A | Sessões de conselho e pautas | Fases, participantes, prazo, quórum e abstenção | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.3B | Pareceres independentes e revelação | Proposição vinculada, autoria declarada, isolamento lógico e revelação por destinatário | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.3C | Formação adaptativa de conselhos | Cobertura declarada, disponibilidade, objetivos, quórum, limite de esforço e rodadas | Implementado em laboratório; regressão selecionada aprovada |
| AI-05.4A | Grafo de argumentos e objeções | Contradições, causalidade, fontes, retratação | Planejado |
| AI-05.4B | Reconciliação de divergências quantitativas | Unidades, horizontes, premissas, conflito não resolvido | Planejado |
| AI-05.4C | Revisão adversarial e opiniões minoritárias | Contestação de superiores, sem consenso forçado | Planejado |
| AI-05.4D | Registro epistemológico de afirmações | Unidade, data, fonte, dependência, suporte e contradições comparáveis | Planejado |
| AI-05.4E | Invalidação seletiva e revisão de conclusões | Mudança de fonte, cascata, reabertura e ausência de fatos órfãos | Planejado |
| AI-05.5A | Síntese fundamentada e ata | Autoria, lacunas, dissenso, proveniência e limitações | Planejado |
| AI-05.5B | Comparação de alternativas e decisão humana | Cenários e confirmações vinculadas, nenhuma execução financeira | Planejado |
| AI-05.5C | Laboratório de estratégias e fronteira de Pareto | Dominância, empate, incompletude e comparação de cenários equivalentes | Planejado |
| AI-05.5D | Contrafactual, sensibilidade e robustez | Mudanças isoladas, recálculo, reversão de ranking, nenhum efeito financeiro | Planejado |
| AI-05.6A | Limites, resiliência e cancelamento global | Fan-out, timeout, orçamento, falhas concorrentes | Planejado |
| AI-05.6B | Auditoria e privacidade da colaboração | Redação, retenção, acesso, revogação e trilha verificável | Planejado |
| AI-05.6C | Controle adaptativo de deliberação | Estagnação, impasse, limites, cancelamento e dissenso preservado | Planejado |
| AI-05.7 | Laboratório integrado com motores reais | Cenários multiagente, regressão, ataques simulados; modelos reais dependem AI-07 | Planejado |
| AI-05.7B | Benchmark colaborativo e falhas adversariais | Casos sintéticos reproduzíveis, comparação com análise individual, métricas sem alegar superioridade não medida | Planejado |
| AI-05.8 | Gate de integração e especificação de UX | Contratos documentados, limites explícitos, handoff AI-06/AI-10/Fase 5.V | Planejado |

### Registro de progresso (01/12/2026)

- AI-05.1A: commit `6b9aab7eff0ced0e6ac195f4093554363689aacd`; protocolo de sinais direcionados, 12/12 novos testes, 45/45 testes selecionados com regressão.
- AI-05.1B: commit `fcf17dc8e31676f9423db9ce8db51b543ed34437`; projeção seletiva de evidências para revisores Dante/Otávio, 8/8 novos testes, 54/54 testes selecionados com regressão.
- 492 testes acumulados escritos no projeto, não uma execução integral de 492 testes. CI oficial não confirmada. Protocolo local, atores/consentimento declarados, fixtures sintéticas; nenhuma entrega real, autenticação confiável ou modelo real.
- AI-05.1C: commit `117c67cb92b0dd87efa9fa95f5faedd54dfad1f8`; entrega lógica por destinatário, ACK declarado vinculado a tentativa, idempotência de eventos, tentativas limitadas, FIFO por destinatário, backpressure, cancelamento, expiração e revogação; 13/13 novos testes e 58/58 selecionados com regressão JS isolada. Sem CI confirmada, rede, armazenamento durável, relógio confiável ou concorrência distribuída. Cancelamento da entrega não retrata o sinal de origem nem revoga evidências; a retração/revogação tem seus contratos próprios.
- AI-05.2A: commit `b33b5ee5bd6326ad5bceae53b86fd6bb6b4dbb30`; negociação bilateral, contrapropostas, aceite/recusa, retirada, prazos, reservas de esforço, limite por especialista e acordos transitivos de dependências. 14/14 novos testes, 59/59 selecionados com regressão JS isolada; CI oficial não confirmada. Acordos são consultivos; sem envio de mensagens ou despacho, sem alteração de escopo/DAG. Pedidos de divisão ou dados adicionais são motivos declarados, não execução automática.
- AI-05.2B: commit `26aed03e770791d77682fa6990a899637a34c493`; adaptador local de coordenação vincula acordo vigente, tarefa, ator declarado, revisão, orçamento de tentativa e geração ao orquestrador. Sucesso exige reprodução do cálculo no gateway; dependências exigem recálculo. Replanejamento explícito reinicia acordos e resultados, preserva esforço consumido e impede rollback de revisão financeira por intermediário nulo. 12/12 novos testes, 82/82 selecionados com regressão JS isolada; CI oficial não confirmada. Não é fronteira de segurança: APIs legadas continuam diretamente acessíveis, estado/relógio/atores dependem do host confiável; sem despacho real, armazenamento durável, verificação independente de algoritmo, divisão automática ou substituição autônoma de especialista. Acordos expirados bloqueiam novas tentativas e relatórios; conclusão histórica reproduzível não implica acordo ainda vigente. Escopo inicial: ferramentas financeiras sintéticas existentes.
- AI-05.2C: commit `826c61b82edd7835345977908fa061f26be2b06b`; casos vinculados a objetivo, sessão, tarefa, ferramenta, geração e revisões; 2–8 hipóteses numéricas predefinidas, um resultado reproduzido atual por hipótese, lacunas declaradas/resolvidas, fechamento inconclusivo ou revisado, invalidação de fechamento e reabertura explícita após replanejamento. 10/10 novos testes e 92/92 selecionados com regressão JS isolada. CI oficial não confirmada. Comparação de predicados numéricos não estabelece causalidade, autoria real, completude ou independência do algoritmo. Sem geração autônoma de hipóteses, pesquisa externa ou confirmação independente de resolução de lacunas. O host deve garantir estado íntegro e autorização; fonte usa contrato de orquestração/evidência, não comprova por si só que o adaptador coordenado foi usado. Hipóteses fixas por caso, troca de escopo/tarefa incompatível requer novo caso. Não há comparação de múltiplas fontes por hipótese nesta versão.
- AI-05.3A: commit `42f2197f92d3f8e7b2093509dd449aa6c19ee176`; ciclo procedural de conselho, 9 modalidades, 3–17 participantes incluindo Dante facilitador, 1–8 pautas tipadas, quórum global e por pauta, aceite/recusa de convite, disposições READY/ABSTAIN/NEED_DATA, rodadas limitadas, prazo, encerramento inconclusivo e cancelamento lógico após revogação. Abstenção conta como resposta, não prontidão; prontidão não implica opinião nem evidência. 14/14 novos testes e 72/72 selecionados com regressão JS isolada; CI oficial não confirmada. Sem reuniões reais, autenticação, opiniões, conteúdo livre, compartilhamento de evidências, consenso, votação ou autorização financeira. Atores e relógio declarados; host deve garantir integridade do diário e executar controle de acesso. Visão individual restrita à própria pauta/disposição; coordenador vê contagens e presença, não pareceres. Encerramento procedural não é decisão validada. Revisão independente de pareceres e integração de personalidade permanecem pendentes.
- AI-05.3B: commit `5ea2dc2d05a3437505b430d39ea3f4e96db48d33`; adaptador do conselho com proposição fixa por pauta, seis posições tipadas, submissão atômica vinculada a DISPOSITION, autoria declarada, audiência explícita, referência opaca a premissas/evidências/alternativas, revelação apenas após todos os presentes designados responderem (abstenção/falta de dados permitidas), histórico de rodadas e encerramento inconclusivo. 12/12 novos testes, 84/84 selecionados com regressão JS isolada; CI oficial não confirmada. Isolamento por projeção, não criptografia; host deve proteger estado, autenticar atores e impedir acesso direto às APIs legadas. Não há geração de parecer por modelo, independência estatística, validação de referências, conteúdo livre, prova de verdade, consenso, execução ou autorização financeira. Contagens de participação e transições são observáveis; histórico autorizado de rodadas anteriores permanece legível em nova rodada. Proposição é ID fixo, seu conteúdo/versão e referência de evidência exigem integração futura. Integração expressiva depende de AI-01.P.2–4 ainda planejados.
- AI-05.3C: commit `822544debd03030a394cbfb1d2101a3bc7bf8528`; proposta determinística de formação com busca de subconjuntos de até 16 especialistas (máximo 65.536), seleção por cobertura de escopos declarados, quórum global/por pauta, disponibilidade declarada, objetivo principal, prioridades e orçamento máximo de esforço incluindo facilitador e todas as rodadas. Formação completa prioriza menor equipe e depois menor esforço estimado; formação parcial não cria conselho, expõe lacunas. 11 tipos de objetivo, 7 métricas tipadas, baseline/target/direção e referências de avaliação/entregável; integração com proposições e pareceres independentes existentes. 14/14 novos testes e 98/98 selecionados com regressão JS isolada; CI oficial não confirmada. Escopo declarado não comprova ferramenta ou competência real, disponibilidade e baseline não verificados, unidades não são preço nem custo medido, nenhuma meta atingida presumida. Objetivos permanecem PROPOSED; ciclo de aprovação, ações, avaliação de melhoria, competências e regras versionadas continuam nos gates da seção 16. Nova formação é explícita; não há substituição autônoma durante conselho ativo, despacho, autenticação ou concessão de permissões.
- AI-05.4A: próxima implementação; grafo versionado de argumentos, objeções, relações de suporte/contradição, referências, retratação e validação de dependências, sem confundir relações declaradas com causalidade comprovada.

### Regras de passagem

Cada gate exige comportamento demonstrado com dados sintéticos, testes de casos positivos/negativos, regressão dos contratos dependentes, registro de commit, limitações e critérios de aceite. Não confundir passagem em execução JS isolada com CI oficial, homologação Android ou teste de produção. Nenhum gate concede permissões novas, autoriza dados reais, acesso externo ou transações financeiras. Integração de modelos e provedor permanece AI-07; Guardião AI-06; integrações reais Fase 4; UX e design final AI-10/Fase 5.V. Não gerar APK, merge ou release sem solicitação explícita. Quando o usuário pedir continuidade, retomar o primeiro gate pendente da sequência, salvo nova orientação explícita.

## 15. Realismo expressivo dos especialistas

Integrar [Dynamic Personality & Expression Engine — Ultimate](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md) à colaboração sem aumentar ou renumerar os 24 gates: AI-05.3B preserva pareceres independentes e apresentação individual; AI-05.6C adapta tom a eventos autorizados, formalidade, impasse e contexto; AI-05.7B mede consistência, diversidade de estilo e invariância das decisões. Pré-requisitos transversais AI-01.P.2A–C devem estar disponíveis antes dos testes de integração. A expressão de outro agente não é evidência, não transfere estado automaticamente, não suprime discordância e não altera cálculos ou permissões. Sem fingir emoções reais ou atividade ausente. AI-05.1C concluída em laboratório; próxima AI-05.4A.

A expansão [Virtual Character Life Simulation](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#7-virtual-character-life-simulation--vida-cotidiana-ficcional) permite acontecimentos cotidianos fictícios opcionais no perfil dos agentes. AI-05.3B/AI-05.6C/AI-05.7B devem preservar a separação entre encenação social e trabalho registrado, impedir vazamento de narrativa para evidências e verificar invariância de resultados. Requer AI-01.P.3A–D e integração AI-10.P.3A–B, sem renumerar os 24 gates ou interromper a sequência NCIF.

O [Virtual Social World](DYNAMIC_PERSONALITY_EXPRESSION_ULTIMATE.md#8-virtual-social-world--relações-e-dificuldades-humanas-ficcionais) estende a narrativa às relações entre os próprios especialistas. AI-05.3B, AI-05.6C e AI-05.7B devem testar independência de opiniões, ausência de favoritismo e invariância financeira sob grafos sociais diferentes. A camada social é ficcional, opcional e isolada do protocolo de trabalho. Depende de AI-01.P.4A–E e AI-10.P.4A–B; os 24 gates e a sequência NCIF permanecem intactos.

## 16. Institutional Evolution Council — objetivos, competências e melhoria contínua

Ampliação solicitada em 01/12/2026: reuniões devem ter objetivos verificáveis, inclusive evolução da equipe, revisão de regras internas e desenvolvimento de novas habilidades. Integrar ao NCIF Ultimate sem reiniciar os nove gates implementados em laboratório nem renumerar os 24 gates. AI-05.3C implementada em laboratório; AI-05.4A continua próxima. Trata-se de requisitos planejados, não autoaprendizado implantado.

### 16.1. Reunião orientada a resultados

- Além da modalidade e pauta, cada conselho futuro terá missão, objetivo principal, objetivos secundários, problema observado, critério de sucesso, evidência de referência, prioridade, responsáveis, prazo, orçamento de esforço, restrições e entregáveis esperados. IDs estáveis, versões e vínculos com casos, competências e decisões. Distinguir objetivo financeiro do usuário de objetivo interno de melhoria do produto.
- Objetivos tipados: resolver caso, melhorar método de análise, reduzir erros, revisar processo, propor regra, desenvolver competência, avaliar ferramenta, investigar falha, revisar resultado anterior, compartilhar conhecimento autorizado e planejar evolução de produto. Pauta não é autorização para executar.
- Ciclo: proposta de objetivo → validação de escopo → baseline → reunião/pareceres → alternativas e objeções → plano de ação → aprovação aplicável → implementação por fluxo autorizado → testes → avaliação de resultado → encerramento ou nova revisão. Cada ação tem responsável, dependências, prazo, critério de aceite e estado. Acompanhar somente eventos realmente registrados, sem inventar reuniões, trabalho em background ou conclusão.
- Estado de objetivo: PROPOSED, APPROVED_FOR_REVIEW, IN_REVIEW, ACTION_PLAN_READY, AWAITING_APPROVAL, IN_VALIDATION, VERIFIED_IMPROVEMENT, NO_IMPROVEMENT, BLOCKED, CANCELLED. A mudança de estado depende de evidências e validações externas apropriadas; aprovação de pauta não é aprovação de mudança. Encerrar reunião não implica concluir objetivo.
- Retrospectiva distingue entregas, pendências, efeitos observados, hipóteses e ações rejeitadas. Comparar com baseline em condições equivalentes; não recompensar quantidade de propostas, unanimidade, uso de tokens, tempo de sessão ou atividade fictícia.

### 16.2. Conselho de evolução institucional

Modalidades complementares de finalidade (não alterar retroativamente os nove modos da AI-05.3A):
- Evolução estratégica: definir prioridades, oportunidades e dependências do roadmap.
- Revisão de normas internas: identificar regra ambígua, redundante ou problemática; propor alteração com justificativa, impacto e alternativas.
- Capacitação: mapear lacunas de competência, propor exercícios, ferramentas, fontes, métodos e avaliações.
- Retrospectiva de qualidade: comparar falhas, resultados, testes e ações corretivas sem culpar personagens.
- Pesquisa e inovação: propor experimento isolado e critérios para aceitar ou rejeitar uma abordagem.
- Revisão de segurança: identificar riscos, recomendar proteções, avaliar regressões e manter objeções não resolvidas.
- Conselho de integração: discutir compatibilidade, responsabilidades e consequências de novas ferramentas e módulos.

Dante facilita e prioriza propostas, Nilo organiza comunicação, Otávio revisa evidências e Raul revisa segurança dentro de competências efetivamente disponíveis. Cada especialista pode propor, discordar, pedir revisão ou abster-se. Nenhum cargo, votação, afinidade narrativa ou resultado de reunião concede privilégios.

### 16.3. Governança de regras versionadas

- Classificar regra proposta: convenção de comunicação, procedimento de trabalho, preferência configurável do usuário, método analítico, política de segurança/privacidade, escopo de ferramenta ou regra de execução. Identificar regra existente, versão-base, alteração pretendida, motivação, exemplos, efeitos, conflitos, responsável pela revisão, testes e caminho de reversão.
- Registro de proposta de mudança (RFC) com estados DRAFT, UNDER_REVIEW, CHANGES_REQUESTED, REJECTED, APPROVED_FOR_IMPLEMENTATION, VALIDATED, RELEASED, SUPERSEDED, ROLLED_BACK. Aprovação dos agentes é recomendação. Adoção de preferências permitidas exige confirmação do usuário quando aplicável; mudanças de código, permissões e segurança exigem processo de desenvolvimento e aprovação de autoridade competente, testes e publicação controlada. Não permitir escrita arbitrária em código, prompts de sistema, ferramentas, políticas, segredos ou permissões.
- Regras de trabalho podem ser candidatas a configuração em esquema permitido, nunca texto executável. Comparar versões, detectar conflitos e ciclos, rejeitar retrocesso não autorizado, preservar histórico e reversão. O rollback restaura somente uma versão previamente autorizada e compatível.
- Constituição superior invariável para a reunião: consentimento, propriedade dos dados, privacidade, segurança, limites financeiros, autenticação, autorização externa e liberdade de recusa. Nenhuma regra interna revoga essas proteções. A IA não se autoautoriza a acessar conta, realizar compra, PIX, investimento, publicar código ou instalar dependências.

### 16.4. Competency Development & Skill Registry

- Inventário por agente: competência identificada, versão, categoria, escopo existente, pré-requisitos, origem, status e critérios de validação. Separar competência comportamental (melhor apresentação), conhecimento (fonte/revisão), método analítico (contrato testado), ferramenta (integração real) e permissão (autorização externa).
- Estados: PROPOSED, TRAINING_PLANNED, SANDBOX_EVALUATED, VALIDATION_PENDING, VALIDATED_FOR_SCOPE, RELEASE_PENDING, AVAILABLE, SUSPENDED, RETIRED. Nenhuma habilidade planejada ou pontuação habilita ferramenta. Uma capacidade só fica AVAILABLE se a implementação, integração, escopo e critérios de release reais estiverem comprovados.
- Trilhas: objetivo de aprendizagem, pré-requisitos, material autorizado, exercícios/casos sintéticos, conjunto de avaliação separado, rubrica objetiva, baseline, resultado, regressão e reavaliação. Aproveitar arquitetura de avaliação da Academy quando adequada, sem misturar dados, XP ou histórico de aprendizagem do usuário com avaliação de agentes.
- Um especialista pode sugerir ensinar outro, mas compartilhar somente conteúdo autorizado. O sistema pode testar estratégias e métodos em laboratório; não alegar alteração de pesos, treinamento de modelo ou aquisição de conhecimento persistente sem mecanismo real. Recuperação de informação, memória consentida, ajuste de configuração, ferramentas e treinamento são mecanismos distintos.
- Aprendizagem contínua controlada: registrar lição candidata de falha ou sucesso, verificar fonte e relevância, testar em casos inéditos, aprovar/rejeitar, publicar versão por fluxo autorizado, monitorar regressão e revogar se necessário. Não memorizar automaticamente dados financeiros reais nem usar conversa privada como corpus de treinamento. Não medir competência por personalidade, romance, popularidade ou humor.
- Exemplos: Helena propõe análise de renda irregular; Otávio propõe detector de inconsistência com controle de falsos positivos; Raul propõe revisão de acessos; Dante propõe planejamento alternativo. Cada proposta permanece indisponível até o gate de implementação e validação correspondente.

### 16.5. Central de evolução e avaliação

UI futura: objetivos de reunião, quadro de ações, propostas de regras com diff, catálogo de competências por especialista, trilhas de capacitação, relatórios de avaliação, pendências, histórico de versões e indicadores de melhoria observada. Usuário pode revisar, contestar, rejeitar, pausar ou aprovar alterações dentro da sua autoridade. Não exibir habilidades ou melhorias como disponíveis antes de validação.

Indicadores possíveis: taxa de testes aprovados no conjunto definido, erros de cálculo em casos de referência, cobertura de competências, falsos positivos/negativos em avaliações rotuladas, tempo e esforço efetivamente observados, regressões, objetivos com evidência de aceite e ações ainda pendentes. Nenhuma métrica inventada; comparação exige denominador, versão, conjunto, período e limites. Metas são ajustáveis e não garantias de resultado.

### 16.6. Entregas internas nos gates existentes

| Entrega | Gate de integração | Aceite mínimo |
|---|---|---|
| Objetivos, critérios de sucesso e ações rastreáveis | AI-05.3C / AI-05.5A | Pauta vinculada, responsáveis, baseline, estado de ação distinto de encerramento de reunião |
| Propostas de regras e revisão de versões | AI-05.6B | Revisão, conflito, aprovação externa, rejeição, rollback e impossibilidade de autoelevação |
| Registro de competências, trilhas e avaliação | AI-05.7 / AI-05.7B | Separação capacidade planejada/validada/disponível, testes inéditos, regressão e ausência de autoatribuição de escopo |
| Ciclo de evolução institucional integrado | AI-05.8 | Proposta→aprovação→validação com trilha verificável, handoff de implementação e controle do usuário |

AI-05.3B fornece a base de pareceres independentes; AI-05.4 fornece argumentos e contradições; AI-06 protege política; AI-07 determina integração real de modelos; AI-10/Fase 5.V define experiência; AI-11 pode fornecer componentes pedagógicos, sem misturar competências de agentes e progresso do usuário. Se uma entrega precisar de nova ferramenta, autorização ou código fora do escopo de AI-05, registrar a dependência e manter indisponível até seu gate. Sem execução autônoma de mudanças, APK ou release autorizado por esta expansão.
