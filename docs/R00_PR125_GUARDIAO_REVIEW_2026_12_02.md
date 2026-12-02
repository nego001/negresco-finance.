# R00 — Revisão comportamental PR #125 Guardião/PDF (02/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; PR #125 HEAD 0df39d87f53bc4dea41ba4e8eb68e62141c97e3c. 52 ocorrências: 41 iguais, 11 divergentes, zero ausentes. Draft; issues #120 e #126 abertas. Revisão estática e recuperação de logs históricos, sem execução nova.

## Classificação das onze divergências
| Caminho | Mudança observada / disposição |
|---|---|
| .github/workflows/ci.yml | CI evoluiu para lockfile, inventário, proveniência e offline checks; timeout Gradle histórico ajustado na cópia gerada. Preservar CI atual e revalidar timeout, sem mascarar erro de compilação. |
| .github/workflows/guardiao-android-debug-metro-phase-lab.yml | Acrescenta três branches de diagnósticos Debug; não restaurar triggers antigos. |
| .github/workflows/guardiao-android-debug-retained-state-lab.yml | Acrescenta branch de leitura de fases; contrato veda dispatch, assembleRelease, upload e segredos. |
| apps/mobile/App.tsx | SafeAreaProvider e insets quatro bordas, hit order Android, dimensões mínimas, telemetria Debug categórica e single-flight PDF/lifecycle. Evolução posterior M117/M149; preservar código ativo. Mínimos no fonte não garantem geometria física. |
| tests/guardiao-debug-metro-host-routes.test.mjs | Atualiza reconhecimento de entrypoint run com argumentos e exige presença. |
| tests/guardiao-pdf-debug-metro-contract.test.mjs | Acrescenta verificadores da referência histórica e layout ativo, testes de IDs únicos, clickability e bounds, sem autorizar toque por telemetria. |
| tests/guardiao-pdf-debug-persistent-phase.test.mjs | Ajusta limite textual de entrypoint run; não remove por si só teste de fase. |
| tests/guardiao-pdf-debug-retained-state-lab.test.mjs | Contrato de branch adicional e proibição de publicação. |
| tests/guardiao-pdf-native-phase-lab.test.mjs | Adiciona teste de coleta categórica limitada em BLOCK, progresso native, renderer, layout/write order e canal diagnóstico; sem saída bruta. |
| tooling/android/guardiao_pdf_debug_metro_lab.py | 604→876 linhas; testIDs restritos, categorias Yoga/viewport/placement, fase nativa em falha, expected_api explícito e callback pós-recibo. Não usar diagnóstico como autorização de toque. |
| tooling/android/guardiao_pdf_ui_emulator_smoke.py | 536→546 linhas; admissão padrão API26/28 preservada; API29/35 só com expected_api explícito e igual; tipo int exigido. |
Revisão textual focada dos deltas, não equivalência semântica exaustiva nem execução. Contratos históricos M144/M146 e integração M149 preservam contexto; verificar layout ativo e runtime no candidato exato.

## Evidência direta recuperada
- CI #42380297322 no HEAD #125: 9 jobs success, incluindo 3 emuladores.
- #42380293358 HEAD #125, job 128426313835: failure na etapa de duas exportações sem reinstalar/reiniciar. Logs 07/11: home-before-pdf inconclusivo, home-before-export=three-tabs-thin, label=point-only, ancestor=height-too-small, siblings=siblings-both-thin; ciclo A chooser real e recibo verificado; ciclo B home-layout-recheck=three-observations-thin e tab-outside-bottom-bar, BLOCK antes de segundo toque. Auditoria posterior skipped. Confirma #126; não prova causa do layout nem hang de impressão nesse ciclo.
- #42155990322 HEAD 5d67027b0931639e7afbf16e0a3ae5eda1f1943f: API26 control, API28 A/C success; API28 B failure, job 127690550373, logs 06/11: processo vivo, foregroundCategory=negresco-app, webViewProvider=provider-reported, chooser not observed, ui-loading-app-foreground. Auditor de recibos skipped. Confirma intermitência #120, não estabelece fase nativa causal. APK histórico imutável SHA256 29e248742e365c4dd7a8c668a23153d43a89b8be02828620bbc5851775986b4a conforme issue #120. Não reconstruir/alterar referência original.
- M118 #45678493765 HEAD fca1d4c24c98744a291892359997f7175edceb98, job 139432378840 success. Logs 25/11: dois resultados de análise por toque limitado, dois choosers, dois recibos PDF independentes renderizados e verificados, cache limpo, dois retornos seguros Home, marcador app-owned e PID inalterado. Debug, não Release. #120/#126 não fechadas.
- M149 documento registra integração rastreada App/package/lock em branch isolada, e ressalva Release/QA físico. Não substituir CI da base por sucesso histórico.

## Matriz QA R01 (proposta obrigatória, 0 executados nesta sessão)
| ID | Controle | Critério |
|---|---|---|
| GUA-01 | Baseline de layout antes do PDF em API26/28 e API29/35 explícitas quando aplicável | Três alvos únicos, habilitados, clicáveis, bounds não degenerados e contidos; pacote e viewport confirmados; sem gesto em estado incerto |
| GUA-02 | Exportação sintética única no candidato, controle API26 e API28 | Um toque seguro, fases print/URI/availability/chooser observadas, PDF real recebido/validado independentemente, cache limpo |
| GUA-03 | Intermitência API28 em repetições independentes | Registrar cada resultado, não esconder timeout com média ou retry automático; falha mantém HOLD; definir número de repetições antes de executar |
| GUA-04 | Dois PDFs no mesmo PID | Dois recibos independentes, Home intermediária e final com foco/ownership e geometria válida, sem reinício/reinstalação ou BACK cego |
| GUA-05 | Lifecycle, bloqueio/cancelamento durante print/share | Nenhuma continuação obsoleta, URI/arquivo não compartilhado limpo quando apropriado; single-flight até promise assentar; timeout nunca PASS |
| GUA-06 | Controle negativo geometria ambígua/ausente | BLOCK antes de tocar; telemetria somente leitura, sem relaxamento dos limites |
| GUA-07 | Isolamento e privacidade | Fixture sintética, receptor isolado, sem PDF bruto/logcat/XML/URI/valores nos artifacts/logs; identidade e SHA vinculados |
| GUA-08 | Variante Release da candidata e dispositivo físico autorizado | Homologar layout/print/retorno e identificação exata do binário sob política de contenção; nenhuma distribuição/assinatura estável/instalação sem autorização específica |
A matriz distingue #120 de #126; sucesso do PDF A não aprova ciclo B, e sucesso do layout não resolve print. Preservar historical APK e evidências sem publicar dados brutos. Não declarar causa-raiz ou correção completa. Testar atual candidato só após consolidação e gates aplicáveis.

## Disposição
11 divergências classificadas por leitura; novos resultados de testes: zero. PR #125 Draft e ambas issues abertas. Nenhuma alteração de produto, workflow disparado, release ou instalação. Próxima R00: #142 verificação APK M218 e CI, depois #145 núcleo nativo. R00 ativa e R01–R16 bloqueadas.
