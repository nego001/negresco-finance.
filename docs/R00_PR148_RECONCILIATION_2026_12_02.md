# R00 — Reconciliação da PR #148 (02/12/2026)

R00 ativa, produção HOLD. Base experimental congelada a9501d6431182e19513a24df141ff41cccababc5. PR #148 HEAD 3dd1231a75647e5292c6fc9293cf04f94385ad54, draft e não mesclada, base da PR bcce4af35e77ca9800ee6003ff63969eebab91cc. A base técnica está 303 commits à frente e 2 atrás da PR, merge-base be538bdfa5c3959749c53490c8695ddb6d97790a. Consulta recursiva das duas árvores sem truncamento e lista completa de dez arquivos da PR.

## Identidade dos dez arquivos
| Caminho | Blob idêntico PR/base |
|---|---|
| apps/mobile/modules/negresco-finance-security/android/src/androidTest/java/com/negresco/finance/security/SyntheticFormCancellationQaTest.kt | `d70b53a1a6636382e945f53f23eb2decda102c07` |
| apps/mobile/modules/negresco-finance-security/android/src/androidTest/java/com/negresco/finance/security/SyntheticFormInputDisplayQaTest.kt | `351cd46cb2d193711faf7dc27e1f98c380a92336` |
| apps/mobile/modules/negresco-finance-security/android/src/androidTest/java/com/negresco/finance/security/SyntheticFormInputQaTest.kt | `88b13479c9468f3b6819625134453edff5e922fb` |
| apps/mobile/modules/negresco-finance-security/android/src/androidTest/java/com/negresco/finance/security/SyntheticHistoryResultsPanelTest.kt | `1238b111716c8b1a538c7bb61829d2450cba15b9` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticCustomEntryChangeForm.kt | `b4a7ed5be5656be83536f92781428adc3c8bdef9` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticCustomEntryForm.kt | `3daa1f0ebd4d4a40f222530fbac8fb67407ba4e3` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticCustomEntrySearchForm.kt | `d0e5210eb5de26b49598275e32c698b30ceaaddf` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticDebugPersistentFinanceActivity.kt | `aff76149748fea108f7c4a3345789b67df5431f1` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticEntryDraft.kt | `d03ac1cbcc45c40ae9dbae7da07d843ebd9904b6` |
| apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/SyntheticFormInputDisplay.kt | `ae55175c687464be2a6797fb74c448caf83a11c1` |

Os dois commits exclusivos da PR (5d867df60c43ed2cd88fa9d76c76a0297c6d8d6e e 3dd1231a75647e5292c6fc9293cf04f94385ad54) alteram apenas SyntheticFormInputDisplay.kt e SyntheticHistoryResultsPanelTest.kt. Ambos estão byte a byte equivalentes na base. Não reaplicar nem mesclar a PR inteira por causa de ancestralidade. Preservar commits históricos.

## Comportamentos presentes no código
- Normalização de data compacta e decimal na UI, parser persistido estrito, valores em centavos sem arredondamento ou correção arbitrária.
- Rejeição de edição canonicamente idêntica antes de alocar identidade de operação; cancelamento pré-dispatch libera somente pedido não enviado; tentativa despachada preserva identidade e exige resolução/confirmada, sem descarte automático.
- Formatação de campos, validação específica, normalização de datas de pesquisa/relatório, PDF em duas etapas, feedback e abandono de destino sem apagar documentos. A mensagem admite arquivo vazio remanescente.
- Testes incluem 10 métodos adicionados (3 parser, 4 cancelamento/tentativa, 3 display) e atualização dos testes de histórico para efetuar alteração real. Contagem de métodos não equivale a novo teste executado nesta revisão.

## Evidência histórica no SHA exato da PR
- CI 46497580167: 9/9 jobs success, incluindo os três emuladores. Mobile static 46497580146: typecheck success. Android preview 46497575453: build-test-apk e verify-downloaded-ota-runtime success; publish-test-prerelease skipped. Não contar skip como pass.
- Não houve execução nova, instalação, APK ou QA físico nesta sessão. Equivalência dos arquivos não comprova funcionamento integrado de todo o produto, causa-raiz do cancelamento físico V6 ou resolução definitiva de PDF vazio. Manter R01/R03 e ressalvas da #146; validar candidata final em aparelho físico.

## Disposição
Reconciliação de conteúdo #148 concluída (10/10), sem mudança de código. PR permanece Draft; não fechar automaticamente. Próximo item R00 #17, depois #23, sem antecipar funcionalidades. main permanece e17e62073d506b1beadb1da6a04f435cad5a67dd na consulta prévia; produção HOLD.
