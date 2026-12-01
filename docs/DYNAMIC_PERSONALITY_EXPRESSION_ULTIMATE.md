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
- Não fingir que o agente acordou cansado, discutiu com outro agente fora de uma sessão, sentiu saudade, ficou com raiva do usuário ou passou por experiências humanas inexistentes. Variação natural não precisa de uma história falsa.

## 3. Dinâmica temporal e continuidade

- Transições limitadas por intensidade e velocidade; histerese para evitar oscilação a cada mensagem, suavização temporal, decaimento para o perfil-base, cooldown de humor repetitivo, recuperação após incidente e mudança imediata para registro apropriado em emergência.
- Estado por agente e sessão; não contaminar usuários, sessões privadas ou agentes não participantes. Continuidade entre conversas apenas com opção expressa e retenção limitada, sem armazenar transcrições ou inferências psicológicas para este fim. Sem atividade em segundo plano presumida.
- Avanço temporal calculado sob relógio fornecido pelo host; rejeitar retrocesso e replay de eventos; não simular que houve conversa durante ausência. Sem mudança aleatória que cause rudeza, resposta pior ou decisão financeira diferente.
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

Os 24 gates do NCIF permanecem intactos. A próxima implementação continua AI-05.1C. Incorporar os contratos expressivos em trilha transversal, após os pré-requisitos necessários, sem reabrir AI-01.P/P.1 já implementados.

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
