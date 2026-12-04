# R00.28 — Inventário e risco de releases históricas #86 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint 9e5fe49359e094eb171ff1592c324d0adc7acc1d. Issue #86 aberta, corpo original anterior ao merge #85. API releases per_page=100 page=1: 23 prereleases, nenhuma estável/Draft, 76 assets e 18 downloads (10 APK, 4 assinatura, 4 checksum, 0 ZIP), contagens iguais ao checkpoint #85. Todos 76 metadados com digest SHA256 válido; não recalculados. As 23 refs são tags leves apontando exatamente ao target_commitish. Todas as 23 configurações app.json no SHA exato consultadas. Inventário por asset (id, nome, bytes, digest declarado, downloads) em docs/security/r00_historical_releases_86_inventory.json.

| Tag | Commit | Versão fonte / code | OTA fonte | APK downloads | Assets |
|---|---|---|---|---:|---:|
| v3.1-candidate-ead111a | ead111a4266254a2aa687d1ecbc1683115f61233 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-c8c6153 | c8c6153e63a792e0d279c56da8e3c0a8161772fd | 3.1.2 / 33 | ENABLED_PREVIEW_ON_LOAD | 8 | 4 |
| v3.1-candidate-a229880 | a2298807a22053b684439b03ddc55b4df1755ff4 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-96e60fe | 96e60feb179ea5b03b77029238e379e2f22b5daa | 3.1.1 / 32 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-763591f | 763591f4ed58fedf0902e0932c485074b86e4f09 | 3.1.2 / 33 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-2743b36 | 2743b3667ed40d3ece742779454c1c12cf003806 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-091eb44 | 091eb44bd2ad7ea067264f6adbb98c645ceac068 | 3.1.2 / 33 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-0469e8f | 0469e8fc9e0dd117ee5eecfb6cf14bf7c44682db | 3.1.1 / 32 | ENABLED_PREVIEW_ON_LOAD | 0 | 4 |
| v3.1-candidate-fe59d31 | fe59d312a7bbb703a2fda57bb59204a394da6c2e | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-f935198 | f9351980f326102e24de14fcc016b7cd0b23452a | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-eac7f57 | eac7f57fd9d20b5099a7ef143bd0eefad6197b31 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-c2e3f88 | c2e3f880a5065f985f09bdacc2732e0dd9aeedcf | 0.2.0 / 2 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-b8961e8 | b8961e8fde5cbb7e91afda2db9b2bd60efd82a54 | 0.2.0 / 2 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-b7d1d56 | b7d1d56648cbb2bd7890aba81889cbfa581b5f15 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-49d7632 | 49d763236a01f20ee78dbc0559510d2b110c49b1 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-4595103 | 459510333d3f27d0a504c21e2c0389c1ea82eb14 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-3a4456e | 3a4456e4e0be19d9c96607181b73bc5d2c1de0a0 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-38e1589 | 38e1589ace288c6792884a7b7ad7ba23dd11429a | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-1370ab6 | 1370ab61ec2a0b1496529941da64ef0e5ca5b774 | 0.2.0 / 2 | ENABLED_PREVIEW_ON_LOAD | 2 | 3 |
| v3.1-candidate-11866ce | 11866ce81e2e0ad779480ab3b924840db5572c92 | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v3.1-candidate-06ae036 | 06ae036978302b95880ee672c9c76521b5d3033d | 3.1.0 / 31 | ENABLED_PREVIEW_ON_LOAD | 0 | 3 |
| v0.2.0-p0 | 097b7d66857f13eb9cef1920d22b1f689cca1cbf | 0.2.0 / 2 | ENABLED_WITHOUT_ENDPOINT_IN_SOURCE | 0 | 3 |
| v0.1.0-p0 | 5baa0030ee60603d58c5e42c7fd1a3c79e928090 | 0.1.0 / não declarado | UNDECLARED | 0 | 3 |

## Riscos e interpretação
- 21 candidatas V3.1 declaram mesmo endpoint Expo, preview, ON_LOAD e runtime appVersion, sem configuração de assinatura OTA nos objetos updates consultados. 0.2.0 P0 declara enabled sem endpoint fonte; 0.1.0 P0 não declara updates/runtime. Não inferir manifesto compilado, conteúdo atualmente servido, existência de atualização maliciosa ou segurança por ausência de campo.
- Três tags V3.1 (1370ab6, b8961e8, c2e3f88) apontam fonte 0.2.0/code2; versão do nome não prova identidade interna. 13 fontes 3.1.0/code31, duas 3.1.1/code32, três 3.1.2/code33. Todas mesmo applicationId declarado. Não sugerir downgrade/upgrade/reinstalação sem inspeção de pacote, versão, certificado e backup/recuperação.
- Sete relatórios APK-SIGNATURE.txt têm mesmo digest de arquivo declarado; isso não é pin certificado nem prova independente de assinatura dos sete APKs. Dez downloads em duas releases, sem prova de pessoas, instalações ou uso; zero download registrado não exclui compartilhamento externo. Notas de todas versões advertem uso fictício/teste; P0 e candidatas não aprovadas para produção.

## Duas versões prioritárias: logs históricos de publicação
- c8c6153: 8 APK downloads, quatro de relatório de assinatura e quatro de checksum. Run 39193439255, job 117870973444 success (19/10/2026). Log APK hash 51a923bc771bfff320282d6aa8206a4053d6d19e25f033769b82a4910503826c igual digest de asset atual declarado; apksigner verificou v2, um signer CN=Android Debug, certificado SHA256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c. Manifesto gerado OTA enabled preview on launch; não é inspeção binária atual. Workflow contents:write, npm install sem audit, assembleRelease, gh release upload --clobber; opt-in signing não utilizado.
- 1370ab6: 2 APK downloads. Run 39175111945, job 117816052008 success (18/10/2026). Log APK hash 78bf8028f2ede764203af41c3ee9152d46113251eb92879e413875b7c61f506e igual digest asset declarado; v2 validado historicamente, certificado não identificado porque comando sem print-certs. Manifesto gerado OTA enabled preview. Mesmo fluxo antigo contents:write, npm install sem audit e upload --clobber. Não presumir mesmo certificado de c8c6153.
- As duas CIs comprovam logs históricos e correspondência de hash declarado, não verificação de bytes atuais, certificado confiável de distribuição, ou compilação reproduzível. 21 outras CIs ainda precisam correlação individual. Não baixar/executar APK nesta revisão.

## Disposição e continuidade
Firewall #85 já integrado main e CI posterior aprovada, contagens atuais não aumentaram. Preservar todos assets e tags até decisão explícita do proprietário. Recomendar não usar com dados reais nem redistribuir; levantar links/testadores conhecidos, preparar comunicação factual, avaliar advertência/restrição/retirada sem apagamento automático. Não garantir revogação de instalações. Qualificação independente em ambiente descartável, sem instalação pessoal, exige identidade assinada, bytes de checksum/ZIP/APK e manifesto compilado, atualizações e vulnerabilidades, além de estratégia de preservação de dados. Issue #86 segue aberta; #83 mantém bloqueio.

Cobertura da fila mestre: extraídos 115 identificadores de PR do documento e comparados com chaves/listas de evidence no DEVELOPMENT_STATE anterior: 115/115 referenciados. Isso não certifica revisão semântica integral, 403 branches, resolução de divergências ou integração funcional; critérios R00 ainda não atendidos. Próxima R00: correlacionar 21 logs restantes, portar seletivamente firewall #85 à candidata, revisar lacunas #93/#98/#119/#146 e P0 #120/#126, critérios por SHA. Nenhuma release/tag/issue alterada, nenhum download de asset, build, teste, instalação, OTA, merge ou publicação. Produção HOLD.
