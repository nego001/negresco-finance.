# R00 — Auditoria mestre e fila de fechamento (02/12/2026)

Base técnica congelada `a9501d6431182e19513a24df141ff41cccababc5`. main `0b751fddfac98ea9e27a01db92d3c7a7e1dd378b`. Produção HOLD. Registro anterior: `2bac4aecf9536e7bd407acfef85545d019a68770`. Inventário estrutural e backlog reconciliado; não constitui auditoria independente linha a linha, certificação ou autorização para merge, APK, OTA, instalação, release ou dados reais.

## Evidências atualizadas
- Árvores Git recursivas retornadas sem truncamento: base 1810 entradas, 1662 arquivos/objetos não-tree; main 119 entradas, 84 arquivos/objetos não-tree. 1578 adicionados, 20 modificados, 0 removidos, 64 iguais. 403 branches no inventário paginado anterior. 115 PRs abertas (100+15), todas draft, 19 issues abertas (4+15). Inventário de metadados não demonstra integração de cada PR.
- AI-06.22 run 46802644122 concluída success, head idêntico à base técnica: 6/6 jobs obrigatórios success; três emuladores skipped. 2825/2825 contratos registrados na auditoria anterior, não reexecutados aqui.
- PR #146: seis caminhos comprovadamente ausentes na árvore da base: workflow phase1-physical-qa-apk.yml, docs/security/P0_PHASE1_PHYSICAL_QA_2026-11-30.md, tooling/android/{phase1_physical_qa_apk.sh,phase1_qa_manifest.py,phase1_qa_manifest_test.py,phase1_qa_startup_smoke.sh}. Atividade biométrica idêntica, atividade financeira divergente. Preservar documento histórico sem atribuir evidência a outro SHA; portar scripts apenas após revisão. #148: dois commits divergentes, blobs de correção iguais conforme auditoria anterior.
- CRÍTICO: main ainda contém contents:write e publicação GitHub Releases no workflow android-apk.yml; rota manual OTA preview também presente. PR #85 propõe firewall, mas base técnica está 2402 ahead/10 behind do seu head e PR segue draft. Tratar primeiro, revisar CI e controles antes de qualquer integração; nenhum merge automático. Não disparar APK/OTA. #86: 23 prereleases públicas (21 candidatos + 2 P0); revisão de hashes, certificados, OTA, distribuição e comunicação pendente. Não apagar releases automaticamente.
- #83: lockfile mobile presente (v3), node-forge 1.4.4, Expo 54.0.38 na base. Não repetir M119; confirmar advisories atuais, alcance e provenance no artefato exato antes de fechar issue. A issue histórica descreve 1.4.0; não usar como prova de vulnerabilidade atual de 1.4.4.
- #120 e #126: M118 já registrou 2/2 PDFs, dois retornos seguros e mesmo PID em Debug Android 9; M149 integrou candidato e lock em branch isolada. Falta repetição no Release/candidata exata e QA físico, não declarar causa-raiz encerrada.
- PRs #6/#14/#125 ancestrais da base (behind 0); #17 diverge 13 commits, #23 diverge 2, #85 diverge 10; reconciliar conteúdo sem restaurar versões antigas. #136–149: nove de onze PRs prioritárias ancestrais e duas divergentes conforme registro anterior.
- Roadmaps históricos têm estados desatualizados (SEC-05K, M185, AI-05.4E planejada, AI-06.1–5); manter requisitos originais e usar evidência datada, nunca status antigo como comando para repetir trabalho.

## Fila única — critérios de aceite
| Gate | Pendências a resolver (ordem interna) | Aceite |
|---|---|---|
| R00 | 1. Firewall #85 e risco #86: revisão e proposta isolada, sem publicação. 2. Reconciliar #146/#148/#17/#23 e demais PRs por conteúdo. 3. Mapa de integração e baseline candidata | Inventário por SHA, CI final, decisão documentada por divergência; nenhum caminho de distribuição inadvertida |
| R01 | P0-1/2: bridge native, cofre SQLCipher, biometria por operação, chaves e WAL, backup/restore/migração, cancelamento, kill/restart, privacidade, Guardião #120/#126 | QA instrumentado e físico sintético na candidata exata, falha fechada e recuperação |
| R02 | P0-3 SEC-05K: autoridade independente, anti-rollback, recibos, recuperação entre aparelhos | Autoridade externa demonstrada ou decisão explícita de escopo local limitado |
| R03 | P0-4/5/6: certificado permanente, atualização segura, QA-01..40, dependências #83, releases #86, SBOM, permissões, logs, OTA | Evidência física e de artefato, riscos críticos encerrados; autorização específica posterior |
| R04 | AUTH-01..10 e AUTH-01.A/02.A/03.A/R/04.A/T/05.A/06.A/07.A/08.A/09.A/10.A; AI-05.4F.20 cofre nativo dos agentes | Identidade/isolamento/consentimento/recuperação; backend remoto depende R15; sem contas reais antecipadas |
| R05 | FIN-01..06 + FIN-02.S: contas, transações, recorrências, assinaturas, cartões, faturas, metas, perfil, PDF/Excel | CRUD persistente e reconciliação em centavos sem dupla contagem |
| R06 | INT-01..13: caixa, crédito, dívida, carreira, metas, compra, stress, reserva, comportamento, auditoria, memória, advisor INT-12.2 e Academy INT-13.2 | Cálculo reproduzível, cenários, incerteza e integração |
| R07 | AI-01..04, AI-01.P.1/2A–C/3A–D/4A–E: catálogo 17, expressão, ficção, social, contexto, memória e ferramentas | Isolamento, autorização e firewall ficção/finanças; não confundir contrato com agente ativo |
| R08 | NCIF AI-05.5A/B/C/D, 5.6A/B/C, 5.7/7B/8 (IDs completos AI-05.6A etc.): síntese, alternativas, estratégias, contrafactuais, limites, auditoria, deliberação, integração, benchmark e handoff | 10 gates restantes; dependências R09/R10 podem manter homologação bloqueada, não criar expansão paralela |
| R09 | AI-06 Guardião: validação, adversarial, evidência e autorização | Testes negativos, cálculo determinístico, falha fechada |
| R10 | AI-07: modelos reais, provider autenticado, streaming/fallback, benchmarks inéditos, consumo e qualidade; melhor resultado histórico 4/17 | Limites predefinidos, inferência real, hardware, segurança e qualidade; sem alegações de ganho não medido |
| R11 | AI-08/09 documentos, OCR, pesquisa, ofertas, jogos e fontes | Proveniência, consentimento, resultados verificáveis |
| R12 | AI-10/P/P.1/P.2A–C/P.3A–B/P.4A–B/N: chat, voz, memória, compressão AI-06.23 adiada, notificações, social, controles | Persistência protegida, QA integrado, autorias e acessibilidade |
| R13 | AI-11.A01..A12 + A06.R/A08.R: currículo 6 níveis/24 módulos propostos, provas, projetos, domínio, adaptação e professores | Qualidade pedagógica, persistência, privacidade e testes de transferência |
| R14 | AI-12, INT-14/14.N/15/16: qualidade transversal, alertas, modos, saúde financeira, otimização nativa | Medidas reais CPU/GPU/RAM/energia/latência e QA, consentimento, casos inéditos |
| R15 | Fase 4: PDF/CSV/OFX, OCR, dedupe/reversão, sync, backup opcional, Open Finance/Pix/investimentos autorizados | Provedor, revisão técnica/legal, consentimento revogável, modo manual preservado |
| R16 | Fase 5/5.V: seis layouts, logo, design system, App.tsx, acessibilidade, Android/iOS/Windows/Linux | Aprovação visual, QA físico e release autorizado |

Gates de execução e integração são distintos: se um aceite de R08 depende de R09/R10, registrar dependência; executar apenas pré-requisito estritamente necessário, retornar e fechar R08; não declarar conclusão antecipada. Nenhum percentual global inferido de testes.

## Inventário completo das PRs abertas (classificação preliminar, não revisão de patches)
| PR | Gate | Head SHA | Título |
|---|---|---|---|
| [#6](https://github.com/nego001/negresco-finance./pull/6) | R01 | `731e772ea5a9a363f2111c0c1913c628ec907fa6` | fix(security): impedir leitura atrasada de desativar bloqueio local |
| [#14](https://github.com/nego001/negresco-finance./pull/14) | R01 | `e9a0002a53f767b4ad793b14b40b30c61979b73a` | test-release: Negresco Finance 3.1.3 security preview (APK validado, sem merge) |
| [#17](https://github.com/nego001/negresco-finance./pull/17) | R07/R12 | `6361a3f95eae06b5a9e4388679f2df721f18d9d0` | docs: plano futuro de IAs sociais e processos vivos adaptado ao Negresco Finance |
| [#23](https://github.com/nego001/negresco-finance./pull/23) | R04/R07/R15 | `177df8c2a89b0a5c762de54e51a43b8dd81d8757` | docs: visão do Negresco Finance, 17 IAs, Open Finance e recuperação segura |
| [#34](https://github.com/nego001/negresco-finance./pull/34) | R03 | `9055604f3955e4d18aadd2bcefb8e9bea129af8b` | security(P0-1): bloquear symlinks e compactação suspeita no ZIP de distribuição |
| [#35](https://github.com/nego001/negresco-finance./pull/35) | R03 | `72a6be64e666e9d3b14a0369240557ad0cc7d46d` | security(P0-1): proibir publicar APK Debug sem assinatura estável |
| [#36](https://github.com/nego001/negresco-finance./pull/36) | R03 | `96e028e9ee5a3909f7108080a1a5cf7900582e66` | security(P0-1): reverificar certificado e ZIP no job de publicação |
| [#37](https://github.com/nego001/negresco-finance./pull/37) | R03 | `9ad9b6a12c9488c02b2afb7e25f7b8ec90fd65f7` | security(P0-1): manter release privada até validar todos os assets |
| [#38](https://github.com/nego001/negresco-finance./pull/38) | R03 | `071e2d8be8ddd042f5718a009c4680eb01c784e0` | security(P0-1): bloquear tags reutilizadas e validar SHA-256 remoto da release |
| [#39](https://github.com/nego001/negresco-finance./pull/39) | R03 | `cceff563b39334cbb53d716de154fc9cd95060d2` | security(P0-1): vincular tag Git ao SHA antes da release draft |
| [#40](https://github.com/nego001/negresco-finance./pull/40) | R03 | `12f570a7e3fd5b85bc0c0cbe7d64f79975685fd9` | security(P0-1): bloquear publicação sem releases imutáveis verificadas |
| [#41](https://github.com/nego001/negresco-finance./pull/41) | R03 | `2f71095b65a49f51f9ec90510600c44cb2fa78b1` | security(P0-1): leitura imutável isolada e verificação dupla antes de publicar |
| [#42](https://github.com/nego001/negresco-finance./pull/42) | R03 | `bd577e1146ab6d4ad27a5acbb21ce37c09a849e7` | security(P0-1): impedir colisão com releases públicas ou drafts privados |
| [#43](https://github.com/nego001/negresco-finance./pull/43) | R03 | `32956ade222f312906a9d8c98db54d9658d65be0` | ci(P0-1): repetir somente resolução Gradle após HTTP 429 do Maven |
| [#44](https://github.com/nego001/negresco-finance./pull/44) | R03 | `e5a880a73ab87fa5370046703c020fc3de724da7` | security(P0-1): auditar imutabilidade, identidade e SHA256 após publicar release |
| [#45](https://github.com/nego001/negresco-finance./pull/45) | R03 | `faa41fdd1d3b5be0b5fd06d197254531281055f2` | security(P0-1): conferir draft e SHA256 pela API REST antes de publicar |
| [#46](https://github.com/nego001/negresco-finance./pull/46) | R03 | `782c39bdab3a71d61fb86d63f3befbe457bba065` | security(P0-1): usar SHA256 REST como autoridade de assets, sem depender do JSON da CLI |
| [#47](https://github.com/nego001/negresco-finance./pull/47) | R03 | `248f13ec15b864896138a5cc3078b00af517dcbe` | security(P0-1): validar manifesto SHA256 e arquivos exatos antes de publicar APK |
| [#48](https://github.com/nego001/negresco-finance./pull/48) | R03 | `569f718a03b87f56414eb0ed1f687e2e33a967cd` | security(P0-1): validar pacote, versão e biometria do APK no publicador privilegiado |
| [#49](https://github.com/nego001/negresco-finance./pull/49) | R03 | `578f70ddfba6db2d261a87a505a6ccf06c95d766` | security(P0-1): impedir APK com backup, debug ou testOnly no publicador |
| [#50](https://github.com/nego001/negresco-finance./pull/50) | R03 | `e572be7675e30e5df0beab577759e04a02beb466` | security(P0-1): excluir dados financeiros de backup e transferência Android 12+ |
| [#51](https://github.com/nego001/negresco-finance./pull/51) | R03 | `f58c0f6ed94196ab941695488f6cd4d71f3e3f98` | security(P0-1): exigir recursos de exclusão de backup também no publicador privilegiado |
| [#52](https://github.com/nego001/negresco-finance./pull/52) | R03 | `5cbe6be64dac28fce49cedbbba3fb8e5434513d4` | security(P0-1): bloquear HTTP não criptografado no Android e validar APK no publicador |
| [#53](https://github.com/nego001/negresco-finance./pull/53) | R03 | `f19e8853c8fcd333e468ae7534af062fac6eb8dd` | security(P0-1): auditar XML de rede compilado dentro do APK Android |
| [#54](https://github.com/nego001/negresco-finance./pull/54) | R03 | `cc9d984400b47e5770f53fe23d456730b8dafd7a` | security(P0-1): reauditar XML de rede compilado no publicador privilegiado |
| [#55](https://github.com/nego001/negresco-finance./pull/55) | R03 | `8550904e40f1b47007ba80e65c2436098c5f3a8d` | security(P0-1): auditar regras de backup e transferência compiladas dentro do APK |
| [#56](https://github.com/nego001/negresco-finance./pull/56) | R03 | `989d42c3d17a0e41d3c5fbaa1b20549fec6c4929` | security(P0-1): revalidar XMLs compilados de backup no publicador isolado |
| [#57](https://github.com/nego001/negresco-finance./pull/57) | R03 | `e7719d17b21e6069e0e3a1d191d38949271c4868` | security(P0-1): impedir release estável com atualizações Expo OTA sem assinatura |
| [#58](https://github.com/nego001/negresco-finance./pull/58) | R03 | `dc5f9d5062727545913767c47e586a0a95f2abd1` | security(P0-1): comprovar assinatura OTA no AndroidManifest gerado |
| [#59](https://github.com/nego001/negresco-finance./pull/59) | R03 | `bda05860d90fe1cca3d798e8732352b096a84d36` | security(P0-1): auditar assinatura OTA no AndroidManifest binário do APK |
| [#60](https://github.com/nego001/negresco-finance./pull/60) | R03 | `dc26063823d428057b9c16b9a52f6eb2a6c69884` | security(P0-1): revalidar assinatura OTA compilada no publicador isolado |
| [#61](https://github.com/nego001/negresco-finance./pull/61) | R03 | `63650e244c2d86c3b0778e7f50b170b0233d73a0` | security(P0-1): isolar canal OTA de producao e verificar rota no APK |
| [#62](https://github.com/nego001/negresco-finance./pull/62) | R03 | `9dcb312f9f18fa7f1e9521c48f45b7a4d1c2b651` | security(P0-1): impedir traducao da runtimeVersion OTA no Android |
| [#63](https://github.com/nego001/negresco-finance./pull/63) | R03 | `a9ef7b384075473a10e2344186c70780504187fd` | security(P0-1): provar runtime OTA sem variantes locais no APK compilado |
| [#64](https://github.com/nego001/negresco-finance./pull/64) | R03 | `201c5bab132eccd92442f0dace9676e4cb0f9edb` | security(P0-1): reauditar runtime OTA compilada no publicador isolado |
| [#65](https://github.com/nego001/negresco-finance./pull/65) | R03 | `c2691e874b8cbec7119981e65b5d6542a9f3e345` | security(P0-1): reauditar APK baixado em job sem privilégios |
| [#66](https://github.com/nego001/negresco-finance./pull/66) | R03 | `3df8f67b4b8f5031f3a9a604bf07903a1f998f55` | security(P0-1): validar isolamento OTA preview no APK baixado |
| [#67](https://github.com/nego001/negresco-finance./pull/67) | R03 | `d962d9fb6194ff576f8e3680facc20feacdca450` | security(P0-1): bloquear APIs de override OTA no código mobile |
| [#68](https://github.com/nego001/negresco-finance./pull/68) | R03 | `c11901415178e08be40e2e5f30aa3a564b586d3b` | security(P0-1): conferir assets/app.config contra a política OTA do APK baixado |
| [#69](https://github.com/nego001/negresco-finance./pull/69) | R03 | `c952529eb7579821309a5f67010296bb95bcdfe2` | security(P0-1): bloquear builds estáveis sem npm lockfile revisado |
| [#70](https://github.com/nego001/negresco-finance./pull/70) | R03 | `6f6e8a42c3b741eb857a104e1d486b979a28eba2` | security(P0-1): gerar candidato de npm lock para revisão sem publicação |
| [#71](https://github.com/nego001/negresco-finance./pull/71) | R03 | `53953619f6f60bc94b5b85d7ec7d4a7cc88aaa73` | security(P0-1): bloquear release estável com avisos de segurança npm |
| [#72](https://github.com/nego001/negresco-finance./pull/72) | R03 | `d03ac0ca34424cfa000407bb018296d47ff24662` | security(P0-1): experimentar correção transitiva PostCSS sem alterar produção |
| [#73](https://github.com/nego001/negresco-finance./pull/73) | R03 | `4e064f5eb095fab272791e25f54d0d8907da98f7` | security(P0-1): compilar e reauditar APK isolado com PostCSS corrigido |
| [#74](https://github.com/nego001/negresco-finance./pull/74) | R03 | `5a912a235c7da1a33245f33b2adcc1e722067ef1` | security(P0-1): testar correção image-size 2.0.3 sem alterar produção |
| [#75](https://github.com/nego001/negresco-finance./pull/75) | R03 | `d6e764867fac219222886a05a4bb5f08e6b62377` | security(P0-1): compilar APK isolado com PostCSS e image-size corrigidos |
| [#76](https://github.com/nego001/negresco-finance./pull/76) | R03 | `e499ee4e651ffcf00777c667b9325aef3928857f` | security(P0-1): vincular SHA do APK ao lockfile npm e commit de origem |
| [#77](https://github.com/nego001/negresco-finance./pull/77) | R03 | `63de852adf708d07ac6fbda34c95a266357229f1` | security(P0-1): incluir SBOM npm CycloneDX verificável no APK de laboratório |
| [#78](https://github.com/nego001/negresco-finance./pull/78) | R03 | `34ce8dd0afe1d2381bb2dca8503efba5f70579f7` | security(P0-1): vincular advisories npm ao SBOM e APK baixado sem suprimir riscos |
| [#79](https://github.com/nego001/negresco-finance./pull/79) | R03 | `5e32a0b7dc421caa3137e4b631df625c9ba6c09e` | security(P0-1): comprovar caminhos npm até node-forge no APK experimental |
| [#80](https://github.com/nego001/negresco-finance./pull/80) | R03 | `41f885b5d9e4b94c52e7208eff538523b9edad06` | security(P0-1): incluir grafo completo de dependências npm no SBOM CycloneDX |
| [#81](https://github.com/nego001/negresco-finance./pull/81) | R03 | `079abb21ecd825a7125d11b21104277739ccf750` | security(P0-1): inventariar dependências nativas Android Gradle junto do APK |
| [#82](https://github.com/nego001/negresco-finance./pull/82) | R03 | `09c0de5ec93f046051fdbc92684646349ed41549` | security(P0-1): inventariar arquivos ELF/DEX reais empacotados no APK de laboratório |
| [#84](https://github.com/nego001/negresco-finance./pull/84) | R03 | `002234f22a1d7b3e2d537f77df8d7464770380e3` | security(P0-1): registrar hash do bundle Hermes real dentro do APK auditado |
| [#85](https://github.com/nego001/negresco-finance./pull/85) | R00/R03 | `1239ec888091dd315b1de4bd8461fcd929dd9325` | security(P0): bloquear publicação automática e assinatura estável sem auditoria na main |
| [#87](https://github.com/nego001/negresco-finance./pull/87) | R03 | `71795cf4859556ac63e047dba9e5eee621d8527f` | security(P0-1): inventariar nomes de módulos Metro sem divulgar sourcemaps |
| [#88](https://github.com/nego001/negresco-finance./pull/88) | R03 | `4b8588208f768af538d50dfa0369aa90f7bcba91` | security(lab): inventariar mapa Gradle vinculado ao APK real sem expor fontes |
| [#89](https://github.com/nego001/negresco-finance./pull/89) | R03 | `45f4ff22e75d53e2eb9ebcd55b274d3ed0bdb281` | security(lab): rastrear imports de node-forge nas ferramentas Expo do host |
| [#90](https://github.com/nego001/negresco-finance./pull/90) | R03 | `7e28cad78241abb552d33139fc06bc1512dcaf0c` | security(lab): classificar APIs criptográficas utilizadas no host Expo |
| [#91](https://github.com/nego001/negresco-finance./pull/91) | R03 | `61a5390498287eadc1e16858041d2aff1e771bea` | security(lab): auditar candidatos a publicKey.verify RSA no host Expo |
| [#92](https://github.com/nego001/negresco-finance./pull/92) | R03 | `afaa6a2e0d0d35c506a5e389d9637e2d714e3dcc` | security(lab): mapear referências a funções de certificados Expo no host |
| [#93](https://github.com/nego001/negresco-finance./pull/93) | R03 | `19de8de73f53dde86e213109ad337cc7925bcef5` | security(lab): rastrear fronteiras de importação e chamada de certificados Expo |
| [#94](https://github.com/nego001/negresco-finance./pull/94) | R03 | `b54475517a832d9f9c6abcfee5b204f8dc955b04` | security(lab): verificar supply chain do node-forge 1.4.1 contra upstream |
| [#95](https://github.com/nego001/negresco-finance./pull/95) | R03 | `102fcd55ee5f06d87c9d9e3b97b02196bb098295` | security(lab): gerar APK Android isolado com node-forge 1.4.1 |
| [#97](https://github.com/nego001/negresco-finance./pull/97) | R03 | `fcd193b1d865c99c25cdff4fa480be38de6ffc50` | security(lab): testar remoção de overlay e escrita legada do APK Android |
| [#98](https://github.com/nego001/negresco-finance./pull/98) | R03 | `55cccf495d2667c38dd677c2b87a70b0fbfb40c0` | security(lab): auditar procedência do node-forge 1.4.2 e regressão PEM Buffer |
| [#99](https://github.com/nego001/negresco-finance./pull/99) | R03 | `59a789ed3328fdd754eddeee8f995c29d9938c56` | security(lab): integrar Forge 1.4.2 com APK Android de permissões mínimas |
| [#100](https://github.com/nego001/negresco-finance./pull/100) | R01/R05 | `b74d37ec5edfe1f246c2260e07574563ba0c1706` | security(lab): cancelar compartilhamento de PDF após navegação ou bloqueio do Guardião |
| [#101](https://github.com/nego001/negresco-finance./pull/101) | R01/R05 | `76a22303bb0f608fc058f9a7bddc53bf22989435` | security(lab): eliminar PDFs abandonados apenas do cache privado do Guardião |
| [#102](https://github.com/nego001/negresco-finance./pull/102) | R01/R05 | `99dfe44bb1ecde2a9bcaa7b8c39bf021895149f0` | security(lab): remover permissões de leitura de mídia externa do Guardião Android |
| [#103](https://github.com/nego001/negresco-finance./pull/103) | R01/R05 | `b3ef017284229333ec9088d842b9472b69385b38` | test(lab): executar Guardião PDF real em emuladores Android 8 e 9 |
| [#104](https://github.com/nego001/negresco-finance./pull/104) | R01/R05 | `cd08521adfcf845f47873932e85cec87fc8e3d0e` | security(lab): distinguir falha de geração de PDF e compartilhamento nativo sem expor dados |
| [#105](https://github.com/nego001/negresco-finance./pull/105) | R01/R05 | `3df4e019e1579e6a1e9134612a736c194ddf1645` | test(lab): identificar fase real da falha de PDF em Android 8 e 9 |
| [#106](https://github.com/nego001/negresco-finance./pull/106) | R01/R05 | `53430a56ac5520c51201b847ec7562bcf8ded3ad` | test(lab): isolar falha do Expo Print com PDF mínimo sintético no Android antigo |
| [#107](https://github.com/nego001/negresco-finance./pull/107) | R01/R05 | `f4cc5605fb3b2b54308f3bfebe1edd950cacdf41` | test(lab): comparar impressão mínima e relatório real nos Androids 8 e 9 |
| [#108](https://github.com/nego001/negresco-finance./pull/108) | R01/R05 | `85c53f66713f9a274f0b8a806dd7105c5ff27c81` | test(lab): classificar falha PDF Android por foco da janela e WebView sem dados privados |
| [#109](https://github.com/nego001/negresco-finance./pull/109) | R01/R05 | `516eeba6a2cb5cac68ef2a2cb6944541fe13b701` | test(lab): comparar imagens Google APIs e default no PDF Android antigo |
| [#110](https://github.com/nego001/negresco-finance./pull/110) | R01/R05 | `79b1ef1e575aabea15482e164c2f0a2ff391f548` | test(lab): receber e renderizar PDF real do Guardião em app Android independente |
| [#111](https://github.com/nego001/negresco-finance./pull/111) | R01/R05 | `ba570076d2da3377bdf58971c7031a62c9828149` | test(lab): comprovar PDF inteiro não vazio e limpeza do cache em Android 8/9 |
| [#112](https://github.com/nego001/negresco-finance./pull/112) | R01/R05 | `e1d02670237420bbf4a6c152e3678c5b57758283` | test(lab): validar três páginas PDF e rejeição da página intermediária vazia (Android 8/9) |
| [#113](https://github.com/nego001/negresco-finance./pull/113) | R01/R05 | `c0b605d4984347ca9ff72bd57e1431d09a5786f0` | test(lab): auditar conteúdo e privacidade do HTML do Guardião antes do PDF |
| [#114](https://github.com/nego001/negresco-finance./pull/114) | R01/R05 | `bfffc12dd464181c82012bdcd7c8ceb9457352e2` | test(lab): conferir texto extraído de PDFs sintéticos do relatório Guardião |
| [#115](https://github.com/nego001/negresco-finance./pull/115) | R01/R05 | `64071d53baa59b10b4898dea00dbcde5e26dd0c0` | test(lab): extrair texto do PDF realmente compartilhado pelo APK Android 8/9 |
| [#116](https://github.com/nego001/negresco-finance./pull/116) | R01/R05 | `d23234b202509d5a0d66b24db587ac8e241a8dac` | test(lab): relatório PDF nativo de arrecadação inválida com 48 dígitos Android 8/9 |
| [#117](https://github.com/nego001/negresco-finance./pull/117) | R01/R05 | `9b0f78e8e2f8712e119310cddc6a84d2ab3d7a39` | test(lab): auditoria offline dos recibos ZIP de PDF Android 8/9 |
| [#118](https://github.com/nego001/negresco-finance./pull/118) | R01/R05 | `767ceb17a6c7b0c188bb039062edb16a4840067e` | test(lab): recusar recibos PDF falsificados e ZIPs inseguros antes do upload |
| [#119](https://github.com/nego001/negresco-finance./pull/119) | R01/R05 | `f7a84255f573c8863fad6b188f9a3dfd4b7509d6` | test(lab): bloquear vazamento do fixture formatado no texto do PDF Android |
| [#121](https://github.com/nego001/negresco-finance./pull/121) | R01/R05 | `755f6b1aab5b366b4939a5051555523ede482962` | test(lab): diagnosticar timeout do PDF Android 9 por categorias seguras |
| [#122](https://github.com/nego001/negresco-finance./pull/122) | R01/R05 | `2e694432375c86649c6fd8fc64e6f3c2ab6570d9` | test(lab): instrumentar fases pendentes do PDF sem expor dados |
| [#123](https://github.com/nego001/negresco-finance./pull/123) | R01/R05 | `65c9646a20f2eed503165ad70a6e95eea9e971cf` | security(lab): bloquear rótulos Guardião LAB no APK Release |
| [#124](https://github.com/nego001/negresco-finance./pull/124) | R01/R05 | `bcba380451971f05083c444afbcc3b9ab172722b` | security(lab): revalidar lifecycle após marcadores de PDF |
| [#125](https://github.com/nego001/negresco-finance./pull/125) | R01/R05 | `0df39d87f53bc4dea41ba4e8eb68e62141c97e3c` | test(lab): validar etapas PDF __DEV__ em Android 9 com Metro isolado |
| [#127](https://github.com/nego001/negresco-finance./pull/127) | R01/R05 | `6ab788909cff8327bb547c934670f4b03cfdb203` | M200–M202: isolated financial engine CI qualification (no merge) |
| [#128](https://github.com/nego001/negresco-finance./pull/128) | R01/R05 | `8a4608bc98f0b95e1b99ca5f80988c32386ced17` | M203: typed SQLCipher financial transaction adapter (lab only) |
| [#129](https://github.com/nego001/negresco-finance./pull/129) | R01/R05 | `21ac937e41554b591b95f6914b3687f144625bc9` | M204: atomic encrypted recovery assessment (lab only) |
| [#130](https://github.com/nego001/negresco-finance./pull/130) | R01/R05 | `a1759435965d101e8c50fce90aaf216a2af11c83` | M205: strict financial integrity verification (lab only) |
| [#131](https://github.com/nego001/negresco-finance./pull/131) | R01/R05 | `7b4360d16b2326a6d79abf0574dbb3aef88748f5` | M206: native financial authorization rehearsal (deny only) |
| [#132](https://github.com/nego001/negresco-finance./pull/132) | R01/R05 | `ac15ae40283536152fb9d254ab6502a42f64edae` | M207: scoped Android Keystore financial diagnostic bridge |
| [#133](https://github.com/nego001/negresco-finance./pull/133) | R01/R05 | `b58c20b2d5d6a417e5b08b3dcfca9e744ce36cc0` | M208: secure Expo production integration diagnostic |
| [#134](https://github.com/nego001/negresco-finance./pull/134) | R01/R05 | `f942458261aa208d3ce32ef45dbb7e0599a38fd3` | M209: financial readiness inventory and source audit |
| [#135](https://github.com/nego001/negresco-finance./pull/135) | R01/R05 | `4dfb68909bdf105a2db15e940f24aec1bf0854c9` | M210: secure storage provisioning policy rehearsal |
| [#136](https://github.com/nego001/negresco-finance./pull/136) | R01/R05 | `0eacb6f8d0ec2037069de11ddc5441ef189d9ab8` | M211: isolated authenticated SQLCipher storage candidate |
| [#137](https://github.com/nego001/negresco-finance./pull/137) | R01/R05 | `9ca8b9030fc2f4f5fc34f7ab7074da2ff14e2d84` | M212: non-destructive synthetic financial migration |
| [#138](https://github.com/nego001/negresco-finance./pull/138) | R02 | `04f0f5c25c0c7756ac0b06affb29414f0e0a82b2` | M213: signed migration authority diagnostic |
| [#139](https://github.com/nego001/negresco-finance./pull/139) | R03 | `e3509fe25e8c32e243b1847e964104ca5cfbf179` | M214: exact financial Android evidence and physical QA protocol |
| [#140](https://github.com/nego001/negresco-finance./pull/140) | R03 | `7c1cd1de928cd7ebe358bc67df0677ab5a734ec6` | M216: opt-in integrated physical biometric QA harness |
| [#141](https://github.com/nego001/negresco-finance./pull/141) | R03 | `f6359b8f2494c9a038b0bde82059d04ce159803c` | M217: fail-closed release candidate evidence consistency |
| [#142](https://github.com/nego001/negresco-finance./pull/142) | R03 | `f43afb79b69ec4b6de5552a4671c4e722ec18ff3` | M218: offline APK signature and identity verification |
| [#143](https://github.com/nego001/negresco-finance./pull/143) | R03 | `dbb007ce11fbdb9684ae3b95653e7f70f43ba573` | M219: capture reviewed Git source and dependency inputs |
| [#144](https://github.com/nego001/negresco-finance./pull/144) | R03 | `2506fcdfdd1a684254e9e1de3143ee7bad808c67` | M220: native dependency resolution and variant graph evidence |
| [#145](https://github.com/nego001/negresco-finance./pull/145) | R01 | `13e6d60f6ed5b504e2cc8c0cfed11dcea029612e` | Phase 1 closeout: functional native encrypted financial preview |
| [#146](https://github.com/nego001/negresco-finance./pull/146) | R01 | `c6378c68db74c4f138bc5f838e4295df69a35769` | Phase 1: isolated physical QA APK (no production release) |
| [#147](https://github.com/nego001/negresco-finance./pull/147) | R01 | `bcce4af35e77ca9800ee6003ff63969eebab91cc` | Fix physical biometric AES-GCM AAD ordering |
| [#148](https://github.com/nego001/negresco-finance./pull/148) | R01 | `3dd1231a75647e5292c6fc9293cf04f94385ad54` | Phase 1: physical QA form input and no-op editing corrections |
| [#149](https://github.com/nego001/negresco-finance./pull/149) | R05/R06 | `bc0c644d1b0449311770d08b955414d973943ad5` | Phase 2 preview: authenticated local financial insights |

## Inventário das issues abertas
| Issue | Gate | Título |
|---|---|---|
| [#1](https://github.com/nego001/negresco-finance./issues/1) | R01 | Fase 1 / SQLCipher nativo e zero-knowledge exclusivos do Negresco Finance |
| [#2](https://github.com/nego001/negresco-finance./issues/2) | R03 | Fase 1 / Assinatura Android permanente e atualização sem perda de dados |
| [#3](https://github.com/nego001/negresco-finance./issues/3) | R01 | Fase 1 / Validar bloqueio biométrico 3.1.1 no Samsung e proteger chaves no Keystore |
| [#4](https://github.com/nego001/negresco-finance./issues/4) | R01 | Fase 1 / Homologar SecureStore autenticado no Samsung antes de chaves SQLCipher |
| [#5](https://github.com/nego001/negresco-finance./issues/5) | R01/R03 | Fase 1 / Homologar privacidade de capturas e miniaturas no Android 3.1.2 |
| [#7](https://github.com/nego001/negresco-finance./issues/7) | R04/R15 | Negresco Finance Superapp / Identidade, IA, planos, créditos e segurança rigorosa |
| [#8](https://github.com/nego001/negresco-finance./issues/8) | R04 | Guardião Face / Verificação facial automática consentida no login |
| [#9](https://github.com/nego001/negresco-finance./issues/9) | R01/R03 | Guardião Anti-Captura / proteção de telas, gravações e privacidade contra câmera externa |
| [#10](https://github.com/nego001/negresco-finance./issues/10) | R01–R03 | P0 / Segurança de alto rigor para o Negresco Finance (gates pré-lançamento) |
| [#11](https://github.com/nego001/negresco-finance./issues/11) | R16 | Multiplataforma / Android, iOS, Windows e Linux com segurança por sistema |
| [#12](https://github.com/nego001/negresco-finance./issues/12) | R05/R15 | Catálogo mestre do Superapp / funcionalidades, sincronização e módulos futuros |
| [#13](https://github.com/nego001/negresco-finance./issues/13) | R16 | Design aprovado / seis layouts e personalização Negresco Finance |
| [#15](https://github.com/nego001/negresco-finance./issues/15) | R01–R03/R04 | Negresco Security Engine: implementar as dez frentes de proteção por gates |
| [#16](https://github.com/nego001/negresco-finance./issues/16) | R07/R12 | [BACKLOG FUTURO] IAs sociais, personalidades, Sala das IAs e processo vivo do Negresco |
| [#18](https://github.com/nego001/negresco-finance./issues/18) | R01 | Fase 1 / P0-1: integrar cofre SQLCipher nativo com autenticação biométrica por operação |
| [#83](https://github.com/nego001/negresco-finance./issues/83) | R03 | security(P0-1): acompanhar e eliminar node-forge vulnerável via Expo antes da release |
| [#86](https://github.com/nego001/negresco-finance./issues/86) | R00/R03 | security(P0): revisar 21 candidatos V3.1 e 2 prereleases P0 publicados |
| [#120](https://github.com/nego001/negresco-finance./issues/120) | R01/R05 | P0 laboratório Android 9: exportação PDF pode permanecer em 'Gerando PDF local...' sem abrir chooser |
| [#126](https://github.com/nego001/negresco-finance./issues/126) | R01/R05 | LAB Android 9 / barra inferior com bounds de acessibilidade inválidos antes do PDF bloqueia segundo ciclo |

## 20 arquivos modificados na árvore base em relação à main
- `.github/workflows/android-apk.yml`: main `b7aec83d55811a88563908e2d366044fc6cd4227` → base `10e4c4ffca38f036b636a9bd96311ae3637c7210`
- `.github/workflows/ci.yml`: main `e52efb9d2bb5884e4f5e38ec8a539671a3aa91a3` → base `a8bff6b004971fa9096872219a418ea58456c621`
- `.github/workflows/mobile-check.yml`: main `04ba211369048924cbf5e9ae004b2274fb1cb2a8` → base `63cc6894c1a838378d1ce660b28ca43476f39247`
- `apps/mobile/App.tsx`: main `202a860b8c4410c7b13e655e40d6e5e157ea0df4` → base `2a6139f8432e25b315fce3f5e404f8272f2817f9`
- `apps/mobile/app.json`: main `e78970d3e690cfd34f4840de586e621deac80a91` → base `8485dc4c50ceaa5ccc9eec902f14218297419aa0`
- `apps/mobile/package.json`: main `0e006c6fa1a67f84803ec3608d86b74bf543a6fe` → base `32e759b821ed326ea034e1f07ce20788f74fb9b7`
- `apps/mobile/security/localLockPolicy.ts`: main `e84bf5c5fbe23810f8d77c1ba2fd3615efb0f243` → base `100b925eb9e7c4638fc75e680059a105e85202f4`
- `apps/mobile/security/useLocalAppLock.ts`: main `8fcc0194f3e7df1074e1a5697c58502cebb9fdcf` → base `1b0370c8ea69a9295881ec77629ffef97e2edf1e`
- `docs/ANDROID_QA_V3.1.md`: main `878aa0a4bf23bd9bef0cc4deeff2353e24e1b944` → base `9c48788c54eaa5290ca82738624fc9670bece801`
- `docs/AUTHENTICATION.md`: main `d119cf9d0a7e982fb3c96f4df568ac98857d3821` → base `6e389946a5ca94d546613adb9fd3012c8090ec59`
- `docs/PHASE1_BASELINE.md`: main `e1931bbdfc8ad048082b346eec4175b3b1126341` → base `b56954be025904648b03d4c9b7d4c8e5dfb7e0be`
- `docs/RELEASE_PLAN.md`: main `4a47bcfebb5204692bec82ef591d1cf9e1f2ffdb` → base `f2495ea2472d3bee5a25ce0d220dfb1c5bc23829`
- `docs/ROADMAP.md`: main `2b8efc4ecc0315d71b7fd70df790211e755e9db5` → base `2078f625d061ccb073f096a00bf0e0e9afd95ca5`
- `docs/security/SQLCIPHER_ZERO_KNOWLEDGE_GATE.md`: main `86ddf0f5d0682fce02a0c8f7a2933620b5626616` → base `fa7950f872c14ba0800db6084120459f49559315`
- `tests/android-readiness.test.mjs`: main `e6f6e6afdac5cfd1dafdde5e1efa920021fb0639` → base `380a3b1d8913bc83999a7ab0228673d976f25103`
- `tests/android-signing.test.mjs`: main `4225194fdd7df44c3f491f6944bda418713ebfd0` → base `5a115a66b6360d81ad7b6e24aa47dd803b6cb261`
- `tests/local-lock.test.mjs`: main `30cdeec95fc0e4d530195d639b08e3c3264e44b3` → base `58f927fdda370933ab30f573e5fd9596e6c1e305`
- `tests/mobile-baseline.test.mjs`: main `9570318ae9a899bf76d9799cf5a58567b1ccee6f` → base `29bec11b5af1e5371b375c93b6e035776a1a4488`
- `tests/screen-privacy.test.mjs`: main `e8b9293382a7d427c78bec679c024fe0265ceb42` → base `d3a5a5e1cb931c762817ed4a5bd020974e9cafc7`
- `tooling/windows/compare-installed-apk.ps1`: main `364ffa2db53f0a25caa5a253d9ae5572a07f649b` → base `a2b1580a8d1e1660c35e42350b12a02eec458a91`

## Limites e próximo passo
R00 permanece ABERTO. Fechados: inventário estrutural, lista de PRs/issues abertas, CI final. Falta revisão por conteúdo de 115 PRs e 403 branches, evidência de integração por gate, resolução de #85/#146 e revisão de código/segurança. Não executados novos testes físicos ou funcionais. Próxima execução exclusivamente R00: revisar proteção de publicação #85, reconciliar sem tocar main, preservar todas as releases e evidências. Fontes: API GitHub trees, pulls, issues, releases, run 46802644122 e docs de roadmap na base congelada.
