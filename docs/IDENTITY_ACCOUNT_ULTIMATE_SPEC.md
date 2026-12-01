# Negresco Identity & Account — cadastro, login e ciclo de vida da conta

**Escopo planejado em 30/11/2026.** Complementa AUTHENTICATION.md e APP_RELEASE_READINESS_GATES.md. Não substitui nem relaxa P0-1–P0-6. A branch atual contém bloqueio local por biometria (App.tsx e security), e packages/auth-core/src/session.mjs avalia estado de sessão e step-up para Pix/exportação; não equivale a cadastro, servidor de identidade, autenticação remota ou recuperação de chaves em produção. A arquitetura de conta abaixo é proposta, não funcionalidade entregue. Nenhum APK, merge, dado real, provedor contratado ou conexão bancária autorizado.

## 1. Identidades distintas e experiência inicial

- Conta Negresco identifica o titular e suas configurações; contas financeiras representam carteiras/bancos registrados; agentes são personagens com escopos, não titulares. Identificador estável e opaco do titular, independente de e-mail/nome. Perfil, preferências, Academy, conversas e livro financeiro separados e isolados por titular.
- Primeiro acesso: boas-vindas, criar conta, entrar, recuperar acesso ou modo local/offline quando suportado. Cadastro mínimo com nome/apelido e e-mail verificável para modo conectado; não exigir CPF, telefone, endereço, renda ou credenciais bancárias para estudo e uso manual. Perfil financeiro é voluntário, editável e separado da identidade. Onboarding de segurança, privacidade, consentimento por finalidade e personalização de IA, com etapas puláveis quando não essenciais.
- Modo local: identidade e cofre vinculados ao dispositivo, sem exigir servidor ou conta online. Explicar limitações de recuperação/sincronização; migração local→conectado somente com prova de titularidade, prévia, backup cifrado e confirmação. Não criar vínculo automático por e-mail coincidente.
- Modo conectado: e-mail verificado, credencial forte, dispositivos autorizados, recuperação e sessões. Passkeys e MFA como opções planejadas; senha como alternativa se adotada, hash resistente a ataque offline no servidor, nunca senha reversível. Login por Google/Apple opcional sujeito a provedor, consentimento e prova de identidade; não confundir com acesso bancário. Não escolher tecnologia/fornecedor antes da revisão de custo, ameaça e recuperação.

## 2. Ciclo de vida e segurança

Estados distintos para conta (pendente de verificação, ativa, recuperação, restrita, encerrada) e sessão (não autenticada, autenticada, bloqueada localmente, expirada, revogada). Bloqueio local biométrico forte não substitui verificação remota, autorização criptográfica nem controle de acesso no servidor. Login bem-sucedido não desbloqueia automaticamente cofre se falta prova criptográfica. Credenciais e segredos nunca entram em prompts, logs, telemetria, exportações ou chat de IA. Limites de tentativas, respostas genéricas que evitam enumeração de contas, desafios de uso único e expiração; proteger inscrição, troca de e-mail/senha, recuperação e desvinculação de provedor.

Sessões de curta duração conforme política, renovação segura, rotação e revogação de tokens, proteção contra replay, armazenamento seguro nativo, não AsyncStorage para segredos. Listar dispositivos e sessões, último acesso quando disponível, encerrar uma/todas as sessões remotas, alertar sobre novo dispositivo ou mudança crítica, sem alegar localização exata não verificada. Logout remove credenciais/sessão e limpa caches sensíveis; não apaga cofre ou backup silenciosamente. Bloqueio por inatividade/background preserva gates existentes. Operações sensíveis exigem step-up vinculado à ação, sessão, titular, expiração e autorização determinística. Autorização por objeto e titular, nunca confiar no ID recebido do cliente sem verificação.

Recuperação da conta de identidade e recuperação do cofre cifrado são processos distintos. Reset de senha/e-mail não fornece chaves de dados nem ignora E2EE/anti-rollback. Definir fator de recuperação independente, códigos de recuperação ou dispositivo autorizado conforme desenho validado, perda total de fatores explicitamente tratada; jamais recuperar por perguntas fracas ou decisão de IA. Troca de aparelho, perda de biometria, reinstalação, rotação de chaves, restauração e migração seguem SEC-05K/P0 e QA físico. Não prometer acesso recuperável se as chaves necessárias foram perdidas. Sem custódia oculta de chaves pelo backend.

## 3. Central de conta

Perfil: nome/apelido, foto opcional, e-mail verificado, idioma, preferências e acessibilidade. Alterar credenciais e vinculações com reautenticação. Configurar biometria, passkeys/MFA quando implementados, sessões/dispositivos, alertas de segurança, permissões de agentes, consentimentos independentes para memória, Academy contextual, sincronização, notificações e modelos remotos. Exportação e exclusão de dados/conta com confirmação reforçada, informar alcance, backups, retenção legal aplicável e consequências; sem prometer exclusão instantânea de cópias externas. Separar excluir perfil, limpar memória de IA e encerrar conta. Não perder dados locais por erro de rede. Não pedir dados reais antes dos gates.

Guardião Raul pode explicar alertas e orientar recuperação por fluxos oficiais; Dante revisa disponibilidade e integrações. Nilo e demais agentes não recebem senhas, OTPs, chaves, tokens ou poder de autenticar, recuperar ou suspender conta. Nenhuma personalidade contorna política. Notificações exibem identidade correta do agente ou sistema, sem revelar valores ou segredos em tela bloqueada.

## 3.A. Identity Security Fabric — expansão avançada

**Requisito de aprofundamento solicitado em 30/11/2026. Proposta de engenharia, ainda não implementada.** A experiência deve permanecer simples; complexidade interna só é aceita quando reduz risco, melhora recuperação ou permite verificação. As decisões de fornecedor, algoritmos concretos, parâmetros e compatibilidade Android são condicionadas à revisão técnica e aos gates P0. Não criar criptografia própria.

### A. Modelo de identidade e cadastro transacional

Separar SubjectId opaco e imutável, AccountId, DeviceId, CredentialId, VaultId, SessionId e ConsentId; cada identificador tem namespace, escopo, estado e regra de ciclo de vida. Catálogo de dispositivos e fatores por titular, vínculo explícito de credencial à conta, revisão de versões e propriedade em cada recurso. Nome, foto, e-mail e preferência de IA são atributos editáveis, nunca chaves de autorização.

Cadastro em máquina de estados: iniciado → desafio emitido → prova validada → identidade ativa; fluxos de expiração, cancelamento e recuperação separados. Vincular desafios de verificação a finalidade, titular pretendido, canal, expiração e uso único. Reservas de identidade, unicidade e commit atômico devem resistir a concorrência, repetição e falha no meio da operação. Não fundir contas pelo e-mail de provedor; exigir sessão e autenticação reforçada de ambas as identidades para vinculação quando aplicável. Proteger normalização de e-mail sem supor regras de alias de todos os provedores. Permitir reenvio com limites e respostas neutras. Nunca enviar segredos ou revelar se uma conta existe em endpoint público.

### B. Credential & Factor Engine

Passkeys baseadas em WebAuthn/FIDO2 como direção preferencial, condicionadas a suporte do provedor e Android; validar desafio, origem/RP, assinatura, associação à conta e verificação do usuário por biblioteca revisada. Autenticação federada opcional com OIDC/OAuth, Authorization Code + PKCE, state/nonce, issuer/audience e vinculação explicitamente verificada; não usar token de acesso de terceiro como prova genérica de login. MFA configurável com fatores independentes conforme threat model; distinguir passkey sincronizada, chave vinculada a hardware, TOTP e código de recuperação. E-mail de verificação não é automaticamente segundo fator forte. Não impor SMS como único mecanismo de recuperação.

Quando senha for suportada, política de comprimento, frases-senha, bloqueio de senhas conhecidamente comprometidas sem enviar senha em claro, hash dedicado com sal e parâmetros versionados (Argon2id como candidato sujeito a revisão), migração de parâmetros no login, compatibilidade com gerenciadores e colagem. Não exigir trocas periódicas arbitrárias; exigir mudança diante de comprometimento. Códigos de recuperação de uso único, armazenamento protegido e regeneração revogando lote anterior. Registro e remoção de fatores exigem reautenticação proporcional e aviso aos canais já verificados; impedir remoção do último fator recuperável sem fluxo específico. Nenhum agente manipula material de credencial.

### C. Adaptive Access & Risk Engine

Decisão determinística baseada em sinais mínimos e explícitos: dispositivo novo/revogado, prova inválida, tentativas repetidas, sessão antiga, alteração de fator, operação sensível e sinais técnicos de integridade quando disponíveis. Resultado ALLOW, STEP_UP, TEMPORARY_HOLD, DENY ou UNKNOWN com razão auditável. Não inferir fraude de IP, viagem, VPN, root, mudança de aparelho ou ausência de sinal; não usar renda, gênero, idade presumida ou personalidade como pontuação de identidade. Atenuar credential stuffing com limites por conta/canal/origem, backoff e controles contra bloqueio abusivo de terceiros. Respostas externas genéricas, avisos acionáveis ao titular, política de recuperação e revisão. Nenhuma decisão de IA autentica, bloqueia definitivamente ou recupera conta; Raul apenas explica resultado de política. Sinais de integridade são auxiliares, não substituem prova criptográfica.

### D. Session, Device & Revocation Fabric

Sessões independentes por dispositivo e titular, token de acesso limitado por audiência, escopo e validade; refresh token rotativo, detecção de reutilização, armazenamento seguro, revogação de família e política de concorrência legítima. Não guardar bearer token em logs, URLs ou AsyncStorage. Desafios de posse de chave do dispositivo e tokens vinculados ao emissor/dispositivo quando arquitetura suportar; avaliar DPoP ou mecanismos equivalentes por biblioteca auditada. Inventário de sessões, último acesso com precisão declarada, dispositivo confiável revogável, encerramento remoto e revogação de todos os fatores/sessões quando comprometidos. Separar epoch de credencial, sessão, dispositivo e cofre; invalidação não pode depender só de cache local ou relógio do cliente. Aplicar limites de sessão inativa e absoluta, reautenticação por operação, sincronização segura de estado, proteção contra rollback. Offline: acesso local somente se cofre autorizado; não fingir que revogação remota foi recebida enquanto sem rede. Ao reconectar, revalidar sessão antes de qualquer operação remota.

### E. Transaction Authorization & Consent Gateway

Autenticação de identidade, autenticação local, autorização de objeto, consentimento de finalidade e autorização de operação são controles independentes. Central de políticas determinísticas, deny-by-default, menor privilégio e verificações no servidor e na fronteira nativa relevante; nenhuma UI ou LLM é autoridade. Ações críticas (exportar, alterar e-mail/fator, vincular dispositivo, apagar conta, restaurar backup, preparar/confirmar pagamentos se futuramente suportados) exigem prova recente ligada ao titular, dispositivo, sessão, ação, recurso, versão e conteúdo efetivamente confirmado; para pagamento, incluir valor/destinatário e validade. Desafio único, consumo atômico, idempotência, revogação concorrente e confirmação explícita; modificar conteúdo invalida autorização. Sem confundir preparo com execução. Consentimentos versionados por finalidade, política, prazo e escopo; revogação impede novas operações e cancela pendências quando possível; resultados tardios não reativam acesso.

### F. Vault & Key Lifecycle

Reutilizar Keystore/CryptoObject, SQLCipher e contratos de recuperação nativos; não declarar hardware-backed sem evidência. Separar chaves por função (dados, wrapping, dispositivo, assinatura/recuperação conforme arquitetura), IDs/versões e políticas; evitar uso cruzado de chave e criptografia artesanal. Proteção de dados em repouso e transporte, rotação e migração com diário transacional, checkpoint, validação e recuperação de interrupção. Segredos somente nos limites autorizados, limpar buffers/caches quando viável sem prometer eliminação perfeita de memória. Backup cifrado com integridade autenticada, restauração testada, detecção de rollback conforme SEC-05K e autoridade independente quando exigida. Login, reset de senha ou nova biometria não substituem a chave de cofre. Não introduzir escrow oculto ou recuperação administrativa capaz de contornar E2EE. Explicar limites em dispositivo comprometido ou desbloqueado e perda de fatores.

### G. Recovery, Incident & Device Transfer

Fluxos independentes para recuperar identidade, recuperar cofre e migrar dispositivo. Estado de recuperação, prova independente, reautenticação, notificação em canal prévio, revogação apropriada, revalidação após mudanças de credenciais, revisão de riscos e tratamento de disputa. Transferência entre aparelhos com desafio/QR de pareamento não contendo chave em claro, autenticação mútua e autorização de titular; protocolo só após revisão criptográfica. Não confiar em e-mail coincidente, foto, perguntas pessoais ou atendimento por IA. Tratar aparelho perdido, fator removido, relógio incorreto, reinstalação, perda de acesso a e-mail, comprometimento de provedor, falha parcial, perda de rede, recuperação simultânea e perda irreversível de chaves. Fornecer instruções claras e saída segura, sem prometer recuperação universal. Modo de incidente revoga acessos remotos conforme prova válida, preserva evidência minimizada, orienta troca de fatores e não apaga dados por suspeita automática.

### H. Privacy, Account Isolation & Lifecycle

Isolar cofre, memória de IA, configurações de agentes, histórico de chat, Academy, relatórios, notificações e caches por titular. Controle de acesso por objeto e finalidade com testes de IDOR, cache cruzado, troca de perfil e filas atrasadas. Troca de usuário fecha sessão/cofre anterior, limpa apresentação e invalida operações em voo. Não criar perfil compartilhado/familiar sem contrato próprio e autorização de cada titular. Minimização, retenção declarada, exportação autorizada, retificação e exclusão com estados verificáveis, backups e exceções legais explicitadas; revisar legislação aplicável antes de produção. Não guardar CPF/documentos se desnecessários. Permitir modo local sem dependência de conta remota. Permissões administrativas separadas, privilégio temporário e auditado, dupla revisão para alterações críticas de infraestrutura; suporte nunca solicita senha ou OTP nem lê cofre E2EE.

### I. Backend Resilience & Security Operations

Provedor e hospedagem ainda não selecionados. Serviço de identidade com limites de confiança, controle de acesso no servidor, migrações versionadas, segredos gerenciados fora do repositório, ambientes dev/test/prod isolados, TLS e políticas de validação de transporte. Não expor endpoint administrativo ao aplicativo. Outbox/idempotência para eventos, concorrência transacional e consistência de revogação; filas com reprocessamento seguro, falha fechada para ações sensíveis e comportamento offline explícito. Monitorar disponibilidade, expiração de certificados, erros, abusos e anomalias por métricas minimizadas. Auditoria sem tokens, senhas, chaves, OTPs, conteúdo financeiro ou prompts sensíveis; proteção de integridade, retenção, acesso e revisão. Plano de incidentes, rotação de segredos, backup/restauração, teste de desastre, rollback compatível com esquema, manutenção, custos e limites. Não prometer serviço ativo 24/7 antes de infraestrutura, operação e testes reais.

### J. UX segura, acessível e integrada

Login de baixa fricção com passkey ou fatores suportados, preenchimento automático seguro, alternativas acessíveis e mensagens que não vazam existência de conta. Central de segurança mostra estado verificável de fatores, dispositivos, sessões, recuperação, consentimentos e últimos eventos; explicar por que step-up foi solicitado. Não apresentar indicador verde para sinal desconhecido. Notificações de segurança distinguem emissor de sistema e Raul, com nome/foto quando suportado e sem segredos na tela bloqueada. Links de recuperação e notificações usam destinos validados, sem autorização financeira por toque. Configuração de biometria, bloqueio, troca de conta, saída e recuperação não depende de chatbot nem de rede quando a operação for estritamente local. Modo de privacidade, acessibilidade, navegação por leitor de tela, mensagens de erro, recuperação de estado e QA em Android real. Identidade visual final permanece em 5.V.

### K. Gates e evidências

Aprofundar AUTH-01 a AUTH-10 por subcontratos abaixo, sem substituir a ordem atual AI-01. Os nomes de mecanismos são propostas técnicas; verificar versões e suporte com documentação oficial na implementação. Não afirmar conformidade, resistência absoluta ou nível bancário sem avaliação independente. Definir métricas antes de homologar (latência, recuperação, taxa de falha, revogação, precisão de auditoria, ausência de exposição de segredos). Usar testes de unidade, integração real, propriedade, concorrência, fuzzing de parsers e protocolos, dispositivos físicos, interrupção de energia/rede, restauração, segurança de API e revisão independente. Testar também acesso cruzado, confused deputy, replay, troca de sessão, autorização após revogação, vinculação maliciosa, duplicidade de cadastro, bloqueio abusivo e impossibilidade de agentes elevar escopo. Nenhum resultado sintético substitui QA de produção.

| Subetapa | Entrega planejada |
| --- | --- |
| AUTH-01.A | Grafo de identidade, namespaces, threat model e estados |
| AUTH-02.A | Cadastro transacional, verificação, unicidade e antiabuso |
| AUTH-03.A | Passkeys, federação, MFA, credenciais e recuperação de fatores |
| AUTH-03.R | Política de acesso adaptativo explicável |
| AUTH-04.A | Sessões rotativas, dispositivos, revogação e concorrência |
| AUTH-04.T | Autorização vinculada à operação e gateway de consentimento |
| AUTH-05.A | Ciclo de vida criptográfico do cofre e chaves |
| AUTH-06.A | Recuperação independente, incidente e transferência de aparelho |
| AUTH-07.A | Isolamento de titulares, privacidade, portabilidade e exclusão |
| AUTH-08.A | Infraestrutura, auditoria, resiliência, segredos e operação |
| AUTH-09.A | Central de segurança, acessibilidade e UX de acesso |
| AUTH-10.A | Homologação adversarial, física e revisão independente |

## 4. Etapas de implementação

| ID | Entrega | Aceite mínimo |
| --- | --- | --- |
| AUTH-01 | Inventário e threat model de identidade | Reutilizar auth-core e módulos nativos; mapear contas, titular, cofre e dependências, decisões de arquitetura explícitas |
| AUTH-02 | Cadastro e verificação | Estados, validação, minimização, duplicidade, expiração, replay, anti-enumeração, acessibilidade; fixtures sintéticas |
| AUTH-03 | Login e fatores | Contratos de credenciais, passkeys/MFA quando suportados, limites de tentativa, vínculo com identidade; provedor revisado antes da integração |
| AUTH-04 | Sessões e dispositivos | Tokens, revogação, rotação, concorrência, isolamento entre usuários, logout e step-up por operação |
| AUTH-05 | Cofre e biometria | Reutilizar Keystore/SQLCipher, lifecycle, bridge nativa, falha fechada; login não substitui chaves |
| AUTH-06 | Recuperação e migração | Separar reset de credencial de recuperação E2EE; troca de dispositivo, restauração, revogação e anti-rollback dependentes dos gates |
| AUTH-07 | Perfil, consentimento e isolamento | Conta, privacidade, memória, Academy, agentes, portabilidade/exclusão, escopos por titular |
| AUTH-08 | Backend e integrações opcionais | Contrato servidor, controle de acesso, gerenciamento de segredos, verificação de e-mail, provedores de login opcionais, TLS, auditoria e custos; sem credenciais reais em código |
| AUTH-09 | UI e experiência de conta | Cadastro, login, recuperação, onboarding, sessões, erros e acessibilidade; Fase 5.V define identidade visual definitiva |
| AUTH-10 | Homologação e liberação | Testes adversariais, isolamento, replay, sessão revogada, perda de rede, recuperação, migração, QA físico, auditoria e gates obrigatórios |

## 5. Ordem, dependências e testes

AUTH é uma trilha transversal da base confiável e integrações autorizadas. Contratos e testes isolados podem ser desenvolvidos sem alterar a próxima entrega AI-01; antes de integrar contas reais, concluir AUTH aplicável e gates P0. Backend remoto e sincronização dependem da Fase 4 e da definição de fornecedor; UI final na Fase 5.V. Não confundir AUTH com conta bancária/Open Finance. Testar acesso cruzado entre titulares, troca de identidade, enumeração, revogação concorrente, expiração, perda de conexão, replay, autenticação cancelada, restauração antiga, dados apagados, consentimento revogado, fluxo offline e tentativa de agente de escalar privilégio. A homologação de segurança, CI, QA físico e lançamento são provas distintas. Nenhum APK de instalação até solicitação explícita.
