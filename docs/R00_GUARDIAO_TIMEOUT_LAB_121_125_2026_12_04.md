# R00.24 — Timeout, lifecycle e isolamento Debug #121–#125 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint e4c387397b6736f9639d7815b351926ac2ea1c3a. Cinco PRs Draft, HEADs conferidos, árvores não truncadas, listas completas. Contagem por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes |
|---|---|---:|---:|---:|
| #121 | 755f6b1aab5b366b4939a5051555523ede482962 | 4 | 3 | 1 |
| #122 | 2e694432375c86649c6fd8fc64e6f3c2ab6570d9 | 5 | 0 | 5 |
| #123 | 65c9646a20f2eed503165ad70a6e95eea9e971cf | 4 | 3 | 1 |
| #124 | bcba380451971f05083c444afbcc3b9ab172722b | 3 | 2 | 1 |
| #125 | 0df39d87f53bc4dea41ba4e8eb68e62141c97e3c | 52 | 41 | 11 |
| Total | | 68 | 49 | 19 |

Zero ausentes. Revisão estrutural e focada, não equivalência semântica integral.

## Controles na base
- #121: classificação timeout por categorias fixas, sem dumps brutos; distingue processo, foco, labels, não identifica internals da Promise. Sem chooser/recibo, BLOCK.
- #122/#124: pdfExport.ts atual revalida isCurrent antes e depois do observador em print/availability/share, trata exceções fail-closed e marca nativeShareStarted só após autorização. Contratos #124 idênticos. App usa token, AppState e lockStatusRef; labels de etapa __DEV__, native single-flight e aviso não cancelam Promise. Preservar lacuna R00.21: sonda mínima pós-falha não tem gate LAB explícito; ausência de marcador textual não impede sua execução.
- #123: verificador Release idêntico; android-apk.yml linha 299 chama antes do upload. Bundle único, ZIP e tamanho limitados, busca [LAB: UTF-8/UTF-16LE. Não comprova ausência de código/strings dinâmicas, instrumentação DEX ou caminhos de diagnóstico. Preservar e exigir gate de comportamento/isolamento na candidata.
- #125: 41/52 caminhos idênticos, 11 evoluídos; replay original, single-flight, políticas Debug e instrumentação nativa preservados. guardiao_pdf_native_phase_lab.py fixa hooks em clone descartável do Expo Print SDK54 (entrada, WebView, layout, write e categorias de conclusão), inventário DEX e logcat limitado; ausência de evento numa janela não prova ausência de execução. Loopback Debug permite localhost/127.0.0.1/10.0.2.2, base HTTPS-only e system trust, overlay separado e inspeção compilada; não transportar a exceção para Release. Workflow Debug histórico ainda executa npm install --no-audit --no-fund (scripts habilitados), depois tsc/prebuild/patch; atualizar laboratório moderno para M148 lock exato, scripts desativados e adapter/patch explicitamente revisados. Não executar workflow antigo contra candidata.
- Evidência original APK SHA 29e248742e365c4dd7a8c668a23153d43a89b8be02828620bbc5851775986b4a, artefato histórico com expiração documentada. Consulta direta ao endpoint do artefato recusada pelo conector; disponibilidade atual não revalidada, não reconstruir/substituir como se fosse o mesmo binário.

## Issues P0 e evidência histórica
#120 e #126 OPEN, 188 e 248 comentários no momento da consulta. Corpos e últimos comentários de 26/11 conferidos. #120 timeout sem chooser após toque confirmado, causa-raiz indeterminada; #126 bloqueio geométrico de navegação antes de segunda exportação, independente da impressão.
- #118 run 40808040078, tentativas 1/3, jobs 123231576126/124604520513: bloqueio do recibo API28. Última tentativa 6: dois jobs Android success, job 125594024444 falhou par pós-upload; não atribuir causa ao PDF nem ignorar falha. 
- Debug #41377374088 tentativa 2, SHA cb029dc5288c1553b15bd4544434dc3dd05557d4, job 125283070343 PASS receptor/semântica/limpeza. #42052802145 SHA 3149ff6847abe90bfe5aa7258fd78f9ca8d0dff7, job 127333649754 PASS native-render-completed, renderer exit não observado na janela, PDF verificado. Não extrapolar para Release original.
- #42376978237 job 128416473792: three-tabs-thin antes de exportar, PDF A PASS, retorno Home BLOCK tab-outside-bottom-bar; gate auditor skipped. Confirma problema independente, não causa da geometria.

## Atualização dos últimos checkpoints M150–M154 (26/11)
| M | API | Run | Resultado |
|---|---:|---:|---|
| M150 | 28 | 45834583529 | 4 PDFs, 3 Home, mesmo PID, PASS |
| M151 | 26 | 45865901821 | 4 PDFs, 3 Home, mesmo PID, PASS |
| M152 | 29 | 45867133989 | 4 PDFs, 3 Home, mesmo PID, PASS |
| M153 | 35 | 45867421170 | BLOCK após chooser observado e início de busca do receptor, sem recibo aprovado; causa não estabelecida |
| M154 | 28 | 45867775127 | Release embedded-only test-signed, 1 PDF PASS, BLOCK Home antes de segundo ciclo (plano de 4) |

Logs reconsultados jobs 139959972547, 140068530624, 140072745154, 140073728356, 140074946754. São revisões distintas de candidatas, não matriz de um binário idêntico. M154 ausência de rótulo LAB literal e quatro permissões negadas, OTA disabled sem endpoint/headers, não prova isolamento de sonda. M154 integração #45867774941 job 140074946659 confirma 1953/1953 contratos e adapter; CI #45867774952 seis jobs required success, três emuladores skipped, contratos 1953/1953 (job 140075076885). Sem nova auditoria npm nem teste atual. Não atribuir sucesso M150–152 a M154.

## Aceite futuro
1. Manter P0 independentes, proibir toques cegos, release do gate por timeout, substituição de APK histórico e relaxamento de recibos.
2. Revalidar código de sonda, flags Debug, DEX/JS e rede no APK exato embedded-only, lock M148 e ambiente descartável. Sem raw PDF, UI, logcat ou dados reais.
3. Reproduzir cada falha por SHA, obter quatro PDFs e três retornos seguros, mesmo PID, receptor/semântica/limpeza em APIs 26/28/29/35 e QA físico autorizado. Não afirmar causa-raiz ou homologação a partir de CI verde.
4. Próximo #127–#135 conforme fila mestre: motor financeiro M200–M210, SQLCipher, recuperação, integridade, autorização, Keystore e provisionamento. Preservar #83/#86/#93/#98/#119/#120/#126 e firewall; R00 ativa, produção HOLD.

Nenhum novo teste, instalação, APK, build, audit, publicação, merge, OTA, assinatura ou código de produto alterado. Nenhuma issue encerrada. 
