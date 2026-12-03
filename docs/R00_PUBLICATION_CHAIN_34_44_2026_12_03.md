# R00 — Cadeia de publicação #34–#44 (03/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; main e17e62073d506b1beadb1da6a04f435cad5a67dd. Onze PRs Draft, HEADs conferidos; árvores completas, listas de arquivos completas, nenhum ausente. Ocorrências PR/caminho, não caminhos únicos. Uma consulta inicial de árvore #39–#41 retornou 404; repetição usando HEADs consultados diretamente das PRs concluiu as três comparações.

| PR | HEAD | Arquivos | Iguais | Diferentes | Disposição |
|---|---|---:|---:|---:|---|
| #34 | 9055604f3955e4d18aadd2bcefb8e9bea129af8b | 4 | 3 | 1 | ZIP: verificador, doc e testes iguais |
| #35 | 72a6be64e666e9d3b14a0369240557ad0cc7d46d | 5 | 2 | 3 | Publicação Debug negada, predicado stable_signing preservado |
| #36 | 96e028e9ee5a3909f7108080a1a5cf7900582e66 | 3 | 1 | 2 | Reverificação cert e ZIP no job privilegiado |
| #37 | 9ad9b6a12c9488c02b2afb7e25f7b8ec90fd65f7 | 6 | 3 | 3 | Draft antes de upload; sem clobber |
| #38 | 071e2d8be8ddd042f5718a009c4680eb01c784e0 | 4 | 0 | 4 | Tag/sha remoto evoluídos |
| #39 | cceff563b39334cbb53d716de154fc9cd95060d2 | 6 | 2 | 4 | Tag explícita vinculada a SHA e verify-tag |
| #40 | 12f570a7e3fd5b85bc0cbe7d64f79975685fd9 | 4 | 1 | 3 | Consulta de política immutable-releases |
| #41 | 2f71095b65a49f51f9ec90510600c44cb2fa78b1 | 5 | 3 | 2 | Token administrativo read separado; dupla checagem |
| #42 | bd577e1146ab6d4ad27a5acbb21ce37c09a849e7 | 4 | 2 | 2 | Listagem paginada e colisões inclusive draft |
| #43 | 32956ade222f312906a9d8c98db54d9658d65be0 | 4 | 3 | 1 | Retry Gradle help apenas em 429; helper/doc/test iguais |
| #44 | e5a880a73ab87fa5370046703c020fc3de724da7 | 5 | 2 | 3 | Auditoria pós-transição de ID/imutabilidade/assets |
| Total | | 50 | 22 | 28 | 0 ausentes |

## Evidência estática
Pipeline android-apk.yml blob 10e4c4ffca38f036b636a9bd96311ae3637c7210: #34 verificador bundle linha 460; #35 predicado manual/main/publicação/estável e deny incorreto antes de build; #36 checksum strict 1342, apksigner 1424, pin/relatório e comparação ZIP 1425–1481; #37 draft/ upload 2539–2540, sem clobber observado, promoção 2622; #38/#39 preflight e POST tag SHA explícito 2523, verify-tag 2539, digest remoto 2602–2605; #40/#41 token separado não vazio/não igual 2421–2431, consulta immutable-releases; #42 paginação/slurp 2477; #44 databaseId 2550–2564, REST draft por ID 2570, consulta pública 2627, immutable true 2644 e digest 2659–2662. A auditoria pós-publicação detecta incidente, não desfaz exposição. Não executar operações privilegiadas sob HOLD. #43 CI chama helper gradle-metadata-429-preflight.sh; até 3 tentativas apenas de gradle help, espera 3/6s, encerra erro não classificado 429; tarefas pgBoundProofCheck/pgRekeyCasCheck em comando separado. Regex 429 é heurística de log, não atestação causal. Preservar não repetição de testes. 

CI 46802644122 HEAD exato base, contracts job 143192693536: log npm test 2825 pass, 0 fail, 0 skip. Logs contêm subtestes de upload incompleto, colisões, alterações de tag, política imutável/credencial e falha pós-publicação. Sucesso da suíte comprova execução de controles simulados, não estado administrativo real ou publicação. Revisão de conteúdo focada em requisitos; não afirmar equivalência semântica completa das 28 ocorrências divergentes. Não foram reextraídas CIs individuais de cada HEAD nesta sessão.

## Issues #86 e #83 — situação consultada
Ambas abertas. #86: API retorna 23 releases e 76 assets, 76/76 digests declarados pela API coincidem por tag/nome com ledger R00_PUBLICATION_FIREWALL_REVIEW_2026_12_02.md, 18 downloads totais observados. Todas as 23 possuem immutable=false na resposta atual. Não recomputamos hashes dos binários, não inferimos instalação ou comprometimento, nem estado global da política immutable-releases. Não apagar ou modificar releases; requer análise de risco, proveniência, certificado, comunicação e decisão específica do proprietário. #83: lock da base tem node-forge 1.4.4, uma entrada e integrity presente; issue refere 1.4.0 histórico, cinco entradas HIGH da cadeia npm, não cinco CVEs. Não consultar advisory atual nesta sessão, não concluir correção apenas pela versão. Revalidar advisory oficial, lock/integrity e auditoria reproduzível em R03, avaliar alcance. Nenhuma credencial lida.

## Próxima ação
Reconciliar #45 em diante do inventário mestre por lotes de cadeia de publicação/supply chain, consolidar matriz de controles que devem permanecer verificáveis mesmo com publicação inativa; manter #83/#86 abertas, revisar demais PRs, portar firewall #85 seletivamente à candidata sem perder lock/audit/cert/ZIP/proveniência/OTA tests e sem ativar publicação. Nenhuma execução nova, merge, assinatura, alteração de produto, distribuição ou OTA nesta sessão. Produção HOLD, R00 ativa, R01–R16 bloqueadas.
