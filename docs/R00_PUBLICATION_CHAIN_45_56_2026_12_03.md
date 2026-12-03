# R00 — Cadeia de publicação e políticas compiladas #45–#56 (03/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5. Continuação de R00_PUBLICATION_CHAIN_34_44_2026_12_03.md. Doze PRs Draft, HEADs consultados nas PRs e coincidentes com inventário mestre; árvores completas, listas completas, zero caminhos ausentes. Contagem por ocorrência PR/caminho, não caminhos únicos.

| PR | HEAD | Ocorrências | Iguais | Divergentes | Controle |
|---|---|---:|---:|---:|---|
| #45 | faa41fdd1d3b5be0b5fd06d197254531281055f2 | 4 | 1 | 3 | REST draft por ID e digests |
| #46 | 782c39bdab3a71d61fb86d63f3befbe457bba065 | 7 | 6 | 1 | REST autoridade de assets; CLI só identidade |
| #47 | 248f13ec15b864896138a5cc3078b00af517dcbe | 5 | 3 | 2 | Inventário e manifesto estrito |
| #48 | 569f718a03b87f56414eb0ed1f687e2e33a967cd | 4 | 2 | 2 | Package/versão/USE_BIOMETRIC |
| #49 | 578f70ddfba6db2d261a87a505a6ccf06c95d766 | 4 | 2 | 2 | allowBackup/debuggable/testOnly |
| #50 | e572be7675e30e5df0beab577759e04a02beb466 | 6 | 3 | 3 | Plugin de exclusão de dados cloud/D2D/legado |
| #51 | f58c0f6ed94196ab941695488f6cd4d71f3e3f98 | 4 | 1 | 3 | Referências compiladas backup |
| #52 | 5cbe6be64dac28fce49cedbbba3fb8e5434513d4 | 8 | 5 | 3 | Plugin rede cleartext false e system CA |
| #53 | f19e8853c8fcd333e468ae7534af062fac6eb8dd | 4 | 3 | 1 | Verificador offline XML rede |
| #54 | cc9d984400b47e5770f53fe23d456730b8dafd7a | 4 | 3 | 1 | Reauditoria XML rede baixado |
| #55 | 8550904e40f1b47007ba80e65c2436098c5f3a8d | 4 | 3 | 1 | Verificador offline XML backup |
| #56 | 989d42c3d17a0e41d3c5fbaa1b20549fec6c4929 | 3 | 2 | 1 | Reauditoria XML backup baixado |
| Total | | 57 | 34 | 23 | 0 ausentes |

## Evidência estática da base
- #45/#46: android-apk.yml blob 10e4c4ffca38f036b636a9bd96311ae3637c7210 linhas 2550–2564 CLI consulta apenas isDraft/isPrerelease/tagName/databaseId; REST por ID no draft e verificação de quatro assets, state/size/digest nas linhas 2570–2605 (ver auditoria anterior). Preservar sem depender de subcampos CLI. Não confundir comparação de digest fornecido por API com verificação independente de bytes baixados.
- #47: verificação de manifesto/caminhos antes de sha256sum --strict --check, linhas 1338–1342; controles negativos mantidos. Não executar dados recebidos.
- #48/#49: aapt badging no publicador 1357; verificação USE_BIOMETRIC única 1375–1376 e flags allowBackup/debuggable/testOnly 1397–1399. Build também verifica identidade/versão/permissão em 316–318. Não inferir autenticação efetiva pela presença de permissão.
- #50/#51/#52: app.json blob 8485dc4c50ceaa5ccc9eec902f14218297419aa0, allowBackup=false, plugins locais withNegrescoNoDataExtraction, withNegrescoNetworkPolicy e withNegrescoOtaRuntimeLock; referências modernas/legadas e de rede exigidas no prebuild e no APK. Plugin de exclusão blob ba100b57d6b8c7bc7b42891b28e4f4be3957ba52 e rede c232e847aadf54d2215af1712ebd47e1f6782b53 idênticos aos originais. Rede cleartext false e trust-anchors system. App atual ainda updates.enabled=true, ON_LOAD e canal preview, pendência de contenção já registrada, não assumir embedded-only.
- #53/#55: verify_compiled_network_policy.py 32b82f5dc9250096c3129af09fb778e2844bcad7 e verify_compiled_backup_policy.py 547933983474f16c6aea77a4d1f87a6ea54b2878 idênticos; chamadas de build linhas 320–321 antes de upload, aapt2 e XML por referência compilada, recursos regulares limitados, estrutura estrita de rede e exclusões de nove domínios em cloud/D2D/legado. Limites de saída das ferramentas conferidos após captura; reavaliar limite real de memória e robustez em R03. Política Android não garante bloqueio de toda conexão de rede de bibliotecas nativas nem de transferência por todo fabricante. Exige QA física.
- #54/#56: inspeções autocontidas do XML no APK baixado começam 1494 e 1588, no publicador privilegiado. Preservar capacidade de validar binário baixado em ambiente de auditoria sem permissão de escrita. Não executar publicador para testar.
- Contratos históricos CI 46802644122, job 143192693536, 2825 pass / 0 fail / 0 skip na suíte npm; logs confirmam presença dos subtestes de rede, referências, HTTP, CAs, domínios omitidos de backup, resource IDs/ZIP e crosscheck REST. Não são novos testes nem prova de homologação de APK desta sessão. CIs individuais dos 12 HEADs não foram consultadas nesta sessão; as 23 ocorrências divergentes receberam revisão focada por requisito, não comparação semântica exaustiva.

## Matriz incremental de contenção
| Controle | Sob HOLD | Na futura revisão R03 |
|---|---|---|
| Identidade, assinatura e manifesto estrito | Inspeção somente leitura de artefato de QA autorizado, sem segredo estável | Fixar origem, digest/pin independente, versão e variante |
| Rede/backup compilados | Preservar verificadores offline e contratos, auditar APK de QA sem job publicador | SDK real, controle negativo, comportamento em Android e OEM, bibliotecas de rede |
| REST draft/asset/tag | Preservar testes mockados e documentação; não criar tags/releases | Reavaliar autorização e privilégio mínimo em infraestrutura isolada |
| OTA | Portar firewall #85 seletivamente, configuração embarcada no QA; preservar verificadores | Política assinada/rota/runtime e proveniência em gate específico |

Não remover testes só porque publicador está bloqueado. Não modificar política administrativa, credenciais ou histórico para obter sucesso. Issues #83/#86 permanecem pendentes conforme lote anterior, sem nova consulta nesta sessão. Nenhum teste novo, build, release, OTA, merge ou mudança no código do produto.

## Continuidade
Próximo lote #57–#68: assinatura OTA, runtime, canal, recursos compilados, inspeção do APK baixado e prevenção de override. Depois #69–#82/#84 (dependências, SBOM, inventário nativo), demais PRs/questões, porte seletivo firewall e consolidação. R00 ativa; R01–R16 bloqueadas; produção HOLD.
