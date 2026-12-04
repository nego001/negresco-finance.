# R00.23 — Guardião semântica e privacidade #113–#119 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint 730fd554b8e4807547a92824b1ca3b4965f255dd. Sete PRs Draft, HEADs conferidos, árvores recursivas não truncadas, listas completas. Contagem por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes | Ausentes |
|---|---|---:|---:|---:|---:|
| #113 | c0b605d4984347ca9ff72bd57e1431d09a5786f0 | 2 | 2 | 0 | 0 |
| #114 | bfffc12dd464181c82012bdcd7c8ceb9457352e2 | 5 | 5 | 0 | 0 |
| #115 | 64071d53baa59b10b4898dea00dbcde5e26dd0c0 | 6 | 3 | 3 | 0 |
| #116 | d23234b202509d5a0d66b24db587ac8e241a8dac | 8 | 5 | 2 | 1 |
| #117 | 9b0f78e8e2f8712e119310cddc6a84d2ab3d7a39 | 4 | 0 | 0 | 4 |
| #118 | 767ceb17a6c7b0c188bb039062edb16a4840067e | 7 | 4 | 3 | 0 |
| #119 | f7a84255f573c8863fad6b188f9a3dfd4b7509d6 | 6 | 0 | 2 | 4 |
| Total | | 38 | 19 | 10 | 9 |

Ausentes:
- docs/lab/guardiao-p0-48-android-api28-stability-gate.md
- docs/security/P0_GUARDIAO_PDF_RECEIPT_ZIP_OFFLINE_AUDIT.md
- tests/guardiao-pdf-receipt-archive-contract.test.mjs
- tooling/android/audit_guardiao_pdf_receipt_zip.py
- tooling/android/test_guardiao_pdf_receipt_zip_audit.py
- .github/workflows/guardiao-pdf-formatted-privacy-gate-lab.yml
- docs/security/P0_GUARDIAO_ANDROID_FORMATTED_SYNTHETIC_PDF_LEAK_LAB.md
- tooling/android/guardiao_pdf_synthetic_privacy_gate.py
- tooling/android/test_guardiao_pdf_synthetic_privacy_gate.py

## Revisão focada
- #113: ambos caminhos idênticos. report.ts atual não inclui linha completa ou CNPJ como campo direto; checksum não autentica cobrança; issuer/beneficiary/commercialOrigin null; legitimidade unknown, avisos explícitos. Razão social, situação, mensagem de cadastro passam por limites parciais e escape HTML; checkedAt também escapado. Escape HTML não é sanitização de identificadores: revisar dados textuais de terceiros, não presumir vazamento comprovado. #114 cinco caminhos idênticos, Chrome/Poppler offline, extração por página, quatro cenários, sem publicação de bytes. Não equivalência Android.
- #115/#116: receiver da #115 idêntico; runner Android atual restringe dois fixtures inválidos fixos, SHA/tamanho contra recibo, cabeçalho/EOF, 1–8 páginas, texto não vazio por página, avisos semânticos e FORBIDDEN literal após NFKC/whitespace/casefold. Captura privada one-shot, temp dir, arquivo 0600, finally remove captura e marcador e verifica ausência. Não logar texto/PDF bruto; captura em memória de subprocesso antes do limite requer revisão de limites robustos. #116 perde documento histórico da estabilidade, preserva código de fixture e contratos.
- #117 quatro caminhos ausentes, mas #118 fornece verify_collection48_receipt.py 3f08d430aeb9fd5656b0079fd9552d5554a910a6 e verify_collection48_receipt_pair.py 65a52f23042b386d41099e1bb56de485177c1951 idênticos ao HEAD #118, além do teste Node. Gate atual valida JSON estrito com chaves únicas, campos/flags/API/fixture/SHA e páginas, ZIP único e contíguo, CRC/tamanhos/deflate/metadados local-central, sem extras, symlinks ou arquivos especiais; leitura por descritores nofollow. Pós-upload reabre exatamente dois diretórios/recibos e verifica API. Workflow produtor valida JSON antes de upload, consumidor verifica arquivos extraídos, não necessariamente bytes ZIP original; audit offline ZIP existe separadamente. Não presumir autenticidade de recibo só por schema/hash declarado. Correlacionar run/job/commit/artifact e bytes originais quando disponíveis. Preservar histórico #117 e comparar cobertura negativa antes de restaurar ferramenta duplicada.
- #119 quatro caminhos ausentes, dois divergentes. Scanner histórico guardiao_pdf_synthetic_privacy_gate.py usa janela limitada de 47 dígitos ASCII após NFKC, tolera whitespace e separadores selecionados, inclusive alguns caracteres invisíveis; letras reiniciam. Dez testes sintéticos incluem pontuação, quebras de linha/página e fullwidth. Não detecta todos os dígitos Unicode/identificadores reais. Runner atual usa FORBIDDEN literal (inclusive 14 zeros consecutivos), não reconstrói sequência fragmentada; NFKC + espaços não basta. Lacuna concreta de cobertura do QA, não prova vazamento do PDF financeiro. Portar detector e testes negativos ao fluxo moderno e ampliar especificação com limites claros, sem dados reais.
- Preservar privacidade de artefatos e sonda LAB (#106), revisão de captura (#115), quatro permissões bloqueadas e OTA embedded-only na futura candidata.

## Evidência histórica reconsultada
- #114 run 40697623692 HEAD bfffc12dd464181c82012bdcd7c8ceb9457352e2, job 122848878938 confirma quatro PDFs sintéticos Chrome/Poppler e avisos, sem APK.
- #115 run 40699327633 SHA b8fd767ccb9ef2d9f297e4f13597b0d79381b542, jobs 122854602334/122854602849 success; logs confirmam receptor, renderização, texto e limpeza em API26/28 para fixture de 47. Não atribuir ao HEAD documental.
- #116 run 40708437566 SHA c5933f5000cba354d71126103ef0c6645ae27f84 tentativa 2, ambos jobs success; relato registra falha anterior sem causa-raiz. Não inferir estabilidade definitiva.
- #117 run 40711439124 HEAD 9b0f78e8e2f8712e119310cddc6a84d2ab3d7a39: 6 jobs success e 3 skipped, contrato success, não 9/9.
- #118 run 40801868079 SHA 25b827e3c680fd64c0f62f29f98ecb2a35ee2f48 (não HEAD atual): 3/3, jobs 123211609805/123211610061 confirmam PDF real sintético, semântica, cache/captura e validação de metadados; job 123213302872 confirma par pós-upload.
- #119 run 40712915340 HEAD f7a84255f573c8863fad6b188f9a3dfd4b7509d6, job 122902726575: 10 testes OK. Sem APK novo. Não reexecutados nesta revisão.
- Nenhum artifact histórico baixado novamente, nenhum teste novo, nenhum APK novo. Aprovações referem-se a testes antigos com APK SHA 29e248742e365c4dd7a8c668a23153d43a89b8be02828620bbc5851775986b4a, Debug-signed/OTA preview unsigned, distintos da candidata embedded-only.

## Consolidação
Recuperar documentação de #116/#117, preservar melhor verificador #118 e provar cobertura equivalente; portar detector #119 com testes de fragmentação entre páginas, Unicode e separadores; verificar sanitização dos campos textuais, conteúdo e não exposição no APK exato. Repetir fluxo de vários ciclos no mesmo PID, retorno Home e QA físico. Próximo #121–#125, revisar issues #120/#126 sem fechá-las; depois #127+. Pendências #83/#86/#93/#98 preservadas. Nenhuma alteração de código do produto, build, instalação, npm audit, OTA, merge, assinatura ou publicação. R00 ativa; produção HOLD.
