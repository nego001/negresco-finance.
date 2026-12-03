# R00 — Reconciliação comportamental #145 (03/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; HEAD #145 13e6d60f6ed5b504e2cc8c0cfed11dcea029612e, Draft. Árvores não truncadas, 44 caminhos, 34 idênticos, 10 diferentes, zero ausentes. Comparação textual focada e consulta de evidência histórica, não homologação semântica exaustiva.

## Dez divergências classificadas
| Arquivo (módulo Android) | Blob base | Evolução / disposição |
|---|---|---|
| SyntheticFinancialDashboardPanelTest.kt | e3bd1904e01b08b59079d0d47b242c9af75fdc50 | Testa ocultação de insights e simuladores em pending, limpeza de campos, referências e botões, rejeição de snapshot divergente; preservar |
| SyntheticHistoryResultsPanelTest.kt | 1238b111716c8b1a538c7bb61829d2450cba15b9 | Exige alteração real de valor antes da alocação de operação, conforme #148 |
| SyntheticBiometricSqlcipherManualQaActivity.kt | 74bdafdfc587346ab4eec59f5b56a6e9eaf15eb8 | AAD após CryptoObject autenticado, #147; não restaurar versão anterior |
| SyntheticCustomEntryChangeForm.kt | b4a7ed5be5656be83536f92781428adc3c8bdef9 | Normalização de valor/data e requireChanged; preservar |
| SyntheticCustomEntryForm.kt | 3daa1f0ebd4d4a40f222530fbac8fb67407ba4e3 | Formatação de valor/data e parseForm |
| SyntheticCustomEntrySearchForm.kt | d0e5210eb5de26b49598275e32c698b30ceaaddf | Normalização de datas de busca; manter parser persistido estrito |
| SyntheticDebugPersistentFinanceActivity.kt | aff76149748fea108f7c4a3345789b67df5431f1 | AAD após autenticação, feedback de cancelamento/indisponibilidade, ação corrente e incerteza pós-dispatch, PDF em duas etapas e abandono de destino; #147/#148; não substituir |
| SyntheticDebugPersistentLedger.kt | def7fe8bc0e104526071e7a67b9e21f2b7b8d3bf | DashboardSnapshot inclui insights apenas sem pending; exportação continua condicionada à ausência de operação pendente; manter isolamento |
| SyntheticEntryDraft.kt | d03ac1cbcc45c40ae9dbae7da07d843ebd9904b6 | Normalização somente na UI, erros por campo, parse persistido estrito, rejeição de edição equivalente |
| SyntheticFinancialDashboardPanel.kt | 0c30df5f2aea74cb0b7fc5251f22a597d99a79bc | Simulações efêmeras de metas/cenários, checagem de snapshot/mês, supressão em pending e limpeza de views inclusive destacadas; não é persistência de metas ou orçamento |

#146 evidência física e ferramentas arquivadas/classificadas; #147 fix AAD preservado; #148 dez blobs idênticos; #149 dezenove blobs idênticos à base, insights sem rede ou mutações. Dashboard mais recente inclui advisor, goal e scenario; escopo sintético e efêmero. Nenhuma dessas observações prova autorização nativa de produção. Não duplicar funcionalidades nem fechar PRs automaticamente.

## Evidências verificadas diretamente
- #46346210096 no HEAD #145, 9 jobs success, 0 skipped jobs. Job expo-native-diagnostic-emulator 141611983515: log 30/11/2026, 196 casos, 190 pass, 0 falhas/erros, 6 skipped; inventário de métodos compatível. Não contar skips como pass. Não baixar APK, não reexecutar.
- #46430358435 em bcce4af35e77ca9800ee6003ff63969eebab91cc (#147): 9/9 jobs success.
- #46497580167 em 3dd1231a75647e5292c6fc9293cf04f94385ad54 (#148): 9/9 jobs success.
- #46503242014 em bc0c644d1b0449311770d08b955414d973943ad5 (#149): 9/9 jobs success.
- Contagens JUnit dos três últimos não reextraídas nesta sessão. V5/V6 relato físico histórico, documento original preservado na auditoria #146; não é homologação do HEAD #145 nem da base congelada. Base #46802644122 possui 6 jobs success, 3 skipped; nenhum novo teste nesta sessão.

## Matriz de aceite R01/R05 (proposta, não executada)
| ID | Gate | Evidência necessária |
|---|---|---|
| NAT-01 | R01/R03 | Identificar candidato, SHA APK, certificado e variante; executar CI exata com todos os jobs aplicáveis e inventário nominal; Release AAR sem classes/ações Debug |
| NAT-02 | R01 | Provisionamento explícito, cancelar antes de criar DB, autenticação forte por operação, cipher/AAD correto, negativa, chave inutilizável, background; sem grant residual; cruzar LOCK-R01 |
| NAT-03 | R01/R05 | CRUD sintético, centavos exatos, busca, revisão vinculada, rejeição stale/no-op, histórico de removidos e totais conciliados; fixtures do protocolo de aceitação |
| NAT-04 | R01 | Retry idempotente, cancelamento pré-dispatch, incerteza pós-dispatch e inspeção read-only; recuperação sem duplicar; PDF/insights bloqueados enquanto pending |
| NAT-05 | R01 | Interrupções controladas antes/depois de commit, reabertura após force-stop e falhas de provisionamento/marker; sem alegar resistência a perda elétrica por teste de processo |
| NAT-06 | R01/R05 | Relatório período, PDF em dois passos, cancelar destino/biometria sem conteúdo financeiro novo, documento vazio possível; receptor independente valida dados e aviso plaintext; cruzar GUA sem confundir exportadores |
| NAT-07 | R01/R02 | Schema v1, tabelas obrigatórias, versão 0/missing bloqueados sem migração automática; backup/restore, migração e anti-rollback com autoridade independente |
| NAT-08 | R01/R05 | Limpeza de views/dados/handlers em troca de seção e background, inclusive referência antiga; validar isolamento de Debug e segredos, sem prometer apagar buffers nativos |
| NAT-09 | R05/R06 | Insights determinísticos, ausência de vazamento futuro, referência de mês coerente, metas/cenários efêmeros; persistência real de metas/orçamentos/cartões/contas em gates posteriores, não confundir com simulador |

Protocolo físico P0_PHASE1_ACCEPTANCE.md exige dispositivo descartável Android 11+ com BIOMETRIC_STRONG, evidência de APK e observações reais, não valores esperados; não apagar app existente nem alterar biometria pessoal. Gates de produção continuam HOLD. Os casos não autorizam instalação, assinatura estável ou dados reais. Qualificação física depende de autorização específica e de candidato consolidado.

## Próximo passo R00
Revisões prioritárias estruturais das 12 PRs e revisões comportamentais específicas #6/#14/#125/#142/#145 realizadas, com pendências registradas, não homologação integral. Retomar inventário mestre: reconciliar demais PRs e issues em lotes, inicialmente cadeia de publicação #34–#44 conforme dependências e evidências; atualizar inventário atual sem perder os HEADs históricos. Portar firewall seletivo antes de consolidar candidata, mapear evidências por SHA e fechar R00 somente mediante critérios. Não alterar ordem R01–R16. Nenhuma mudança na main ou na base congelada, nova CI, build, merge, publicação ou instalação nesta revisão.
