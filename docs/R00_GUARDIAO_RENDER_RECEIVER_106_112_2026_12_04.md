# R00.22 — Motor de impressão e receptor independente #106–#112 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint anterior f5ae94704a1f82ad7a9830db85a321ee1c1485c7. Sete PRs Draft, HEADs conferidos, árvores recursivas não truncadas e listas de arquivos completas. Contagem por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes |
|---|---|---:|---:|---:|
| #106 | 53430a56ac5520c51201b847ec7562bcf8ded3ad | 4 | 3 | 1 |
| #107 | f4cc5605fb3b2b54308f3bfebe1edd950cacdf41 | 4 | 1 | 3 |
| #108 | 85c53f66713f9a274f0b8a806dd7105c5ff27c81 | 4 | 1 | 3 |
| #109 | 516eeba6a2cb5cac68ef2a2cb6944541fe13b701 | 3 | 1 | 2 |
| #110 | 79b1ef1e575aabea15482e164c2f0a2ff391f548 | 7 | 1 | 6 |
| #111 | ba570076d2da3377bdf58971c7031a62c9828149 | 5 | 2 | 3 |
| #112 | e1d02670237420bbf4a6c152e3678c5b57758283 | 8 | 7 | 1 |
| Total | | 35 | 16 | 19 |

Nenhum ausente. Comparação estrutural, não equivalência semântica integral.

## Controles atuais
- #106: sonda pdfPrintProbe.ts, teste e documentação idênticos. App evoluiu; preservar pendência R00.21 de gate explícito de laboratório no catch de impressão. Sonda não substitui relatório financeiro.
- #107–#109: docs idênticos; workflow, smoke e contratos evoluíram. safe_environment_summary categoriza foco, processo e WebView, não emite dumpsys bruto. Consulta check=False/heurísticas são diagnósticas, não prova de saúde ou ausência de provider. Workflow atual usa google_apis API26/28 e SHA fixo do APK #106; não depender de artifact histórico expirado.
- #110–#112: ReceiverActivity.java atual 13f2501cbedee2aa31a2e0bcd02c75eccc451cfe evoluiu. Manifesto receptor separado, debuggable para run-as, sem uses-permission, sem backup ou cleartext; Activity exportada para ACTION_SEND application/pdf, provider de fixtures não exportado e sem grants. Build SDK-only, assinatura efêmera, check de zero permissões. Receiver exige ACTION_SEND, MIME, content URI e flag de leitura, abre stream, limita bytes a 8 MiB, verifica header e marcador EOF, PdfRenderer 1–100 páginas com bitmap em memória, exige tinta e fundo, bloqueia página branca com índice. Worker separado, delete antes de recibo de sucesso, falha limpeza bloqueia. Runner verifica cache com check=True. Não confundir heurística de tinta/EOF com integridade semântica ou validação completa de PDF.
- Evolução posterior: marker privado one-shot allow-synthetic-text-check-once permite captura temporária em files/captured-synthetic-report.pdf para verificação de texto. Marker não comprova sozinho natureza sintética do conteúdo; manter APK receptor somente em emulador descartável sem dados reais, impedir distribuição/empacotamento financeiro, validar origem do teste e apagar captura e recibo mesmo na falha. Cache temporário limpo não significa captura de files removida; exigir ambos. Activity exportada recebe intents externos; não declarar proteção contra todos PDFs maliciosos, bloqueios de stream ou concorrência. Escopo QA controlado.
- #112: workflow multipage, FixturePdfProvider e script idênticos. Fixtures in-memory três páginas, positivo 3/3 e negativo página índice 1, cache limpo, remoção de recibo antigo. Não instala app financeiro nem demonstra interoperabilidade de compartilhamento entre apps. ReceiverActivity divergiu; rerun específico necessário para base atual.

## Evidências históricas reconsultadas em logs e status de runs
28/10/2026:
- #108 run 40621636115, HEAD 85c53f66713f9a274f0b8a806dd7105c5ff27c81: 0/2. API26 job 122596969294 reporta none-reported WebView, app vivo e falha da impressão mínima/relatório; API28 job 122596968928 provider-reported, other-or-unknown, chooser não observado. #107 run 40620699584 também 0/2 (status consultado).
- #109 run 40622278817, HEAD 516eeba6a2cb5cac68ef2a2cb6944541fe13b701: 2/2, jobs 122599045753/122599046141 observaram chooser real em google_apis. Mesmo APK SHA declarado 29e248742e365c4dd7a8c668a23153d43a89b8be02828620bbc5851775986b4a nas PRs. Evidência forte de influência do ambiente, não causa única comprovada.
- #110 run 40630686360, HEAD 79b1ef1e575aabea15482e164c2f0a2ff391f548: 2/2, jobs 122626357337/122626357610 leram PDF sintético real, EOF e renderização de página. Relato histórico: 1 página cada. Não rebaixar para mera prova de chooser.
- #111 run 40640618005, HEAD ba570076d2da3377bdf58971c7031a62c9828149: 2/2, jobs 122657990834/122657991051 confirmam todas as páginas não vazias e cache limpo após endurecimento. PDF real de uma página; não multipágina.
- #112 run 40642132868, SHA be903841f79bd969bb9aedc2b8216a21a051bcf4 (não HEAD e1d02670237420bbf4a6c152e3678c5b57758283): 2/2, jobs 122662769383/122662769878 confirmam 3/3 páginas, rejeição de página intermediária branca, cache limpo. Cenários sintéticos do receptor, não PDF financeiro. Não atribuir ao HEAD posterior sem prova de equivalência nem à base atual.
- Nenhum artifact foi baixado novamente, nenhum teste foi reexecutado e nenhuma CI de contratos individual foi reconsultada. APK histórico de laboratório, certificado Debug e OTA preview unsigned, distinto de M154 embedded-only. #120/#126 ainda pendentes.

## Aceite de consolidação
1. Preservar testes negativos, receptor isolado, políticas de metadados e nenhuma publicação de PDF bruto. Confirmar isolamento de sonda e captura, inclusive falhas e encerramento do processo.
2. Provar receptor e PDF da candidata exata com manifesto, assinatura de teste, OTA embedded-only, autorização de URI, renderização e conteúdo semântico; várias exportações mesmo PID e retornos Home. Repetir em API26/28, APIs modernas e físico. Não inferir resolução de falhas históricas.
3. Reconciliar #113–#119 em seguida com evidência por SHA, preservar pendências #93/#98/#83/#86 e #120/#126. Sem alteração de código do produto, testes novos, instalação, build, auditoria npm, merge, OTA, publicação ou assinatura. R00 ativa; produção HOLD.
