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
