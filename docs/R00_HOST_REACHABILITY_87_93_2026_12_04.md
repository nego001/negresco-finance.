# R00.19 — Alcance criptográfico e fronteiras host/Android #87–#93 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint anterior 02db023055d02e8c16d19c150fd4aead2648e02e. Sete PRs Draft, HEADs conferidos, árvores recursivas não truncadas e listas de arquivos completas. Contagem por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes | Ausentes |
|---|---|---:|---:|---:|---:|
| #87 | 71795cf4859556ac63e047dba9e5eee621d8527f | 4 | 3 | 1 | 0 |
| #88 | 4b8588208f768af538d50dfa0369aa90f7bcba91 | 4 | 3 | 1 | 0 |
| #89 | 45f4ff22e75d53e2eb9ebcd55b274d3ed0bdb281 | 4 | 3 | 1 | 0 |
| #90 | 7e28cad78241abb552d33139fc06bc1512dcaf0c | 4 | 3 | 1 | 0 |
| #91 | 61a5390498287eadc1e16858041d2aff1e771bea | 4 | 3 | 1 | 0 |
| #92 | afaa6a2e0d0d35c506a5e389d9637e2d714e3dcc | 4 | 4 | 0 | 0 |
| #93 | 19de8de73f53dde86e213109ad337cc7925bcef5 | 4 | 0 | 1 | 3 |
| Total | | 28 | 19 | 6 | 3 |

Seis divergências são ocorrências do workflow image-size-major-lab.yml; versão da base idêntica à #92. Três caminhos da #93 ausentes:
- docs/security/P0_1_EXPO_CERT_IMPORT_CALL_BOUNDARIES.md
- tests/expo-cert-import-call-boundaries.test.mjs
- tooling/android/expo_cert_import_call_boundaries.cjs

## Revisão focada de controles
- #87: metro_source_name_inventory.cjs 3aa54310462df01f91b221015de2fe03aff6a78f idêntico. Exportação Metro separada (workflow linha 227), inventário de nomes/contagens/hashes, vínculo APK/Hermes/lock/SHA; não publica mapas brutos. Verificador do resumo não rederiva fontes sem mapas. Não é prova de alcance.
- #88: gradle_packager_source_inventory.cjs 2e06b61ebec460ffe699f7f8ecc212f173e864a5 idêntico. Mapa packager da mesma build Gradle (293–301), antes de Hermes, agregação e hashes. Relato histórico da PR: 611 fontes em ambos os mapas, indicadores forge 0, expo-cli 1, code-signing-certificates 0, expo-updates 0 e mesmo hash de nomes normalizados. Não rebaixar advisory por ausência de nome. Reauditoria 634–646 valida vínculos, não reconta mapas.
- #89–#92: scanners host e testes idênticos. Workflow 420–444 e 509–538 usa duas instalações npm ci --ignore-scripts, recaptura relatórios byte a byte de imports, censo de APIs, chamadas RSA candidatas e símbolos de certificados, sem executar a biblioteca por meio dos scanners. Limites de leitura e symlinks, hashes de árvore de fontes, versões e commit. Import/call lexical pode ser comentário, declaração, duplicação TS/JS ou código inativo; aliases/dinâmica podem escapar. Não equivale a grafo de chamadas, execução ou análise de entradas. Hardcode de forge 1.4.0, GHSA e versões antigas encadeado via forge_host_import_inventory.cjs; também em #87/#88. Atual base 1.4.4 não deve ser rebaixada para reproduzir relatório antigo.
- #93: scanner ausente no snapshot, código no HEAD revisado: depende de expo_certificate_symbol_inventory.cjs, cruza contagens de fontes e menções, coocorrência de import literal e sintaxe de chamada, hashes do relatório pai, flags false, e rederivação byte a byte. Três testes no HEAD (coocorrência, alteração de fonte, ordem workflow); não reexecutados. Faltam os três arquivos e chamadas capture/verify na base. Preservar o objetivo e documento histórico; porte seletivo adaptado ao grafo ativo, sem copiar o workflow antigo ou alterar a base congelada. Ausência não significa que a falha RSA está presente no APK.

## Evidência histórica reconsultada
#92 run 40447420856 em 27/10/2026: job 122002049743 confirma 835 fontes inspecionadas (8 certificados, 403 CLI, 224 Expo, 148 updates, 52 forge), quatro imports literais (3 certificados e 1 CLI); job 122002175955 reinstala e rederiva os quatro relatórios, incluindo candidatos RSA e símbolos, byte a byte. Job 122005339512 confirma checksum APK, provenance, SBOM 746, ledger cinco HIGH, DEX/.so/Hermes e resumos Metro/Gradle. APK histórico unsigned preview, não candidata embedded-only. Relatos #91/#92 registram duas ocorrências publicKey.verify no pacote de certificados e uma sintaxe de chamada validateSelfSignedCertificate em expo-updates, não execução. Sem novo download de artifacts neste turno.
#93 run 40457978427: seis jobs, 2 success (comparação e npm ci/TS/prebuild), 2 failure (host capture 122035819529 e APK 122035962382), 2 skipped (auditorias independentes). Log de comparação 122035649885 confirma 1 -> 0 advisories no experimento image-size; relato PR atribui mudança ao forge 1.4.1 e snapshot novo. Falhas explícitas por identidade de grafo/advisory, não aprovação parcial do APK. Não houve validação dos relatórios de coocorrência no HEAD. Não considerar zero histórico como resultado atual. Nenhuma CI individual de contratos dos sete HEADs reconsultada neste turno.

## Critérios de porte e aceite
1. Adaptar scanners e #93 a manifesto/lock e política externamente pinados na candidata; preservar fixtures históricas fail-closed e bloquear qualquer drift não aprovado. Não fixar cinco HIGH antigos no novo modo.
2. Regerar relatório npm/audit e inventários de código host em dois runners sem scripts de dependências, com os mesmos hashes; capturar mapa real da build, guardar evidência de fontes sob acesso controlado ou rederivar em ambiente autorizado, sem divulgar mapas brutos. Declarar quais resumos não foram recalculados.
3. Verificar uso efetivo de APIs por fluxos autorizados com dados sintéticos e QA separado, sem assinatura de produção; ausência de correspondência lexical não prova segurança. #83 permanece pendente, não fechar com inventários.
4. Integrar evidência e controles à candidata sob firewall, OTA embedded-only, sem publicação; preservar base e main. Registrar #93 como porte pendente, não homologado.
5. Próximo lote #94/#95/#97–#99 conforme inventário mestre: procedência Forge, regressão PEM Buffer, APK e permissões mínimas.

Nenhum novo teste, build, instalação, npm audit, EAS, release, merge, alteração de código do produto ou assinatura. Produção HOLD; R00 ativa. #83/#86 não reconsultadas nesta etapa.
