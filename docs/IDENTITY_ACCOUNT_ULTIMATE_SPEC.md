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
